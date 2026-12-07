// The humanoid33 skeleton of the synthetic athlete: the thirteen joints every pose models and the
// heels and toes a boxing stance adds (named as in `LM`), its bone lengths and the two-bone
// inverse kinematics that places an elbow between a shoulder and a wrist target. Kinematic only:
// no masses, no forces, no joint limits beyond the arm's reach.
import { add, dot, norm, scale, sub, unit, type Vec } from '../analysis/geometry';
import { LM } from '../vision/types';

export type { Vec } from '../analysis/geometry';

/** Heels and toes: a boxing stance places them, the other poses do not model them. */
export const FOOT_NAMES = ['lHeel', 'rHeel', 'lFootIndex', 'rFootIndex'] as const;
export type FootName = (typeof FOOT_NAMES)[number];
/** Any landmark the analysers read, by the name `LM` gives it. */
export type LandmarkName = keyof typeof LM;
export const LANDMARK_NAMES = Object.keys(LM) as LandmarkName[];
/** A joint every pose models. */
export type JointName = Exclude<LandmarkName, FootName>;
export const JOINT_NAMES = LANDMARK_NAMES.filter((n): n is JointName =>
  !FOOT_NAMES.includes(n as FootName));

/** The skeleton families the engine evaluates; a scenario names one. */
export const SKELETONS = ['humanoid33'] as const;
export type SkeletonId = (typeof SKELETONS)[number];

/** Anatomical side: +1 left, -1 right (the athlete's own left, camera-oriented x to the right). */
export type SideSign = 1 | -1;

/** Default bone lengths of the arm (m): upper arm and forearm. */
export const UPPER_ARM = 0.28;
export const FOREARM = 0.27;

/** The arm's geometry an evaluation uses, derived from the athlete's proportions. */
export interface ArmGeometry {
  upper: number;
  fore: number;
  reach: number;
}

export const armGeometry = (upper = UPPER_ARM, fore = FOREARM): ArmGeometry =>
  ({ upper, fore, reach: upper + fore });

/** Joint positions of one pose, indexed by landmark (LM values), in metres. */
export type JointMap = Partial<Record<number, Vec>>;

export const RAD = Math.PI / 180;
export const v = (x: number, y: number, z: number): Vec => ({ x, y, z });
export const mix = (a: Vec, b: Vec, k: number): Vec => add(a, scale(sub(b, a), k));
/** 0 -> 1 -> 0 over p in [0, 1]. */
export const bump = (p: number): number => Math.sin(Math.PI * p);

/** Two-bone inverse kinematics: the elbow between a shoulder and a wrist target. */
export function elbow(
  arm: ArmGeometry, s: Vec, target: Vec, hint: Vec,
): { elbow: Vec; wrist: Vec } {
  let d = sub(target, s);
  let len = norm(d);
  if (len > arm.reach * 0.999) {
    d = scale(d, (arm.reach * 0.999) / len);
    len = arm.reach * 0.999;
  }
  const u = unit(d);
  const along = (arm.upper * arm.upper - arm.fore * arm.fore + len * len) / (2 * len);
  const height = Math.sqrt(Math.max(0, arm.upper * arm.upper - along * along));
  const p = unit(sub(hint, scale(u, dot(hint, u))));
  return { elbow: add(s, add(scale(u, along), scale(p, height))), wrist: add(s, d) };
}

/** Landmark ids of one side's arm and leg. */
export const SIDE_JOINTS: Record<SideSign, { shoulder: number; elbow: number; wrist: number;
  hip: number; knee: number; ankle: number; heel: number; toe: number; }> = {
  1: { shoulder: LM.lShoulder, elbow: LM.lElbow, wrist: LM.lWrist, hip: LM.lHip, knee: LM.lKnee,
    ankle: LM.lAnkle, heel: LM.lHeel, toe: LM.lFootIndex },
  [-1]: { shoulder: LM.rShoulder, elbow: LM.rElbow, wrist: LM.rWrist, hip: LM.rHip,
    knee: LM.rKnee, ankle: LM.rAnkle, heel: LM.rHeel, toe: LM.rFootIndex },
};

/** The landmark on the other side of the body (the nose is its own mirror). */
export const MIRROR_OF: Record<number, number> = Object.fromEntries(
  LANDMARK_NAMES.map((n) => {
    const other = n.startsWith('l') ? `r${n.slice(1)}` : n.startsWith('r') ? `l${n.slice(1)}` : n;
    return [LM[n], LM[other as LandmarkName]];
  }),
);
