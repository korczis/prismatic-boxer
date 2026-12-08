/** One body landmark. Image landmarks are normalised to the frame (0..1, y down); world
 *  landmarks are metres around the hips, camera-oriented (x right, y down, z away). */
export interface Landmark {
  x: number;
  y: number;
  z: number;
  visibility?: number;
}

/** One detected pose at a moment in milliseconds. */
export interface PoseFrame {
  t: number;
  image: Landmark[];
  world: Landmark[];
}

/** MediaPipe Pose (BlazePose) landmark indices the analysers read. */
export const LM = {
  nose: 0,
  lShoulder: 11,
  rShoulder: 12,
  lElbow: 13,
  rElbow: 14,
  lWrist: 15,
  rWrist: 16,
  lHip: 23,
  rHip: 24,
  lKnee: 25,
  rKnee: 26,
  lAnkle: 27,
  rAnkle: 28,
  lHeel: 29,
  rHeel: 30,
  lFootIndex: 31,
  rFootIndex: 32,
} as const;

export const LANDMARK_COUNT = 33;

/** Bones drawn over the video, as pairs of landmark indices. */
export const BONES: ReadonlyArray<readonly [number, number]> = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16],
  [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28],
  [0, 11], [0, 12],
];

export type Exercise =
  | 'armCircles'
  | 'pushups'
  | 'shadowbox'
  | 'squats'
  | 'lunges'
  | 'jumpingJacks'
  | 'highKnees'
  | 'plank';

export const EXERCISES: readonly Exercise[] = [
  'armCircles',
  'pushups',
  'shadowbox',
  'squats',
  'lunges',
  'jumpingJacks',
  'highKnees',
  'plank',
];

/** The exercises counted in reps, set by set to a target, with the work not timed. */
export type RepExercise = 'pushups' | 'squats';
export const countsReps = (e: Exercise): e is RepExercise => e === 'pushups' || e === 'squats';
