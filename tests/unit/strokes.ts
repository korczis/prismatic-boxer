import { cleanFrame } from './kernel-helpers';
import type { Landmark, PoseFrame } from '../../src/vision/types';

/** How the speed of a stroke rises and falls over it (0..1), unscaled. */
export const SHAPES = {
  smooth: (p: number) => p * p * (1 - p) ** 2,
  sine: (p: number) => Math.sin(Math.PI * p),
  late: (p: number) => p ** 3 * (1 - p),
  early: (p: number) => p * (1 - p) ** 3,
} as const;
export type Shape = keyof typeof SHAPES;

/** One straight of the left hand: out from 12 to 53 cm from the shoulder, then straight back. */
export interface Stroke {
  t: number;
  out: number;
  back: number;
  shape: Shape;
}

const NEAR = 0.12;
const FAR = 0.53;
const UPPER = 0.28;
const FORE = 0.27;
const STEPS = 400;

/** The share of the way done at each share of the time. */
const DONE = Object.fromEntries(Object.entries(SHAPES).map(([name, f]) => {
  const sum = [0];
  for (let i = 1; i <= STEPS; i++) sum.push(sum[i - 1] + f((i - 0.5) / STEPS));
  return [name, sum.map((s) => s / sum[STEPS])];
})) as Record<Shape, number[]>;

function done(shape: Shape, p: number): number {
  const q = Math.min(1, Math.max(0, p)) * STEPS;
  const i = Math.min(STEPS - 1, Math.floor(q));
  return DONE[shape][i] + (DONE[shape][i + 1] - DONE[shape][i]) * (q - i);
}

/** Puts an arm's wrist `d` metres ahead of its shoulder, the elbow hanging below the line. */
function arm(w: Landmark[], side: number, d: number): void {
  const s = w[11 + side];
  const a = (UPPER ** 2 - FORE ** 2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, UPPER ** 2 - a * a));
  Object.assign(w[13 + side], { x: s.x + a * 0.4, y: s.y + h, z: s.z - a * Math.sqrt(0.84) });
  Object.assign(w[15 + side], { x: s.x + d * 0.4, y: s.y, z: s.z - d * Math.sqrt(0.84) });
}

/** The body at time t, throwing `strokes`. */
export function boxerAt(strokes: readonly Stroke[], t: number): PoseFrame {
  const f = cleanFrame(t);
  let d = NEAR;
  for (const s of strokes) {
    const u = t - s.t;
    if (u >= 0 && u < s.out) d = NEAR + (FAR - NEAR) * done(s.shape, u / s.out);
    else if (u >= s.out && u < s.out + s.back) {
      d = FAR - (FAR - NEAR) * done('smooth', (u - s.out) / s.back);
    }
  }
  arm(f.world, 0, d);
  arm(f.world, 1, NEAR);
  return f;
}

/** What a stroke really is, from 0.1 ms steps: peak speed, forearm and hand energy, mean force. */
export function truth(s: Stroke, massKg = 75): { speed: number; energy: number; force: number } {
  let speed = 0;
  let energy = 0;
  const dt = 0.1;
  let last = boxerAt([s], s.t).world;
  for (let u = dt; u <= s.out - dt; u += dt) {
    const w = boxerAt([s], s.t + u).world;
    const v = (k: number, ax: 'x' | 'y' | 'z') => ((w[k][ax] - last[k][ax]) * 1000) / dt;
    const axes = ['x', 'y', 'z'] as const;
    const hand = axes.reduce((sum, ax) => sum + v(15, ax) ** 2, 0);
    const fore = axes.reduce((sum, ax) => sum + (v(13, ax) * 0.5426 + v(15, ax) * 0.4574) ** 2, 0);
    speed = Math.max(speed, Math.sqrt(hand));
    energy = Math.max(energy, 0.5 * massKg * (0.0162 * fore + 0.0061 * hand));
    last = w;
  }
  return { speed, energy, force: (2 * energy) / (FAR - NEAR) };
}
