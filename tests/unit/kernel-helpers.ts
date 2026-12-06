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
