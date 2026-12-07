#!/usr/bin/env node
// Builds the pose kernel (crates/kernel, Rust) to WebAssembly and publishes it where the app
// loads it: public/wasm/boxer_kernel.wasm (gitignored, rebuilt by CI before tests and build).
//
//   node scripts/wasm.mjs           build, copy, print size and sha256
//   node scripts/wasm.mjs --check   exit 1 unless the artefact exists and is newer than the crate
//                                   and the exercise scripts of content/ it embeds (ADR 0012)
//
// The owner's disk floor (this Mac, binding): a cargo build starts only with 38 GiB free and is
// stopped below 35 GiB (exit 3). CI runners have far less disk and a disposable volume, so the
// floor applies where CI is not set; BOXER_DISK_FLOOR_GIB overrides it for another machine.
import { spawn, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = process.env.WASM_ROOT || resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CRATE = join(ROOT, 'crates/kernel');
const TARGET = join(CRATE, 'target');
const BUILT = join(TARGET, 'wasm32-unknown-unknown/release/boxer_kernel.wasm');
const OUT = join(ROOT, 'public/wasm/boxer_kernel.wasm');
const START_FLOOR = Number(process.env.BOXER_DISK_FLOOR_GIB ?? (process.env.CI ? 0 : 38));
const STOP_FLOOR = Math.max(0, START_FLOOR - 3);

/** Free GiB on the volume holding `path`, from df (1K blocks). */
function freeGiB(path = ROOT) {
  const out = execFileSync('df', ['-k', path], { encoding: 'utf8' }).trim().split('\n');
  const cols = out[out.length - 1].trim().split(/\s+/);
  return Number(cols[3]) / 1024 / 1024;
}

/** Newest modification time under a directory (files only). */
function newest(dir) {
  let t = 0;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    t = Math.max(t, e.isDirectory() ? newest(p) : statSync(p).mtimeMs);
  }
  return t;
}

function fail(code, message) {
  console.error(`wasm: ${message}`);
  process.exit(code);
}

function check() {
  if (!existsSync(OUT)) fail(1, `${OUT} is missing; run node scripts/wasm.mjs`);
  const manifest = statSync(join(CRATE, 'Cargo.toml')).mtimeMs;
  const source = Math.max(newest(join(CRATE, 'src')), newest(join(ROOT, 'content')), manifest);
  if (statSync(OUT).mtimeMs < source) fail(1, 'the kernel is older than crates/kernel; rebuild it');
  console.log('wasm: kernel present and current');
}

async function build() {
  const free = freeGiB();
  if (free < START_FLOOR) {
    fail(3, `${free.toFixed(1)} GiB free, below the ${START_FLOOR} GiB floor for a build`);
  }
  console.log(`wasm: ${free.toFixed(1)} GiB free; building crates/kernel for wasm32`);
  const cargo = spawn('cargo', ['build', '--release', '--target', 'wasm32-unknown-unknown'], {
    cwd: CRATE,
    stdio: 'inherit',
    env: { ...process.env, CARGO_INCREMENTAL: '0', CARGO_TARGET_DIR: TARGET },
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
  mkdirSync(dirname(OUT), { recursive: true });
  copyFileSync(BUILT, OUT);
  const bytes = readFileSync(OUT);
  const sha = createHash('sha256').update(bytes).digest('hex');
  console.log(`wasm: public/wasm/boxer_kernel.wasm ${bytes.length} bytes sha256 ${sha}`);
  console.log(`wasm: ${freeGiB().toFixed(1)} GiB free after the build`);
}

if (process.argv.includes('--check')) check();
else await build();
