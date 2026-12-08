#!/usr/bin/env node
// Builds the pose kernel (crates/kernel, Rust) to WebAssembly and publishes it where the app
// loads it: public/wasm/boxer_kernel.wasm (gitignored, rebuilt by CI before tests and build).
//
//   node scripts/wasm.mjs             build, copy, print size and sha256
//   node scripts/wasm.mjs --check     exit 1 unless the kernel here is built from these sources
//   node scripts/wasm.mjs --fetch     no Rust, no disk: download the kernel CI built from the
//                                     very same sources (needs `gh`, logged in)
//   node scripts/wasm.mjs --hash      print the hash of the kernel's sources
//   node scripts/wasm.mjs --measure   print size and cost per frame as JSON; exit 1 over budget
//
// The sources are named by one hash: the crate's manifest, lock file and src/, and the exercise
// scripts of content/ it embeds (ADR 0012). The build writes it beside the kernel (source.txt)
// and CI uploads both as the artefact kernel-<hash>, so a branch that does not touch the kernel
// finds main's. scripts/readme.mjs fetches by itself when the kernel is missing or stale.
//
// The owner's disk floor (this Mac, binding): a cargo build starts only with 38 GiB free and is
// stopped below 35 GiB (exit 3). CI runners have far less disk and a disposable volume, so the
// floor applies where CI is not set; BOXER_DISK_FLOOR_GIB overrides it for another machine.
import { spawn, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';

const ROOT = process.env.WASM_ROOT || resolve(dirname(fileURLToPath(import.meta.url)), '..');
const KERNEL = 'boxer_kernel.wasm';
const SOURCE = 'source.txt';
const START_FLOOR = Number(process.env.BOXER_DISK_FLOOR_GIB ?? (process.env.CI ? 0 : 38));
const STOP_FLOOR = Math.max(0, START_FLOOR - 3);

/** What a change of the kernel may cost: growth over crates/kernel/measured.json, µs a frame. */
export const BUDGET = { growth: 1.05, p95: 100 };

/** Free GiB on the volume holding `path`, from df (1K blocks). */
function freeGiB(path = ROOT) {
  const out = execFileSync('df', ['-k', path], { encoding: 'utf8' }).trim().split('\n');
  const cols = out[out.length - 1].trim().split(/\s+/);
  return Number(cols[3]) / 1024 / 1024;
}

function files(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    return e.isDirectory() ? files(p) : [p];
  });
}

/** The hash of everything the kernel is compiled from, 16 hex digits. */
export function sourceHash(root = ROOT) {
  const crate = join(root, 'crates/kernel');
  const all = [
    join(crate, 'Cargo.toml'), join(crate, 'Cargo.lock'), ...files(join(crate, 'src')),
    ...files(join(root, 'content')).filter((f) => f.endsWith('.rhai')),
  ].map((f) => [relative(root, f).split(sep).join('/'), f]).sort(([a], [b]) => (a < b ? -1 : 1));
  const h = createHash('sha256');
  for (const [name, f] of all) h.update(`${name}\0`).update(readFileSync(f)).update('\0');
  return h.digest('hex').slice(0, 16);
}

/** Why the kernel under public/wasm/ is not the one these sources build, or null when it is. */
export function staleKernel(root = ROOT) {
  const dir = join(root, 'public/wasm');
  if (!existsSync(join(dir, KERNEL))) return `public/wasm/${KERNEL} is missing`;
  const built = existsSync(join(dir, SOURCE)) ? readFileSync(join(dir, SOURCE), 'utf8').trim() : '';
  const now = sourceHash(root);
  return built === now ? null
    : `the kernel was built from sources ${built || 'unknown'}, not from these (${now})`;
}

/** Runs `gh` in the repository; its output. */
const gh = (root) => (args) =>
  execFileSync('gh', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

/**
 * Downloads the kernel CI built from these sources. Only an artefact of a run of this repository
 * counts, never one a fork's pull request uploaded under the same name.
 */
export function fetchKernel(root = ROOT, run = gh(root)) {
  const hash = sourceHash(root);
  const name = `kernel-${hash}`;
  const listed = JSON.parse(run(['api', `repos/{owner}/{repo}/actions/artifacts?name=${name}`]));
  const found = listed.artifacts.find((a) => !a.expired
    && a.workflow_run.head_repository_id === a.workflow_run.repository_id);
  if (!found) {
    throw new Error(`CI holds no ${name}: the kernel's sources changed here, so push the branch, `
      + 'let CI build the kernel, and run this again');
  }
  const tmp = mkdtempSync(join(tmpdir(), 'boxer-kernel-'));
  try {
    run(['run', 'download', String(found.workflow_run.id), '--name', name, '--dir', tmp]);
    if (readFileSync(join(tmp, SOURCE), 'utf8').trim() !== hash) {
      throw new Error(`${name} does not carry the sources its name says`);
    }
    const dir = join(root, 'public/wasm');
    mkdirSync(dir, { recursive: true });
    for (const f of [KERNEL, SOURCE]) copyFileSync(join(tmp, f), join(dir, f));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  return `${name} from run ${found.workflow_run.id}`;
}

/** The kernel of these sources: the one here, or the one CI built; throws with what to do. */
export function ensureKernel(root = ROOT, run = gh(root), log = console.log) {
  const stale = staleKernel(root);
  if (!stale) return;
  log(`wasm: ${stale}; fetching the one CI built`);
  try {
    log(`wasm: fetched ${fetchKernel(root, run)}`);
  } catch (e) {
    throw new Error(`${stale}, and none was fetched: ${e.message}\n`
      + 'Build it with node scripts/wasm.mjs (Rust) or fetch it with node scripts/wasm.mjs --fetch '
      + '(gh); docs/wasm.md says how.');
  }
}

/** A push-up every 2 s at 30 frames a second, every third with sagging hips. */
function pushupFrames(count) {
  return Array.from({ length: count }, (_, i) => {
    const t = (i * 1000) / 30;
    const line = Math.floor(t / 2000) % 3 === 2 ? 150 : 175;
    const elbow = 125 + 45 * Math.cos((2 * Math.PI * t) / 2000);
    return { t, x: [1, 80, 0.9, elbow, 0, line, 1] };
  });
}

/** Size of the kernel, time to compile its scripts, and the cost of a frame of the push-ups. */
export async function measure(bytes, { frames = 45_000, warmup = 900, quality = 11 } = {}) {
  const { instance } = await WebAssembly.instantiate(bytes, {});
  const k = instance.exports;
  const started = performance.now();
  if (k.kernel_script_init() !== 0) throw new Error('a script does not compile');
  const compileMs = performance.now() - started;
  const ids = Array.from({ length: k.kernel_script_count() }, (_, i) => new TextDecoder().decode(
    new Uint8Array(k.memory.buffer, k.kernel_script_id_ptr(i), k.kernel_script_id_len(i))));
  const handle = k.kernel_script_open(ids.indexOf('pushups'), 0);
  const us = [];
  for (const { t, x } of pushupFrames(warmup + frames)) {
    new Float64Array(k.memory.buffer, k.kernel_script_input_ptr(), x.length).set(x);
    const a = process.hrtime.bigint();
    const code = k.kernel_script_step(handle, t, x.length);
    us.push(Number(process.hrtime.bigint() - a) / 1000);
    if (code !== 0) throw new Error(`frame at ${t} ms refused: ${code}`);
  }
  const sorted = us.slice(warmup).sort((a, b) => a - b);
  const p = (q) => Number(sorted[Math.ceil((q / 100) * sorted.length) - 1].toFixed(2));
  return {
    raw: bytes.length,
    gzip: gzipSync(bytes, { level: 9 }).length,
    brotli: brotliCompressSync(bytes, { params: { [constants.BROTLI_PARAM_QUALITY]: quality } })
      .length,
    compileMs: Number(compileMs.toFixed(2)),
    frames,
    p50: p(50),
    p95: p(95),
    p99: p(99),
  };
}

/** Every way a measurement is over budget against the recorded one. */
export function overBudget(now, recorded) {
  const errors = [];
  if (now.raw > recorded.raw * BUDGET.growth) {
    errors.push(`${now.raw} bytes, more than ${BUDGET.growth}x the recorded ${recorded.raw}`);
  }
  if (now.p95 > BUDGET.p95) errors.push(`p95 ${now.p95} µs a frame, over ${BUDGET.p95} µs`);
  return errors;
}

function fail(code, message) {
  console.error(`wasm: ${message}`);
  process.exit(code);
}

async function build() {
  const crate = join(ROOT, 'crates/kernel');
  const target = join(crate, 'target');
  const dir = join(ROOT, 'public/wasm');
  const free = freeGiB();
  if (free < START_FLOOR) {
    fail(3, `${free.toFixed(1)} GiB free, below the ${START_FLOOR} GiB floor for a build; `
      + 'node scripts/wasm.mjs --fetch takes the kernel CI built');
  }
  console.log(`wasm: ${free.toFixed(1)} GiB free; building crates/kernel for wasm32`);
  const args = ['build', '--release', '--locked', '--target', 'wasm32-unknown-unknown'];
  const cargo = spawn('cargo', args, {
    cwd: crate,
    stdio: 'inherit',
    env: { ...process.env, CARGO_INCREMENTAL: '0', CARGO_TARGET_DIR: target },
  });
  let stopped = false;
  const watch = setInterval(() => {
    if (STOP_FLOOR > 0 && freeGiB() < STOP_FLOOR) {
      stopped = true;
      cargo.kill('SIGTERM');
    }
  }, 2000);
  const code = await new Promise((done) => cargo.on('close', done));
  clearInterval(watch);
  if (stopped) fail(3, `stopped: free space fell below ${STOP_FLOOR} GiB`);
  if (code !== 0) fail(1, `cargo exited ${code}`);
  mkdirSync(dir, { recursive: true });
  copyFileSync(join(target, 'wasm32-unknown-unknown/release', KERNEL), join(dir, KERNEL));
  writeFileSync(join(dir, SOURCE), `${sourceHash()}\n`);
  const bytes = readFileSync(join(dir, KERNEL));
  const sha = createHash('sha256').update(bytes).digest('hex');
  console.log(`wasm: public/wasm/${KERNEL} ${bytes.length} bytes sha256 ${sha}`);
  console.log(`wasm: ${freeGiB().toFixed(1)} GiB free after the build`);
}

async function main(mode) {
  if (mode === '--hash') {
    console.log(sourceHash());
  } else if (mode === '--check') {
    const stale = staleKernel();
    if (stale) fail(1, `${stale}; run node scripts/wasm.mjs, or --fetch for the one CI built`);
    console.log('wasm: kernel present and current');
  } else if (mode === '--fetch') {
    try {
      console.log(`wasm: fetched ${fetchKernel()}`);
    } catch (e) {
      fail(1, e.message);
    }
  } else if (mode === '--measure') {
    const now = await measure(readFileSync(join(ROOT, 'public/wasm', KERNEL)));
    console.log(JSON.stringify(now, null, 2));
    const recorded = JSON.parse(readFileSync(join(ROOT, 'crates/kernel/measured.json'), 'utf8'));
    const errors = overBudget(now, recorded);
    if (errors.length) fail(1, errors.join('; '));
  } else {
    await build();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main(process.argv[2]);
}
