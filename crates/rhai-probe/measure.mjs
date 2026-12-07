#!/usr/bin/env node
// Measures the ADR 0012 spike in CI (never locally: the builds need the disk this machine
// keeps for itself). Reads the wasm builds in crates/rhai-probe/out/ and the app's kernel, and
// prints a Markdown table: size (raw, gzip -9, brotli 11), what each module imports from its
// host, the time to compile the script, and the cost of one frame of the push-up cycle
// machine, natively and through Rhai (p50/p95/p99/max over every frame of five passes of a
// five-minute synthetic set). It fails when the script and the native machine disagree on any
// frame, or when the sandbox does not stop a runaway script.
//
//   node crates/rhai-probe/measure.mjs [--json out/results.json]
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, 'out');
const VARIANTS = ['native', 'rhai-lean', 'rhai-full'];
const FPS = 30;
const FRAMES = 5 * 60 * FPS;
const PASSES = 5;
const WARMUP = 900;

/** The Rust tests' synthetic set: a push-up every 2 s, every third sagging, a 1 s dropout. */
function frames() {
  return Array.from({ length: FRAMES }, (_, i) => {
    const t = (i * 1000) / FPS;
    const elbow = 125 + 45 * Math.cos((2 * Math.PI * t) / 2000);
    const rep = Math.floor(t / 2000);
    const line = rep % 3 === 2 ? 150 : 175;
    const gate = t >= 20_000 && t < 21_000 ? 0 : 1;
    return { t, x: [gate, elbow, 1, line, 1] };
  });
}

const sizes = (bytes) => ({
  raw: bytes.length,
  gzip: gzipSync(bytes, { level: 9 }).length,
  brotli: brotliCompressSync(bytes, {
    params: { [constants.BROTLI_PARAM_QUALITY]: 11 },
  }).length,
});

/** Percentiles (nearest rank) of a list of nanosecond timings, in microseconds. */
function percentiles(ns) {
  const s = Float64Array.from(ns).sort();
  const at = (p) => s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)] / 1000;
  return { p50: at(50), p95: at(95), p99: at(99), max: s[s.length - 1] / 1000 };
}

/** Times `step` over every frame of PASSES passes, after a warm-up; returns events and timings. */
function run(exports, step, reset) {
  // Rhai allocates: growing the memory detaches a view, so the view follows the buffer.
  let buffer = null;
  let view = null;
  const input = () => {
    if (buffer !== exports.memory.buffer) {
      buffer = exports.memory.buffer;
      view = new Float64Array(buffer, exports.probe_input_ptr(), 5);
    }
    return view;
  };
  const set = frames();
  for (let i = 0; i < WARMUP; i++) {
    input().set(set[i].x);
    step(set[i].t);
  }
  const ns = [];
  let events = [];
  for (let pass = 0; pass < PASSES; pass++) {
    reset();
    events = [];
    for (const f of set) {
      input().set(f.x);
      const a = process.hrtime.bigint();
      const e = step(f.t);
      ns.push(Number(process.hrtime.bigint() - a));
      events.push(e);
    }
  }
  return { events, ...percentiles(ns) };
}

async function measure(name, bytes) {
  const module = await WebAssembly.compile(bytes);
  const imports = WebAssembly.Module.imports(module).map((i) => `${i.module}.${i.name}`);
  const a = performance.now();
  const instance = await WebAssembly.instantiate(module, {});
  const instantiateMs = performance.now() - a;
  const k = instance.exports;
  const row = { name, ...sizes(bytes), imports, instantiateMs };
  if (!k.probe_native_step) return row;
  row.native = run(k, (t) => k.probe_native_step(t), () => k.probe_native_reset());
  if (k.probe_rhai_step) {
    const c = performance.now();
    if (k.probe_rhai_compile() !== 0) throw new Error(`${name}: the script does not compile`);
    row.compileMs = performance.now() - c;
    // A fresh compile resets the script's state, as probe_native_reset does the native one.
    row.rhai = run(k, (t) => k.probe_rhai_step(t), () => k.probe_rhai_compile());
    const bad = row.rhai.events.findIndex((e, i) => e !== row.native.events[i]);
    if (bad >= 0) {
      throw new Error(`${name}: frame ${bad}: Rhai ${row.rhai.events[bad]}, `
        + `native ${row.native.events[bad]}`);
    }
    row.sandbox = k.probe_rhai_sandbox();
    if (row.sandbox !== 1) throw new Error(`${name}: the sandbox did not stop a runaway script`);
  }
  row.reps = row.native.events.filter((e) => e >= 1 && e <= 3).length;
  return row;
}

const kb = (n) => `${(n / 1024).toFixed(1)} KiB`;
const us = (x) => (x === undefined ? '—' : `${x.toFixed(2)} µs`);

const rows = [];
rows.push(await measure('kernel (crates/kernel, shipped)',
  readFileSync(join(OUT, 'kernel.wasm'))));
for (const v of VARIANTS) rows.push(await measure(v, readFileSync(join(OUT, `${v}.wasm`))));

const base = rows[1];
const lines = [
  `### ADR 0012 spike: Rhai in the WebAssembly kernel (node ${process.version})`,
  '',
  '| Build | Raw | gzip -9 | brotli 11 | Δ raw vs native | Imports | Instantiate | Compile '
    + 'script | Native p50 / p95 / p99 / max | Rhai p50 / p95 / p99 / max |',
  '|---|---|---|---|---|---|---|---|---|---|',
  ...rows.map((r) => [
    r.name, kb(r.raw), kb(r.gzip), kb(r.brotli),
    r === rows[0] ? '—' : `${r.raw - base.raw >= 0 ? '+' : ''}${kb(r.raw - base.raw)}`,
    r.imports.length ? r.imports.join(', ') : 'none',
    `${r.instantiateMs.toFixed(2)} ms`,
    r.compileMs === undefined ? '—' : `${r.compileMs.toFixed(2)} ms`,
    r.native ? [r.native.p50, r.native.p95, r.native.p99, r.native.max].map(us).join(' / ') : '—',
    r.rhai ? [r.rhai.p50, r.rhai.p95, r.rhai.p99, r.rhai.max].map(us).join(' / ') : '—',
  ].join(' | ')).map((l) => `| ${l} |`),
  '',
  `${FRAMES} frames x ${PASSES} passes per build after ${WARMUP} warm-up frames; `
    + `${base.reps} reps per pass; Rhai agreed with native Rust on every frame; the sandbox `
    + 'stopped `loop {}` at the operation budget.',
];
console.log(lines.join('\n'));
const json = process.argv.indexOf('--json');
if (json > 0) {
  const strip = ({ events, ...rest }) => rest;
  writeFileSync(process.argv[json + 1], `${JSON.stringify(rows.map((r) => ({
    ...r, native: r.native && strip(r.native), rhai: r.rhai && strip(r.rhai),
  })), null, 2)}\n`);
}
