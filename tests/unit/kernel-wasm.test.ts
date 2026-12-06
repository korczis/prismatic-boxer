import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createTsKernel, loadKernel, type Kernel } from '../../src/kernel';
import type { PoseFrame } from '../../src/vision/types';
import { jittered } from './kernel-helpers';

// The real Rust kernel, built by `node scripts/wasm.mjs` (CI builds it before the tests). A
// missing artefact fails here on purpose: a skipped equivalence test would prove nothing.
const ARTEFACT = 'public/wasm/boxer_kernel.wasm';

describe('kernel (Rust compiled to WebAssembly)', () => {
  it('is built', () => {
    expect(existsSync(ARTEFACT), `${ARTEFACT} missing: run node scripts/wasm.mjs`).toBe(true);
  });

  it('matches the TypeScript reference on 300 jittered frames', async () => {
    const wasm = await loadKernel(readFileSync(ARTEFACT));
    const ts = createTsKernel();
    let worst = 0;
    for (let i = 0; i < 300; i++) {
      const f = jittered(i * (1000 / 30));
      const a = wasm.smooth(f);
      const b = ts.smooth(f);
      for (let k = 0; k < 33; k++) {
        for (const ax of ['x', 'y', 'z'] as const) {
          worst = Math.max(worst, Math.abs(a.world[k][ax] - b.world[k][ax]));
          worst = Math.max(worst, Math.abs(a.image[k][ax] - b.image[k][ax]));
        }
      }
      const angA = wasm.angles(f);
      const angB = ts.angles(f);
      for (const name of Object.keys(angA) as Array<keyof typeof angA>) {
        expect(Math.abs(angA[name] - angB[name])).toBeLessThan(1e-3);
      }
    }
    expect(worst).toBeLessThan(1e-4);
  });

  it('is measured against the TypeScript kernel (ns per frame, 10 000 frames)', async () => {
    const frames: PoseFrame[] = Array.from({ length: 200 }, (_, i) => jittered(i * 33.3));
    const time = (k: Kernel) => {
      const start = process.hrtime.bigint();
      for (let i = 0; i < 10_000; i++) {
        const f = frames[i % frames.length];
        k.smooth({ ...f, t: i * 33.3 });
      }
      return Number(process.hrtime.bigint() - start) / 10_000;
    };
    const wasm = await loadKernel(readFileSync(ARTEFACT));
    const ns = { wasm: time(wasm), ts: time(createTsKernel()) };
    console.info(`kernel ns/frame: wasm ${ns.wasm.toFixed(0)}, ts ${ns.ts.toFixed(0)}`);
    expect(ns.wasm).toBeGreaterThan(0);
  });
});
