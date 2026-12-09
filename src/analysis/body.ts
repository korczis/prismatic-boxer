import { threshold } from '../content';
import { LM, type Landmark, type PoseFrame } from '../vision/types';
import { angleDeg, dist, dot, mid, norm, scale, sub, unit, visibility } from './geometry';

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

/** How long (ms) a joint may drop out of view, or a frame be missing, before a movement in
 *  progress is forgotten (content/thresholds/POSE_GAP.json). */
export const POSE_GAP = threshold('POSE_GAP');

/** Whether the forearm lies along the floor (a forearm plank) rather than standing on the hand. */
export function onForearm(a: Arm): boolean {
  return a.wrist.y - a.elbow.y < 0.25 * dist(a.elbow, a.wrist);
}

/** Whether the arm carries the body: the upper arm, or the whole straight arm, under the shoulder
 *  and at most about 50 degrees off vertical. Lying flat, whatever the arms do, it does not. */
export function armSupports(a: Arm): boolean {
  return a.elbow.y - a.shoulder.y >= 0.6 * dist(a.shoulder, a.elbow)
    || a.wrist.y - a.shoulder.y >= 0.6 * a.length;
}

/**
 * One foot ahead of the other: the ankles' distance across the hip line, over the floor, as a
 * share of the shin. Feet side by side, however wide, read 0.
 */
export function footSplit(f: PoseFrame): number {
  const w = f.world;
  const level = (a: Landmark, b: Landmark) => ({ ...sub(a, b), y: 0 });
  const step = level(w[LM.lAnkle], w[LM.rAnkle]);
  const hips = unit(level(w[LM.rHip], w[LM.lHip]));
  const shin = Math.max(dist(w[LM.lKnee], w[LM.lAnkle]), dist(w[LM.rKnee], w[LM.rAnkle]));
  return norm(sub(step, scale(hips, dot(step, hips)))) / (shin || 1);
}

/** The side whose arm the camera sees better. */
export function bestSide(f: PoseFrame): Side {
  return arm(f, 'left').visibility >= arm(f, 'right').visibility ? 'left' : 'right';
}

/** Whether at least one hip is seen: a camera at a desk sees only the upper body. */
export function hipsSeen(f: PoseFrame, min = 0.5): boolean {
  return Math.max(visibility(f.world[LM.lHip]), visibility(f.world[LM.rHip])) >= min;
}

/**
 * Torso tilt from vertical in the image, degrees: 0 standing, 90 lying. With the hips out of
 * view the pose model only guesses them, so the tilt is not read and the person counts as
 * upright: nobody lies in a plank with their hips outside a webcam's picture.
 */
export function torsoTilt(f: PoseFrame): number {
  if (!hipsSeen(f)) return 0;
  const i = f.image;
  const s = mid(i[LM.lShoulder], i[LM.rShoulder]);
  const h = mid(i[LM.lHip], i[LM.rHip]);
  const dx = Math.abs(s.x - h.x);
  const dy = Math.abs(s.y - h.y);
  return (Math.atan2(dx, dy) * 180) / Math.PI;
}

/**
 * Whether enough of the body is in view to analyse: one shoulder suffices. Side-on (push-ups)
 * the far side is hidden, and at a desk the camera sees only the upper body, the hips under the
 * table (the owner's report, 2026-12-06: "Nikdo v záběru" while circling arms in front of a
 * laptop). Each analyser asks for the joints it needs; push-ups need the hips through the tilt.
 */
export function present(f: PoseFrame | null, min = 0.5): f is PoseFrame {
  if (!f || f.world.length < 29) return false;
  return Math.max(visibility(f.world[LM.lShoulder]), visibility(f.world[LM.rShoulder])) >= min;
}
