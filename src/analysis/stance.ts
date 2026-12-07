import { LM, type PoseFrame } from '../vision/types';
import { Ema } from './geometry';
import type { Stance } from './techniques';

/**
 * How much nearer the camera (m) the left side must be than the right, shoulders and guard hands
 * summed, to read an orthodox stance (and the right side for southpaw). Below it: square, unknown.
 */
export const STANCE_MARGIN = 0.08;
/** Smoothing of the stance reading per frame in guard (exponential, 0..1). */
export const STANCE_SMOOTH = 0.05;

/** The shoulder line's turn about the vertical (degrees): positive with the left shoulder nearer
 *  the camera. World z grows away from the camera. */
export function shoulderYaw(f: PoseFrame): number {
  const l = f.world[LM.lShoulder];
  const r = f.world[LM.rShoulder];
  return (Math.atan2(r.z - l.z, l.x - r.x) * 180) / Math.PI;
}

/** The angle between two shoulder turns (degrees, 0..180), across the +-180 seam too. */
export const turnBetween = (a: number, b: number): number =>
  Math.abs(((((a - b) % 360) + 540) % 360) - 180);

/**
 * Reads orthodox or southpaw from the depth of the shoulders and of the guard hands, only while
 * both hands are in guard: a punch moves both. Experimental: depth is the pose model's weakest
 * axis (glossary entry `orthodox`).
 */
export class StanceReader {
  private readonly lean = new Ema(STANCE_SMOOTH);
  private read: Stance | null = null;

  update(f: PoseFrame, inGuard: boolean): void {
    if (!inGuard) return;
    const w = f.world;
    const v = this.lean.next((w[LM.rShoulder].z - w[LM.lShoulder].z)
      + (w[LM.rWrist].z - w[LM.lWrist].z));
    // Hysteresis: a stance once read holds until the lean falls to half the margin.
    if (v >= STANCE_MARGIN) this.read = 'orthodox';
    else if (v <= -STANCE_MARGIN) this.read = 'southpaw';
    else if (Math.abs(v) < STANCE_MARGIN / 2) this.read = null;
  }

  get stance(): Stance | null {
    return this.read;
  }
}
