import { DEMO, programmeAt } from '../../src/demo/synth';
import type { PoseFrame } from '../../src/vision/types';

/** Deterministic noise in [-0.5, 0.5) for a time and a channel. */
function noise(t: number, k: number): number {
  const s = Math.sin(t * 7.13 + k * 91.7) * 15731.743;
  return s - Math.floor(s) - 0.5;
}

/** A pose with camera-like jitter (about 1 cm in the world, 0.5 % of the frame in the image). */
export function jitter(f: PoseFrame, t: number): PoseFrame {
  const shake = (ls: PoseFrame['world'], amp: number, k0: number) =>
    ls.map((l, i) => ({
      ...l,
      x: l.x + noise(t, k0 + i * 3) * amp,
      y: l.y + noise(t, k0 + i * 3 + 1) * amp,
      z: l.z + noise(t, k0 + i * 3 + 2) * amp,
    }));
  return { t, image: shake(f.image, 0.01, 0), world: shake(f.world, 0.02, 500) };
}

/** The demo programme at time t with jitter added. */
export const jittered = (t: number): PoseFrame => jitter(programmeAt(DEMO, t)!, t);

/** A standing body (world metres around the hips, y down), arms hanging, every joint seen. */
export function cleanFrame(t: number): PoseFrame {
  const world = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0, visibility: 0.95 }));
  const put = (k: number, x: number, y: number, z = 0) => Object.assign(world[k], { x, y, z });
  put(0, 0, -0.72, -0.08);
  for (const [side, sign] of [[0, 1], [1, -1]]) {
    put(11 + side, 0.18 * sign, -0.5);
    put(13 + side, 0.2 * sign, -0.22);
    put(15 + side, 0.2 * sign, 0.05);
    put(23 + side, 0.1 * sign, 0);
    put(25 + side, 0.1 * sign, 0.45);
    put(27 + side, 0.1 * sign, 0.88);
  }
  return { t, world, image: world.map((l) => ({ ...l })) };
}

/** A seeded normal noise source. */
export function normal(seed: number): () => number {
  let s = seed * 7919 + 1;
  const u = () => (s = (s * 16807) % 2147483647) / 2147483647;
  return () => Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u());
}

/** Moves every world landmark by normal noise of `sd` metres. */
export function shaken(f: PoseFrame, sd: number, noise: () => number): PoseFrame {
  for (const l of f.world) {
    l.x += sd * noise();
    l.y += sd * noise();
    l.z += sd * noise();
  }
  return f;
}
