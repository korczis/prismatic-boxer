import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEMO, programmeAt, programmeLength } from '../../src/demo/synth';
import { createTsKernel, loadKernel, type Kernel } from '../../src/kernel';
import { at, OUT, OUT_LEN, S } from '../../src/kernel/biomech';
import type { PoseFrame } from '../../src/vision/types';
import { jitter, jittered } from './kernel-helpers';

/** p-th percentile (0..100) of a sample, nearest rank. */
export function percentile(xs: number[], p: number): number {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1))];
}

/** Every block of the biomechanics output, for naming the worst disagreement. */
const BLOCKS = Object.entries(OUT).sort((a, b) => a[1] - b[1]);
const blockOf = (i: number) => BLOCKS.filter(([, o]) => o <= i).at(-1)![0];

/** Confidences the model may return that say nothing: missing, NaN, +-infinite (#19). */
const UNKNOWN = [undefined, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];

/** The frame with joints 13, 15, 16 and 25 of unknown confidence, rotating through UNKNOWN. */
function unknownConfidence(f: PoseFrame, n: number): PoseFrame {
  const world = f.world.map((l) => ({ ...l }));
  [13, 15, 16, 25].forEach((k, j) => {
    const v = UNKNOWN[(n + j) % UNKNOWN.length];
    if (v === undefined) delete world[k].visibility;
    else world[k].visibility = v;
  });
  return { ...f, world };
}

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

  it('computes the same biomechanics as the TypeScript reference over the whole demo', async () => {
    const wasm = (await loadKernel(readFileSync(ARTEFACT))).biomech;
    const ts = createTsKernel().biomech;
    wasm.setMass(81);
    ts.setMass(81);
    let worst = { err: 0, i: -1, t: 0 };
    let frames = 0;
    let unknown = 0;
    // Jittered like a camera, with a dropped stretch so the gap path runs too.
    for (let t = 0; t < programmeLength(DEMO); t += 1000 / 30) {
      if (t > 30_000 && t < 30_400) continue;
      const raw = programmeAt(DEMO, t);
      if (!raw) continue;
      // One second in five some joints' confidence is unknown: both kernels read it as unseen.
      const shaken = jitter(raw, t);
      const odd = Math.floor(t / 1000) % 5 === 2;
      const f = odd ? unknownConfidence(shaken, frames) : shaken;
      const a = wasm.step(f);
      const b = ts.step(f);
      frames++;
      if (odd) {
        unknown++;
        // Low-passed at 2 Hz, an unknown confidence has fallen to nothing by the second's end.
        if (t % 1000 > 900) {
          for (const k of [13, 15, 16, 25]) {
            expect(a[OUT.VIS + k], `joint ${k} at ${t}`).toBeLessThan(0.01);
          }
        }
      }
      for (let i = 0; i < OUT_LEN; i++) {
        // Relative to the size of the value: velocities, energies and counts alike.
        // A NaN compares as no error, so it is refused by name.
        if (!Number.isFinite(a[i]) || !Number.isFinite(b[i])) throw new Error(`NaN at ${i}, ${t}`);
        const err = Math.abs(a[i] - b[i]) / Math.max(1, Math.abs(b[i]));
        if (err > worst.err) worst = { err, i, t };
      }
    }
    console.info(`biomechanics wasm vs ts over ${frames} frames: worst relative error `
      + `${worst.err.toExponential(2)} at ${worst.i < 0 ? '-' : blockOf(worst.i)}[${worst.i}]`);
    expect(worst.err).toBeLessThan(1e-3);
    expect(unknown).toBeGreaterThan(frames / 6);
    // Both really moved, and are two implementations: another mass tells them apart.
    expect(wasm.out[at(S.MECH_WORK)]).toBeGreaterThan(100);
    expect([wasm.kind, ts.kind]).toEqual(['wasm', 'ts']);
    ts.setMass(60);
    expect(wasm.out[at(S.MASS)] - ts.out[at(S.MASS)]).toBe(21);
    expect(wasm.out[at(S.RESETS)]).toBe(1);
    expect(wasm.out[at(S.PUNCH_COUNT_L)]).toBe(ts.out[at(S.PUNCH_COUNT_L)]);
    expect(wasm.out[at(S.REP_COUNT)]).toBe(ts.out[at(S.REP_COUNT)]);
  });

  it('is measured per function: ns per frame, percentiles and the speed-up', async () => {
    const frames: PoseFrame[] = Array.from({ length: 300 }, (_, i) => jittered(i * 33.3));
    const N = 6000;
    const wasm = await loadKernel(readFileSync(ARTEFACT));
    const ts = createTsKernel();
    const fns = {
      smooth: (k: Kernel, f: PoseFrame) => k.smooth(f),
      angles: (k: Kernel, f: PoseFrame) => k.angles(f),
      biomech: (k: Kernel, f: PoseFrame) => k.biomech.step(f),
    };
    const rows: string[] = [];
    for (const [name, fn] of Object.entries(fns)) {
      const sample = (k: Kernel) => {
        const ns: number[] = [];
        for (let i = 0; i < N; i++) {
          const f = { ...frames[i % frames.length], t: i * 33.3 };
          const t0 = process.hrtime.bigint();
          fn(k, f);
          ns.push(Number(process.hrtime.bigint() - t0));
        }
        return ns.slice(N / 10);
      };
      const w = sample(wasm);
      const s = sample(ts);
      const p = (xs: number[]) => [50, 95, 99].map((q) => percentile(xs, q));
      const [w50, w95, w99] = p(w);
      const [s50, s95, s99] = p(s);
      rows.push(`${name}: wasm p50 ${w50} p95 ${w95} p99 ${w99} ns | ts p50 ${s50} p95 ${s95} `
        + `p99 ${s99} ns | speed-up ${(s50 / w50).toFixed(2)}x`);
      expect(w50).toBeGreaterThan(0);
    }
    console.info(`kernel per function (${N} frames, warm):\n  ${rows.join('\n  ')}`);
    expect(percentile([3, 1, 2], 50)).toBe(2);
    expect(percentile([], 50)).toBeUndefined();
  });

  it('is measured against the TypeScript kernel (ns per frame, 10 000 frames)', async () => {
    const frames: PoseFrame[] = Array.from({ length: 200 }, (_, i) => jittered(i * 33.3));
    const time = (k: Kernel) => {
      const start = process.hrtime.bigint();
      for (let i = 0; i < 10_000; i++) {
        const f = frames[i % frames.length];
        const g = { ...f, t: i * 33.3 };
        k.biomech.step(k.smooth(g));
      }
      return Number(process.hrtime.bigint() - start) / 10_000;
    };
    const wasm = await loadKernel(readFileSync(ARTEFACT));
    const ns = { wasm: time(wasm), ts: time(createTsKernel()) };
    console.info(`kernel ns/frame (smooth + biomechanics): wasm ${ns.wasm.toFixed(0)}, `
      + `ts ${ns.ts.toFixed(0)}`);
    expect(ns.wasm).toBeGreaterThan(0);
  });
});
