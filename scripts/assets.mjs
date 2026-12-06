// Fetches the pose model and copies the MediaPipe WebAssembly runtime into public/, so the site
// serves both itself and never calls a CDN at run time.
//
//   node scripts/assets.mjs           download what is missing, copy the runtime
//   node scripts/assets.mjs --check   verify only; exit 1 when anything is missing or differs
//
// The model comes from a versioned URL and must match the pinned sha256; a mismatch is refused.
import { createHash } from 'node:crypto';
import {
  copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = process.env.ASSETS_ROOT || join(dirname(fileURLToPath(import.meta.url)), '..');
export const MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/'
  + 'pose_landmarker_full/float16/1/pose_landmarker_full.task';
export const MODEL_SHA256 = '5134a3aad27a58b93da0088d431f366da362b44e3ccfbe3462b3827a839011b1';
const MODEL = join(ROOT, 'public/models/pose_landmarker_full.task');
const WASM_SRC = join(ROOT, 'node_modules/@mediapipe/tasks-vision/wasm');
const WASM_DST = join(ROOT, 'public/mediapipe/wasm');

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
const fail = (msg) => {
  console.error(`assets: ${msg}`);
  process.exit(1);
};

function modelOk() {
  return existsSync(MODEL) && sha256(readFileSync(MODEL)) === MODEL_SHA256;
}

function wasmMissing() {
  if (!existsSync(WASM_SRC)) fail(`${WASM_SRC} is missing: run yarn install`);
  return readdirSync(WASM_SRC).filter((f) => {
    const dst = join(WASM_DST, f);
    const src = sha256(readFileSync(join(WASM_SRC, f)));
    return !existsSync(dst) || sha256(readFileSync(dst)) !== src;
  });
}

async function main() {
  const check = process.argv.includes('--check');
  if (check) {
    if (!modelOk()) fail(`${MODEL} is missing or does not match sha256 ${MODEL_SHA256}`);
    const stale = wasmMissing();
    if (stale.length) fail(`public/mediapipe/wasm is missing or stale: ${stale.join(', ')}`);
    console.log('assets: model and runtime present');
    return;
  }
  if (!modelOk()) {
    console.log(`assets: downloading ${MODEL_URL}`);
    const res = await fetch(MODEL_URL);
    if (!res.ok) fail(`download failed: HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    const got = sha256(buf);
    if (got !== MODEL_SHA256) fail(`model sha256 ${got} does not match the pinned ${MODEL_SHA256}`);
    mkdirSync(dirname(MODEL), { recursive: true });
    writeFileSync(MODEL, buf);
  }
  mkdirSync(WASM_DST, { recursive: true });
  for (const f of wasmMissing()) copyFileSync(join(WASM_SRC, f), join(WASM_DST, f));
  console.log('assets: model and runtime ready');
}

await main();
