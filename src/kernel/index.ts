import { LANDMARK_COUNT, type Landmark, type PoseFrame } from '../vision/types';
import { createTsBiomech, OUT_LEN, packWorld, type Biomech } from './biomech';

/**
 * The pose kernel: a One Euro filter over every landmark coordinate and the joint angles the
 * analysers reason about. The Rust implementation (crates/kernel, compiled to WebAssembly) runs
 * in the browser; the TypeScript one below is its fallback and its test oracle.
 */

/** Angles in the order the kernel writes them: [name, first, vertex, last] landmark indices.
 *  Mirrors ANGLE_TABLE in crates/kernel/src/lib.rs. */
export const ANGLES = [
  ['elbowLeft', 11, 13, 15],
  ['elbowRight', 12, 14, 16],
  ['shoulderLeft', 13, 11, 23],
  ['shoulderRight', 14, 12, 24],
  ['hipLeft', 11, 23, 25],
  ['hipRight', 12, 24, 26],
  ['kneeLeft', 23, 25, 27],
  ['kneeRight', 24, 26, 28],
  ['bodyLineLeft', 11, 23, 27],
  ['bodyLineRight', 12, 24, 28],
] as const;

export type AngleName = (typeof ANGLES)[number][0];
export type JointAngles = Record<AngleName, number>;

/** One Euro parameters (Casiraghi et al. 2012). Units: landmark units and seconds. */
export interface FilterParams {
  /** Cutoff (Hz) when still: lower is steadier. */
  minCutoff: number;
  /** How fast the cutoff rises with speed: higher follows quick motion (punches) closer. */
  beta: number;
  /** Cutoff (Hz) of the speed estimate. */
  dCutoff: number;
}

/**
 * Tuned on the synthetic athlete with camera-like jitter (tests/unit/kernel.test.ts): a still
 * pose trembles several times less, while a 300 ms straight punch keeps its full extension.
 * With beta 1 the filter lagged a punch enough to report every straight as bent.
 */
export const DEFAULT_PARAMS: FilterParams = { minCutoff: 1.5, beta: 10, dCutoff: 1.0 };

/** Image (x, y, z) then world (x, y, z) for each of the 33 landmarks. */
export const CHANNELS = LANDMARK_COUNT * 6;
const WORLD = LANDMARK_COUNT * 3;

export interface Kernel {
  readonly kind: 'wasm' | 'ts';
  /** The filtered pose; visibility passes through unchanged. */
  smooth(frame: PoseFrame): PoseFrame;
  angles(frame: PoseFrame): JointAngles;
  /** The biomechanics over the world landmarks (crates/kernel/src/biomech.rs). */
  readonly biomech: Biomech;
  reset(): void;
}

/** Writes a frame's coordinates into `buf` (image then world), f32 like the WASM buffer. */
export function pack(frame: PoseFrame, buf: Float32Array, offset = 0): void {
  const put = (ls: Landmark[], base: number) => {
    for (let i = 0; i < LANDMARK_COUNT; i++) {
      const l = ls[i];
      buf[base + i * 3] = l?.x ?? 0;
      buf[base + i * 3 + 1] = l?.y ?? 0;
      buf[base + i * 3 + 2] = l?.z ?? 0;
    }
  };
  put(frame.image, offset);
  put(frame.world, offset + WORLD);
}

/** A frame with coordinates read back from `buf`, visibility taken from `like`. */
export function unpack(buf: ArrayLike<number>, like: PoseFrame): PoseFrame {
  const get = (ls: Landmark[], base: number): Landmark[] =>
    Array.from({ length: LANDMARK_COUNT }, (_, i) => ({
      x: buf[base + i * 3],
      y: buf[base + i * 3 + 1],
      z: buf[base + i * 3 + 2],
      visibility: ls[i]?.visibility,
    }));
  return { t: like.t, image: get(like.image, 0), world: get(like.world, WORLD) };
}

const named = (values: ArrayLike<number>): JointAngles =>
  Object.fromEntries(ANGLES.map(([name], i) => [name, values[i]])) as JointAngles;

function angleDeg(p: ArrayLike<number>, a: number, b: number, c: number): number {
  const ux = p[a * 3] - p[b * 3];
  const uy = p[a * 3 + 1] - p[b * 3 + 1];
  const uz = p[a * 3 + 2] - p[b * 3 + 2];
  const vx = p[c * 3] - p[b * 3];
  const vy = p[c * 3 + 1] - p[b * 3 + 1];
  const vz = p[c * 3 + 2] - p[b * 3 + 2];
  const nu = Math.sqrt(ux * ux + uy * uy + uz * uz);
  const nv = Math.sqrt(vx * vx + vy * vy + vz * vz);
  if (nu === 0 || nv === 0) return 0;
  const cos = Math.min(1, Math.max(-1, (ux * vx + uy * vy + uz * vz) / (nu * nv)));
  return (Math.acos(cos) * 180) / Math.PI;
}

const alpha = (cutoff: number, dt: number) => 1 / (1 + 1 / (2 * Math.PI * cutoff) / dt);

/** The TypeScript kernel: the same maths as crates/kernel/src/lib.rs, in f64 with f32 I/O. */
export function createTsKernel(params: FilterParams = DEFAULT_PARAMS): Kernel {
  const x = new Float64Array(CHANNELS);
  const dx = new Float64Array(CHANNELS);
  const input = new Float32Array(CHANNELS);
  const output = new Float32Array(CHANNELS);
  let primed = false;
  let tPrev = 0;
  const filter = (t: number) => {
    if (!primed) {
      for (let i = 0; i < CHANNELS; i++) {
        x[i] = Number.isFinite(input[i]) ? input[i] : 0;
        dx[i] = 0;
        output[i] = x[i];
      }
      tPrev = t;
      primed = true;
      return;
    }
    const dt = (t - tPrev) / 1000;
    if (!(dt > 0)) {
      output.set(x);
      return;
    }
    tPrev = t;
    const aD = alpha(params.dCutoff, dt);
    for (let i = 0; i < CHANNELS; i++) {
      const v = input[i];
      if (!Number.isFinite(v)) {
        output[i] = x[i];
        continue;
      }
      dx[i] += aD * ((v - x[i]) / dt - dx[i]);
      x[i] += alpha(params.minCutoff + params.beta * Math.abs(dx[i]), dt) * (v - x[i]);
      output[i] = x[i];
    }
  };
  return {
    kind: 'ts',
    biomech: createTsBiomech(),
    smooth(frame) {
      pack(frame, input);
      filter(frame.t);
      return unpack(output, frame);
    },
    angles(frame) {
      const w = new Float32Array(CHANNELS);
      pack({ t: 0, image: frame.world, world: [] }, w);
      return named(ANGLES.map(([, a, b, c]) => Math.fround(angleDeg(w, a, b, c))));
    },
    reset() {
      primed = false;
      x.fill(0);
      dx.fill(0);
    },
  };
}

interface KernelExports {
  memory: WebAssembly.Memory;
  kernel_init(channels: number, minCutoff: number, beta: number, dCutoff: number): void;
  kernel_reset(): void;
  kernel_capacity(): number;
  kernel_input_ptr(): number;
  kernel_output_ptr(): number;
  kernel_angles_ptr(): number;
  kernel_angle_count(): number;
  kernel_filter(t: number): void;
  kernel_angles(offset: number): void;
  kernel_bio_mass(kg: number): void;
  kernel_bio_boxing(on: number): void;
  kernel_bio_reset(): void;
  kernel_bio_ptr(): number;
  kernel_bio_len(): number;
  kernel_bio_step(t: number, offset: number): void;
}

/** Wraps an instantiated kernel module. */
export function wasmKernel(
  instance: WebAssembly.Instance,
  params: FilterParams = DEFAULT_PARAMS,
): Kernel {
  const k = instance.exports as unknown as KernelExports;
  if (k.kernel_capacity() < CHANNELS || k.kernel_angle_count() !== ANGLES.length
    || k.kernel_bio_len?.() !== OUT_LEN) {
    throw new Error('the kernel module does not match this build');
  }
  k.kernel_init(CHANNELS, params.minCutoff, params.beta, params.dCutoff);
  // Views are rebuilt if the memory ever grows (growing detaches the old buffer).
  let buffer: ArrayBuffer | null = null;
  let input!: Float32Array;
  let output!: Float32Array;
  let angles!: Float32Array;
  let bio!: Float32Array;
  const views = () => {
    if (buffer === k.memory.buffer) return;
    buffer = k.memory.buffer;
    input = new Float32Array(buffer, k.kernel_input_ptr(), k.kernel_capacity());
    output = new Float32Array(buffer, k.kernel_output_ptr(), CHANNELS);
    angles = new Float32Array(buffer, k.kernel_angles_ptr(), ANGLES.length);
    bio = new Float32Array(buffer, k.kernel_bio_ptr(), OUT_LEN);
  };
  // The biomechanics read the world half of the input buffer (WORLD onwards, then the
  // visibilities): 132 values, inside the kernel's 256 (a unit test holds the two together).
  const biomech: Biomech = {
    kind: 'wasm',
    get out() {
      views();
      return bio;
    },
    step(frame) {
      views();
      packWorld(frame, input, WORLD);
      k.kernel_bio_step(frame.t, WORLD);
      views();
      return bio;
    },
    setMass: (kg) => k.kernel_bio_mass(kg),
    setBoxing: (on) => k.kernel_bio_boxing(on ? 1 : 0),
    reset: () => k.kernel_bio_reset(),
  };
  return {
    kind: 'wasm',
    biomech,
    smooth(frame) {
      views();
      pack(frame, input);
      k.kernel_filter(frame.t);
      views();
      return unpack(output, frame);
    },
    angles(frame) {
      views();
      // The world landmarks go where the angle pass reads them: the start of the input.
      pack({ t: 0, image: frame.world, world: [] }, input);
      k.kernel_angles(0);
      views();
      return named(angles);
    },
    reset() {
      k.kernel_reset();
    },
  };
}

/** Instantiates the kernel from bytes, or from a URL (streaming when the server allows it). */
export async function loadKernel(
  source: string | URL | BufferSource,
  params: FilterParams = DEFAULT_PARAMS,
  fetcher: typeof fetch = globalThis.fetch,
): Promise<Kernel> {
  if (typeof source !== 'string' && !(source instanceof URL)) {
    const { instance } = await WebAssembly.instantiate(source, {});
    return wasmKernel(instance, params);
  }
  const response = await fetcher(source);
  if (!response.ok) throw new Error(`kernel ${String(source)}: HTTP ${response.status}`);
  const copy = response.clone();
  try {
    const { instance } = await WebAssembly.instantiateStreaming(response, {});
    return wasmKernel(instance, params);
  } catch {
    // A server without the application/wasm type: compile from the bytes instead.
    const { instance } = await WebAssembly.instantiate(await copy.arrayBuffer(), {});
    return wasmKernel(instance, params);
  }
}

/** The WASM kernel when it loads, else the TypeScript one, with the reason it fell back. */
export async function bestKernel(
  url: string | URL,
  params: FilterParams = DEFAULT_PARAMS,
  fetcher: typeof fetch = globalThis.fetch,
): Promise<{ kernel: Kernel; fallback: string | null }> {
  try {
    return { kernel: await loadKernel(url, params, fetcher), fallback: null };
  } catch (e) {
    return { kernel: createTsKernel(params), fallback: e instanceof Error ? e.message : String(e) };
  }
}
