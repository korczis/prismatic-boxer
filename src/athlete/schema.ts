// The portable form of a synthetic-athlete scenario (boxer.scenario/v1): plain, versioned,
// JSON-serialisable data. Nothing here runs; `validate.ts` checks it and `engine.ts` evaluates
// it. A scenario never carries code: motions are named operators of a registry (`motions.ts`).
import type { LandmarkName, SkeletonId } from './skeleton';

export const SCENARIO_SCHEMA = 'boxer.scenario/v1';
export const OBSERVER_SCHEMA = 'boxer.observer/v1';

export type Stance = 'orthodox' | 'southpaw';
export type Handedness = 'left' | 'right';
export type Role = 'lead' | 'rear';
export type AnatomicalSide = 'left' | 'right';

/** Who moves: separate from any movement. Anatomical left/right is never the boxing lead/rear:
 *  the stance maps one onto the other (orthodox: lead = left, southpaw: lead = right). */
export interface AthleteSpec {
  id: string;
  skeleton: SkeletonId;
  /** The stronger hand. It sets the stance's default; it moves nothing by itself. */
  handedness: Handedness;
  stance: Stance;
  /** Bone lengths of the arm (m); the reach is their sum. */
  proportions: { upperArm: number; forearm: number };
  /** What the athlete does while nothing is active (a `delay`): stand in guard, or stand. */
  rest: 'guard' | 'stand';
}

export type ParamValue = string | number;
export type Params = Readonly<Record<string, ParamValue>>;

/** One node of the motion tree. Durations are milliseconds; intervals are half-open. */
export type MotionNode =
  | { readonly op: 'motion'; readonly id: string; readonly params?: Params }
  | { readonly op: 'sequence'; readonly children: readonly MotionNode[] }
  | { readonly op: 'repeat'; readonly count: number; readonly child: MotionNode }
  | { readonly op: 'loop'; readonly ms: number; readonly child: MotionNode }
  | { readonly op: 'delay'; readonly ms: number }
  | { readonly op: 'parallel'; readonly children: readonly MotionNode[] }
  | { readonly op: 'timeScale'; readonly factor: number; readonly child: MotionNode }
  | { readonly op: 'mirror'; readonly child: MotionNode }
  | { readonly op: 'transform'; readonly yaw: number; readonly child: MotionNode }
  | { readonly op: 'blend'; readonly weight: number;
    readonly children: readonly [MotionNode, MotionNode] };

export type MotionOp = MotionNode['op'];
export const MOTION_OPS: readonly MotionOp[] = [
  'motion', 'sequence', 'repeat', 'loop', 'delay', 'parallel', 'timeScale', 'mirror',
  'transform', 'blend',
];

/** A joint the observer acts on: anatomical, or by boxing role (resolved with the stance). */
export type JointRef = LandmarkName | `${Role}${'Wrist' | 'Elbow' | 'Shoulder'}`;

/** The virtual sensor: what a camera and a pose model would report of the true pose. */
export interface ObserverSpec {
  /** Noise generator: `hash/v1` is integer-keyed by seed and time and portable; `sin/v1` is the
   *  seedless hash the athlete always used, kept so the existing demo is unchanged. */
  noise: 'hash/v1' | 'sin/v1';
  /** Peak-to-peak jitter of every world coordinate (m); uniform in [-j/2, j/2). */
  jitter: number;
  /** Peak-to-peak extra jitter of every image coordinate (share of the picture). */
  imageJitter: number;
  /** Share of the true depth (z) reported: a camera facing the athlete sees depth poorly. */
  depth: number;
  /** Visibility reported for a modelled joint in plain view. */
  visibility: number;
  /** Visibility reported for the landmarks the skeleton does not model (at the nose). */
  unmodelled: number;
  /** Joints hidden from the camera, over [from, to) ms of the scenario (whole run if absent). */
  occlude: ReadonlyArray<{ joint: JointRef; visibility: number; from?: number; to?: number }>;
  /** Share of frames lost entirely, 0..1, decided per frame by the seeded generator. */
  dropout: number;
  /** Where the hips sit in the picture and how many picture heights a metre spans. Without a
   *  `distance` the camera follows the hips and nothing shrinks with depth; with one it is a
   *  pinhole standing still that far (m) in front of where the athlete starts, `scale` holding
   *  at that distance, so travel through the room shows. */
  camera: { cx: number; cy: number; scale: number; distance?: number };
  /** Report landmarks outside the picture as unseen (visibility 0). */
  crop: boolean;
}

/** A complete scenario: who, what, with which seed, seen how. */
export interface Scenario {
  schema: typeof SCENARIO_SCHEMA;
  id: string;
  /** Seeds every stochastic dimension (the observer's noise and dropout); the motion has none. */
  seed: number;
  /** Sampling past the end wraps around instead of being refused. */
  loop: boolean;
  athlete: AthleteSpec;
  motion: MotionNode;
  observer: ObserverSpec;
}

/** One problem found in a scenario, at a JSON pointer into it. */
export interface Diagnostic {
  path: string;
  code: 'schema' | 'type' | 'unknown-op' | 'unknown-motion' | 'param' | 'count' | 'duration'
    | 'channel-conflict' | 'blend' | 'range' | 'too-large';
  message: string;
}

/** A scenario that cannot be compiled, with every problem found. */
export class ScenarioError extends Error {
  constructor(readonly diagnostics: readonly Diagnostic[]) {
    super(diagnostics.map((d) => `${d.path || '/'}: ${d.message}`).join('\n'));
    this.name = 'ScenarioError';
  }
}
