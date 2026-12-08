import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { Coach } from '../../src/analysis/coach';
import { angleDeg } from '../../src/analysis/geometry';
import { DEMO, programmeAt, programmeLength, type Segment } from '../../src/demo/synth';
import {
  ANGLES, bestKernel, CHANNELS, createTsKernel, loadKernel, pack, unpack, wasmKernel,
  type Kernel,
} from '../../src/kernel';
import { CameraSource } from '../../src/vision/camera';
import type { PoseDetector } from '../../src/vision/pose';
import type { PoseFrame } from '../../src/vision/types';
import { OUT_LEN } from '../../src/kernel/biomech';
import { jittered, jitter } from './kernel-helpers';

/**
 * A WebAssembly module written by hand: it exports kernel_capacity() = 0 and
 * kernel_angle_count() = 10, so it instantiates but does not match the kernel's ABI.
 */
const MISMATCHED = new Uint8Array([
  0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
  0x01, 0x05, 0x01, 0x60, 0x00, 0x01, 0x7f,
  0x03, 0x03, 0x02, 0x00, 0x00,
  0x07, 0x28, 0x02,
  0x0f, ...new TextEncoder().encode('kernel_capacity'), 0x00, 0x00,
  0x12, ...new TextEncoder().encode('kernel_angle_count'), 0x00, 0x01,
  0x0a, 0x0b, 0x02, 0x04, 0x00, 0x41, 0x00, 0x0b, 0x04, 0x00, 0x41, 0x0a, 0x0b,
]);

/** An instance whose exports are JavaScript over a real WebAssembly.Memory, backed by the TS
 *  kernel: it exercises the WASM wrapper's buffer protocol without a Rust toolchain. */
function fakeInstance(opts: { capacity?: number; grow?: boolean } = {}) {
  const memory = new WebAssembly.Memory({ initial: 1 });
  const IN = 0;
  const OUT = 1024;
  const ANG = 2048;
  const BIO = 4096;
  const ts = createTsKernel();
  const calls: string[] = [];
  const f32 = () => new Float32Array(memory.buffer);
  const exports = {
    memory,
    kernel_init: (n: number) => calls.push(`init:${n}`),
    kernel_reset: () => {
      calls.push('reset');
      ts.reset();
    },
    kernel_capacity: () => opts.capacity ?? 256,
    kernel_input_ptr: () => IN,
    kernel_output_ptr: () => OUT,
    kernel_angles_ptr: () => ANG,
    kernel_angle_count: () => ANGLES.length,
    kernel_bio_len: () => OUT_LEN,
    kernel_bio_ptr: () => BIO,
    kernel_bio_mass: (kg: number) => ts.biomech.setMass(kg),
    kernel_bio_reset: () => ts.biomech.reset(),
    kernel_bio_step: (t: number, offset: number) => {
      const buf = f32();
      const raw = buf.subarray(IN / 4 + offset, IN / 4 + offset + 132);
      const world = Array.from({ length: 33 }, (_, i) => ({
        x: raw[i * 3], y: raw[i * 3 + 1], z: raw[i * 3 + 2], visibility: raw[99 + i],
      }));
      buf.set(ts.biomech.step({ t, image: [], world }), BIO / 4);
    },
    kernel_filter: (t: number) => {
      const buf = f32();
      const frame = unpack(buf.subarray(IN / 4, IN / 4 + CHANNELS), blank(t));
      pack(ts.smooth(frame), buf, OUT / 4);
      if (opts.grow) memory.grow(1);
    },
    kernel_angles: (offset: number) => {
      const buf = f32();
      const world = unpack(buf.subarray(offset / 4, offset / 4 + CHANNELS), blank(0)).image;
      const a = ts.angles({ t: 0, image: [], world });
      ANGLES.forEach(([name], i) => (buf[ANG / 4 + i] = a[name]));
    },
  };
  return { instance: { exports } as unknown as WebAssembly.Instance, calls };
}

const blank = (t: number): PoseFrame => ({ t, image: [], world: [] });

/** Mean frame-to-frame movement of every coordinate: the jitter the analysers see. */
function wobble(frames: PoseFrame[]): number {
  let sum = 0;
  let n = 0;
  for (let i = 1; i < frames.length; i++) {
    for (let k = 0; k < 33; k++) {
      const a = frames[i].world[k];
      const b = frames[i - 1].world[k];
      sum += Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.z - b.z);
      n += 3;
    }
  }
  return sum / n;
}

describe('kernel (TypeScript reference)', () => {
  it('passes the first frame through and keeps visibility', () => {
    const k = createTsKernel();
    const f = jittered(0);
    const out = k.smooth(f);
    expect(k.kind).toBe('ts');
    expect(out.t).toBe(f.t);
    expect(out.world[11].x).toBeCloseTo(f.world[11].x, 6);
    expect(out.world[11].visibility).toBe(f.world[11].visibility);
  });

  it('reduces jitter on a still pose and follows a moving one', () => {
    const still = Array.from({ length: 300 }, (_, i) => jitter(programmeAt(DEMO, 0)!, i * 33.3));
    const k = createTsKernel();
    const smooth = still.map((f) => k.smooth(f));
    const factor = wobble(still.slice(30)) / wobble(smooth.slice(30));
    console.info(`kernel jitter reduction on a still pose: ${factor.toFixed(1)}x`);
    expect(factor).toBeGreaterThan(3);
  });

  it('repeats the last output when time stands still and ignores non-finite values', () => {
    const k = createTsKernel();
    const a = jittered(0);
    k.smooth(a);
    const same = k.smooth({ ...jittered(500), t: a.t });
    expect(same.world[15].y).toBeCloseTo(a.world[15].y, 6);
    const broken = structuredClone(jittered(33));
    broken.world[15].y = Number.NaN;
    expect(Number.isFinite(k.smooth(broken).world[15].y)).toBe(true);
    k.reset();
    const nan = structuredClone(jittered(66));
    nan.image[0].x = Number.NaN;
    expect(k.smooth(nan).image[0].x).toBe(0);
  });

  it('computes the joint angles the analysers use', () => {
    const f = programmeAt(DEMO, 3000)!;
    const a = createTsKernel().angles(f);
    const w = f.world;
    expect(a.elbowLeft).toBeCloseTo(angleDeg(w[11], w[13], w[15]), 3);
    expect(a.bodyLineRight).toBeCloseTo(angleDeg(w[12], w[24], w[28]), 3);
    expect(Object.keys(a)).toEqual(ANGLES.map(([n]) => n));
    const zero = createTsKernel().angles({ t: 0, image: [], world: [] });
    expect(zero.kneeLeft).toBe(0);
  });

  it('mirrors the Rust angle table', () => {
    const rust = readFileSync('crates/kernel/src/lib.rs', 'utf8');
    const rows = [...rust.matchAll(/\((\d+), (\d+), (\d+)\), \/\/ /g)].map((m) => m.slice(1, 4));
    expect(rows).toEqual(ANGLES.map(([, a, b, c]) => [String(a), String(b), String(c)]));
  });

  it('keeps recognition intact on smoothed frames', () => {
    // Whole reps, circles and combinations, each followed by a pause, so neither run is cut
    // mid-movement by the end of a segment (smoothing lags by a few frames).
    const programme: Segment[] = [
      { motion: 'idle', ms: 2000 },
      { motion: 'pushups', ms: 11000 },
      { motion: 'idle', ms: 8000 },
      // 8.25 turns: the arm stops forward of the shoulder rather than jumping across the top.
      { motion: 'circlesForward', ms: 8250 },
      { motion: 'idle', ms: 8000 },
      { motion: 'shadowbox', ms: 6000 },
      { motion: 'idle', ms: 9000 },
    ];
    const run = (k: Kernel | null) => {
      const c = new Coach();
      const ends: Array<[string, number]> = [];
      for (let t = 0; t < programmeLength(programme); t += 1000 / 30) {
        const raw = programmeAt(programme, t);
        const f = raw && k ? k.smooth(jitter(raw, t)) : raw;
        for (const e of c.update(f, t, f && raw ? jitter(raw, t) : raw)) {
          if (e.type === 'end') ends.push([e.summary.exercise, e.summary.count]);
        }
      }
      return ends;
    };
    const truth = [['pushups', 5], ['armCircles', 8], ['shadowbox', 8]];
    expect(run(null)).toEqual(truth);
    expect(run(createTsKernel())).toEqual(truth);
  });
});

describe('kernel (WebAssembly wrapper)', () => {
  it('runs the buffer protocol and rebuilds its views when memory grows', () => {
    const { instance, calls } = fakeInstance({ grow: true });
    const k = wasmKernel(instance);
    const ts = createTsKernel();
    expect(k.kind).toBe('wasm');
    expect(calls).toEqual([`init:${CHANNELS}`]);
    for (let i = 0; i < 5; i++) {
      const f = jittered(i * 33);
      expect(k.smooth(f).world[16].x).toBeCloseTo(ts.smooth(f).world[16].x, 6);
    }
    const f = jittered(200);
    expect(k.angles(f)).toEqual(ts.angles(f));
    // The biomechanics go through the same buffers: the world half of the input, then out.
    const twin = createTsKernel().biomech;
    k.biomech.setMass(82);
    twin.setMass(82);
    for (let i = 0; i < 5; i++) {
      const g = jittered(300 + i * 33);
      expect([...k.biomech.step(g)]).toEqual([...twin.step(g)]);
    }
    expect(k.biomech.kind).toBe('wasm');
    expect(k.biomech.out.length).toBe(OUT_LEN);
    k.biomech.reset();
    k.reset();
    expect(calls).toContain('reset');
  });

  it('refuses a module that does not match this build', async () => {
    expect(() => wasmKernel(fakeInstance({ capacity: 16 }).instance)).toThrow(/does not match/);
    await expect(loadKernel(MISMATCHED)).rejects.toThrow(/does not match/);
  });

  it('loads from a URL, streaming or from bytes, and falls back to TypeScript', async () => {
    const serve = (type: string, status = 200) =>
      vi.fn(async () => new Response(MISMATCHED, { status, headers: { 'content-type': type } }));
    const streamed = serve('application/wasm');
    await expect(loadKernel('/k.wasm', undefined, streamed)).rejects.toThrow(/does not match/);
    expect(streamed).toHaveBeenCalledWith('/k.wasm');
    const plain = serve('application/octet-stream');
    await expect(loadKernel(new URL('https://x/k.wasm'), undefined, plain))
      .rejects.toThrow(/does not match/);
    const missing = serve('text/html', 404);
    const best = await bestKernel('/k.wasm', undefined, missing);
    expect(best.kernel.kind).toBe('ts');
    expect(best.fallback).toMatch(/HTTP 404/);
    const odd = await bestKernel('/k.wasm', undefined, vi.fn(async () => {
      throw 'offline';
    }));
    expect(odd.fallback).toBe('offline');
  });
});

describe('camera smoothing stage', () => {
  it('smooths every detected pose and passes misses through', async () => {
    const callbacks: Array<() => void> = [];
    const frames = [jittered(0), null, jittered(33)];
    const detector: PoseDetector = {
      delegate: 'CPU',
      detect: () => frames.shift() ?? null,
      close: () => {},
    };
    const stream = { getTracks: () => [] } as unknown as MediaStream;
    const video = { readyState: 4, play: async () => {}, srcObject: null };
    let clock = 0;
    const smooth = vi.fn((f: PoseFrame) => ({ ...f, t: -1 }));
    const cam = new CameraSource({
      video: video as unknown as HTMLVideoElement,
      assetBase: '/',
      media: { getUserMedia: async () => stream },
      loadDetector: async () => detector,
      now: () => (clock += 33),
      raf: (cb) => callbacks.push(cb),
      cancelRaf: () => {},
      smooth,
    });
    const seen = [...frames];
    const got: Array<PoseFrame | null> = [];
    const raw: Array<PoseFrame | null | undefined> = [];
    await cam.start((f, _video, _t, before) => {
      got.push(f);
      raw.push(before);
    });
    for (let i = 0; i < 3; i++) callbacks.shift()?.();
    cam.stop();
    expect(smooth).toHaveBeenCalledTimes(2);
    expect(got.map((f) => f?.t ?? null)).toEqual([-1, null, -1]);
    expect(raw, 'the pose before the filter comes along, for the punches (#53)').toEqual(seen);
  });
});
