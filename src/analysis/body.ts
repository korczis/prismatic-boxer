import { LM, type Landmark, type PoseFrame } from '../vision/types';
import { angleDeg, dist, mid, visibility } from './geometry';

export type Side = 'left' | 'right';

export interface Arm {
  shoulder: Landmark;
  elbow: Landmark;
  wrist: Landmark;
  /** Upper arm plus forearm, metres. */
  length: number;
  /** Elbow angle in degrees, 180 = straight. */
  elbowAngle: number;
  visibility: number;
}

export function arm(f: PoseFrame, side: Side): Arm {
  const w = f.world;
  const [s, e, r] = side === 'left'
    ? [w[LM.lShoulder], w[LM.lElbow], w[LM.lWrist]]
    : [w[LM.rShoulder], w[LM.rElbow], w[LM.rWrist]];
  return {
    shoulder: s,
    elbow: e,
    wrist: r,
    length: dist(s, e) + dist(e, r),
    elbowAngle: angleDeg(s, e, r),
    visibility: Math.min(visibility(s), visibility(e), visibility(r)),
  };
}

/** The side whose arm the camera sees better. */
export function bestSide(f: PoseFrame): Side {
  return arm(f, 'left').visibility >= arm(f, 'right').visibility ? 'left' : 'right';
}

/** Torso tilt from vertical in the image, degrees: 0 standing, 90 lying. */
export function torsoTilt(f: PoseFrame): number {
  const i = f.image;
  const s = mid(i[LM.lShoulder], i[LM.rShoulder]);
  const h = mid(i[LM.lHip], i[LM.rHip]);
  const dx = Math.abs(s.x - h.x);
  const dy = Math.abs(s.y - h.y);
  return (Math.atan2(dx, dy) * 180) / Math.PI;
}

/** Whether enough of the body is in view to analyse. */
export function present(f: PoseFrame | null, min = 0.5): f is PoseFrame {
  if (!f || f.world.length < 29) return false;
  // Side-on (push-ups) the far side is hidden, so one shoulder and one hip suffice.
  const seen = (a: number, b: number) => Math.max(visibility(f.world[a]), visibility(f.world[b]));
  return seen(LM.lShoulder, LM.rShoulder) >= min && seen(LM.lHip, LM.rHip) >= min;
}
