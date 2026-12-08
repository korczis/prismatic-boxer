import { add, dot, norm, scale, sub, unit, type Vec } from '../analysis/geometry';
import { LANDMARK_COUNT, LM, type Exercise, type Landmark, type PoseFrame } from '../vision/types';
import {
  DEFAULT_PUSHUP_DEFINITION, DEFAULT_PUSHUP_DEFINITIONS, MAX_PUSHUP_BOTTOM_HEIGHT_M,
  resolvePushupDefinition, type PushupDefinition, type PushupDefinitions,
} from './pushup-definition';

export { DEFAULT_PUSHUP_DEFINITION } from './pushup-definition';

/**
 * A kinematic athlete: poses computed from joint angles over time, in the same shape the pose
 * model returns. It drives the demo (training without a camera) and the tests, so both exercise
 * the very code a camera feeds.
 */
export type Motion =
  | 'absent'
  | 'idle'
  | 'pushups'
  | 'pushupsSag'
  | 'pushupsShallow'
  | 'squats'
  | 'squatsShallow'
  | 'circlesForward'
  | 'circlesBackward'
  | 'circlesBent'
  | 'circlesSide'
  | 'circlesAlternate'
  | 'circlesFlat'
  | 'shadowbox'
  | 'shadowboxGuardDown'
  | LegMotion
  | Drill;

/** Lunges, jumping jacks and plank holds, clean and with each fault the analysers name. */
export type LegMotion =
  | 'lunges'
  | 'lungesShallow'
  | 'lungesKneeForward'
  | 'lungesValgus'
  | 'lungesLean'
  | 'jacks'
  | 'jacksLowArms'
  | 'jacksNarrow'
  | 'highKnees'
  | 'highKneesRun'
  | 'highKneesLow'
  | 'highKneesLean'
  | 'plank'
  | 'plankHigh'
  | 'plankSag'
  | 'plankPike';

/**
 * Boxing drills of an athlete in a stance, whose shoulders turn into every punch: each one
 * reproduces a technique the shadowbox analyser recognises, with a known truth for the tests and
 * a pose sequence for the glossary's figures.
 */
export type Drill =
  | 'boxOrthodox'
  | 'boxSouthpaw'
  | 'boxFrontal'
  | 'bodyShots'
  | 'overhand'
  | 'slips'
  | 'rolls'
  | 'ducks'
  | 'blocks'
  | 'parries'
  | 'combos'
  | 'sloppy'
  | 'bodyStraights'
  | 'combosMore'
  | 'combosFootwork'
  | 'checkHooks'
  | 'pivots'
  | 'steps'
  | 'lateral'
  | 'shuffles'
  | 'pendulums'
  | 'switches'
  | 'angles'
  | 'circling'
  | 'pivotsSouthpaw'
  | 'stepCombos'
  | 'pendulumCross'
  | 'doubles';

export interface Segment {
  motion: Motion;
  ms: number;
  /** Stable definition id for a configurable motion; omitted segments use that motion's default. */
  definitionId?: string;
}

/** One push-up, top to top (ms). */
export const PUSHUP_MS = DEFAULT_PUSHUP_DEFINITION.cycleMs;
/** Fixed shallow negative used to verify that an incomplete push-up is never a full repetition. */
export const PUSHUP_SHALLOW_BOTTOM_HEIGHT_M = MAX_PUSHUP_BOTTOM_HEIGHT_M;
/** One squat, standing to standing (ms). */
export const SQUAT_MS = 2500;
/** One arm circle (ms). */
export const CIRCLE_MS = 1000;
/** The shadowbox combination repeats every COMBO_MS: left jab, right cross, left hook, right
 *  uppercut, each from `at` for `dur` ms. */
export const COMBO_MS = 3000;
const COMBO = { jab: { at: 0, dur: 300 }, cross: { at: 500, dur: 300 },
  hook: { at: 1100, dur: 450 }, upper: { at: 1700, dur: 400 } } as const;
/** One lunge, standing to standing (ms); the legs take turns in front. */
export const LUNGE_MS = 2400;
/** One jumping jack, closed to closed (ms). */
export const JACK_MS = 1000;
/** Two high knees, the left and then the right (ms). */
export const HIGH_KNEES_MS = 1000;
/** A faulty plank breaks its line for the first half of every PLANK_CYCLE_MS. */
export const PLANK_CYCLE_MS = 4000;

/**
 * What a person labelling `ms` of a motion would count: the reps and circles it completes, and
 * the punches it throws. It is the truth of the demo athlete's trace labels (src/replay/demo.ts).
 */
export function truthCount(motion: Motion, ms: number,
  definition: PushupDefinition = DEFAULT_PUSHUP_DEFINITION): { exercise: Exercise | null;
  count: number } {
  const done = (period: number, ends: number[]) => {
    let n = 0;
    for (let c = 0; c < ms; c += period) n += ends.filter((e) => c + e <= ms).length;
    return n;
  };
  if (motion === 'idle' || motion === 'absent') return { exercise: null, count: 0 };
  if (motion.startsWith('pushups')) {
    return { exercise: 'pushups', count: done(definition.cycleMs, [definition.cycleMs]) };
  }
  if (motion.startsWith('circles')) {
    return { exercise: 'armCircles', count: done(CIRCLE_MS, [CIRCLE_MS]) };
  }
  if (motion === 'squats') return { exercise: 'squats', count: done(SQUAT_MS, [SQUAT_MS]) };
  // A squat that never reaches depth is not a rep.
  if (motion === 'squatsShallow') return { exercise: 'squats', count: 0 };
  if (motion.startsWith('lunges')) {
    const n = motion === 'lungesShallow' ? 0 : done(LUNGE_MS, [LUNGE_MS]);
    return { exercise: 'lunges', count: n };
  }
  if (motion.startsWith('jacks')) {
    return { exercise: 'jumpingJacks', count: motion === 'jacks' ? done(JACK_MS, [JACK_MS]) : 0 };
  }
  if (motion.startsWith('highKnees')) {
    const n = motion === 'highKneesLow' ? 0 : done(HIGH_KNEES_MS, [HIGH_KNEES_MS / 2, HIGH_KNEES_MS]);
    return { exercise: 'highKnees', count: n };
  }
  if (motion.startsWith('plank')) {
    // A plank counts the whole seconds held in line: all of it, or the second half of each cycle.
    const broken = motion === 'plankSag' || motion === 'plankPike';
    let held = ms;
    if (broken) {
      held = 0;
      for (let c = 0; c < ms; c += PLANK_CYCLE_MS) {
        held += Math.max(0, Math.min(ms - c, PLANK_CYCLE_MS) - PLANK_CYCLE_MS / 2);
      }
    }
    return { exercise: 'plank', count: Math.floor(held / 1000) };
  }
  if (motion.startsWith('shadowbox')) {
    // A punch counts once it is thrown: half way along its path, out and back.
    const ends = Object.values(COMBO).map((p) => p.at + p.dur / 2);
    return { exercise: 'shadowbox', count: done(COMBO_MS, ends) };
  }
  throw new Error(`no labelled truth for the drill ${motion}`);
}

const UPPER = 0.28;
const FORE = 0.27;
const REACH = UPPER + FORE;

/** The demo programme: each exercise once, with pauses the coach should notice. */
export const DEMO: Segment[] = [
  { motion: 'idle', ms: 2000 },
  { motion: 'pushups', ms: 12000, definitionId: DEFAULT_PUSHUP_DEFINITION.id },
  { motion: 'idle', ms: 7000 },
  { motion: 'circlesForward', ms: 8500 },
  { motion: 'circlesBackward', ms: 8500 },
  { motion: 'idle', ms: 7000 },
  { motion: 'shadowbox', ms: 14000 },
  { motion: 'idle', ms: 10000 },
];

/** Named single-exercise programmes, for the demo picker and the tests. */
export const PROGRAMMES: Record<string, Segment[]> = {
  demo: DEMO,
  techniques: [
    { motion: 'boxOrthodox', ms: 9000 }, { motion: 'combos', ms: 6000 },
    { motion: 'bodyShots', ms: 5200 }, { motion: 'overhand', ms: 4800 },
    { motion: 'slips', ms: 4800 }, { motion: 'rolls', ms: 4800 }, { motion: 'ducks', ms: 4000 },
    { motion: 'blocks', ms: 4000 }, { motion: 'parries', ms: 3000 },
    { motion: 'bodyStraights', ms: 4800 }, { motion: 'combosMore', ms: 6000 },
  ],
  footwork: [
    { motion: 'steps', ms: 6000 }, { motion: 'lateral', ms: 6000 },
    { motion: 'pivots', ms: 8000 }, { motion: 'checkHooks', ms: 6000 },
    { motion: 'switches', ms: 6000 }, { motion: 'shuffles', ms: 6000 },
    { motion: 'pendulums', ms: 3000 }, { motion: 'angles', ms: 6000 },
    { motion: 'circling', ms: 6000 }, { motion: 'combosFootwork', ms: 8000 },
  ],
  pushups: [{ motion: 'idle', ms: 1000 },
    { motion: 'pushups', ms: 20000, definitionId: DEFAULT_PUSHUP_DEFINITION.id }],
  circles: [{ motion: 'idle', ms: 1000 }, { motion: 'circlesForward', ms: 20000 }],
  shadowbox: [{ motion: 'idle', ms: 1000 }, { motion: 'shadowbox', ms: 20000 }],
  squats: [{ motion: 'idle', ms: 1000 }, { motion: 'squats', ms: 20000 }],
  lunges: [{ motion: 'idle', ms: 1000 }, { motion: 'lunges', ms: 19200 }],
  jacks: [{ motion: 'idle', ms: 1000 }, { motion: 'jacks', ms: 20000 }],
  highKnees: [{ motion: 'idle', ms: 1000 }, { motion: 'highKnees', ms: 20000 }],
  plank: [{ motion: 'idle', ms: 1000 }, { motion: 'plank', ms: 20000 }],
  /** Lunges, jumping jacks and a plank with pauses: the replay harness's second trace. */
  body: [
    { motion: 'idle', ms: 2000 },
    { motion: 'lunges', ms: 9600 },
    { motion: 'idle', ms: 7000 },
    { motion: 'jacks', ms: 8000 },
    { motion: 'idle', ms: 7000 },
    { motion: 'plank', ms: 10000 },
    { motion: 'idle', ms: 8000 },
  ],
  legFaults: [
    { motion: 'lungesKneeForward', ms: 7200 },
    { motion: 'idle', ms: 7000 },
    { motion: 'jacks', ms: 2000 },
    { motion: 'jacksLowArms', ms: 4000 },
    { motion: 'idle', ms: 7000 },
    { motion: 'plank', ms: 4000 },
    { motion: 'plankSag', ms: 8000 },
    { motion: 'idle', ms: 8000 },
  ],
  faults: [
    { motion: 'pushupsSag', ms: 9000 },
    { motion: 'idle', ms: 7000 },
    { motion: 'shadowboxGuardDown', ms: 9000 },
    { motion: 'idle', ms: 10000 },
  ],
};

/**
 * The programme a demo name plays: a named programme, else one drill looped on its own (so
 * every technique's guide can run the drill that shows it), else the default demo.
 */
export function programmeOf(name: string): Segment[] {
  if (name in PROGRAMMES) return PROGRAMMES[name];
  if (name in DRILLS) return [{ motion: name as Drill, ms: DRILLS[name as Drill].cycle * 4 }];
  return PROGRAMMES.demo;
}

export const programmeLength = (p: Segment[]): number => p.reduce((s, x) => s + x.ms, 0);

/** The pose at time t (ms) of a looping programme. */
export function programmeAt(p: Segment[], t: number,
  definitions: PushupDefinitions = DEFAULT_PUSHUP_DEFINITIONS): PoseFrame | null {
  const local = t % programmeLength(p);
  let end = 0;
  const seg = p.find((x) => (end += x.ms) > local)!;
  if (seg.definitionId && !seg.motion.startsWith('pushups')) {
    throw new Error(`Motion ${seg.motion} cannot use push-up definition id "${seg.definitionId}"`);
  }
  const definition = seg.definitionId
    ? resolvePushupDefinition(seg.definitionId, definitions) : DEFAULT_PUSHUP_DEFINITION;
  return pose(seg.motion, local - (end - seg.ms), t, definition);
}

/** The pose of one motion at its local time `local`, stamped with `t`. */
export function pose(motion: Motion, local: number, t: number = local,
  definition: PushupDefinition = DEFAULT_PUSHUP_DEFINITION): PoseFrame | null {
  if (motion === 'absent') return null;
  if (motion in DRILLS) return frame(drillPose(DRILLS[motion as Drill], local), t);
  const j = motion.startsWith('pushups') ? plank(motion, local, definition)
    : motion.startsWith('squats') ? squat(motion, local)
      : motion.startsWith('lunges') ? lunge(motion, local)
        : motion.startsWith('jacks') ? jack(motion, local)
          : motion.startsWith('highKnees') ? highKnees(motion, local)
            : motion.startsWith('plank') ? plankHold(motion, local)
              : standing(motion, local);
  return frame(j, t);
}

/**
 * Joints of one pose. `lift` moves the whole body in the picture only: knees bending lower the
 * hips with the head, which the hip-centred world landmarks cannot show and the image does.
 */
type Joints = Partial<Record<number, Vec>> & {
  vis?: Partial<Record<number, number>>;
  lift?: number;
  /** The feet stay where they are while `lift` lowers the rest: a drill's legs are not bent in
   *  the world. A squat's are, and its ankles come up to the hips by as much as it drops. */
  planted?: boolean;
  /** Seen through a pinhole camera this far (m) in front of the body's start: the joints are
   *  then in the room, and the picture shrinks what goes away and moves what travels. */
  camera?: number;
};

/** How far the synthetic camera stands from a drill with footwork (m). */
export const CAMERA_DISTANCE = 2.5;

function standing(motion: Motion, t: number): Joints {
  const j: Joints = {
    [LM.nose]: v(0, -0.72, -0.08),
    [LM.lShoulder]: v(0.18, -0.5, 0),
    [LM.rShoulder]: v(-0.18, -0.5, 0),
    [LM.lHip]: v(0.1, 0, 0),
    [LM.rHip]: v(-0.1, 0, 0),
    [LM.lKnee]: v(0.1, 0.45, 0),
    [LM.rKnee]: v(-0.1, 0.45, 0),
    [LM.lAnkle]: v(0.1, 0.88, 0),
    [LM.rAnkle]: v(-0.1, 0.88, 0),
  };
  for (const side of [1, -1] as const) {
    const s = j[side > 0 ? LM.lShoulder : LM.rShoulder]!;
    const [wrist, hint] = hand(motion, t, side, s);
    const e = elbow(s, wrist, hint);
    j[side > 0 ? LM.lElbow : LM.rElbow] = e.elbow;
    j[side > 0 ? LM.lWrist : LM.rWrist] = e.wrist;
  }
  return j;
}

/** Where a hand is (and which way its elbow bends) for a standing motion. side: +1 left. */
function hand(motion: Motion, t: number, side: 1 | -1, s: Vec): [Vec, Vec] {
  const out = v(side * 0.4, 0.3, 0.3);
  if (motion === 'circlesSide') {
    // Windmills in the frontal plane: each wrist rises on the outside, over the top, down the
    // middle. The camera sees them face on, with no depth at all.
    const th = 2 * Math.PI * (t / CIRCLE_MS);
    return [add(s, v(side * Math.sin(th) * REACH, Math.cos(th) * REACH, 0)), v(0, 0, -1)];
  }
  if (motion.startsWith('circles')) {
    const dir = motion === 'circlesBackward' ? -1 : 1;
    // Alternating arms: the right arm half a circle behind the left.
    const lag = motion === 'circlesAlternate' && side < 0 ? Math.PI : 0;
    const th = dir * 2 * Math.PI * (t / CIRCLE_MS) + lag;
    const r = motion === 'circlesBent' ? 0.36 : REACH;
    // A phone camera sees depth poorly: the pose model's z of a forward circle comes back
    // squeezed to a fraction of the truth.
    const depth = motion === 'circlesFlat' ? 0.3 : 1;
    return [add(s, v(0, Math.cos(th) * r, -Math.sin(th) * r * depth)), v(side, 0, 0.3)];
  }
  if (motion === 'idle') return [add(s, v(side * 0.03, REACH, 0)), v(0, 0, -1)];
  const guard = motion === 'shadowboxGuardDown'
    ? add(s, v(-side * 0.03, 0.25, -0.15))
    : v(side * 0.08, -0.62, -0.18);
  const cycle = t % COMBO_MS;
  const punch = (start: number, dur: number) => (cycle >= start && cycle < start + dur
    ? (cycle - start) / dur
    : null);
  if (side === 1) {
    const jab = punch(COMBO.jab.at, COMBO.jab.dur);
    if (jab !== null) return [mix(guard, straight(s, side), Math.sin(Math.PI * jab)), out];
    const hook = punch(COMBO.hook.at, COMBO.hook.dur);
    if (hook !== null) return [hookPath(s, side, guard, hook), v(side * 0.2, 0.5, 0.2)];
  } else {
    const cross = punch(COMBO.cross.at, COMBO.cross.dur);
    if (cross !== null) return [mix(guard, straight(s, side), Math.sin(Math.PI * cross)), out];
    const upper = punch(COMBO.upper.at, COMBO.upper.dur);
    if (upper !== null) return [uppercutPath(s, side, guard, upper), v(side * 0.2, 0.4, 0.4)];
  }
  return [guard, out];
}

const straight = (s: Vec, side: number): Vec =>
  add(s, scale(unit(v(-side * 0.08, 0.02, -1)), REACH * 0.997));

function hookPath(s: Vec, side: number, guard: Vec, p: number): Vec {
  const wide = add(s, v(side * 0.3, 0, -0.2));
  const inside = v(0, s.y, -0.35);
  if (p < 0.22) return mix(guard, wide, p / 0.22);
  if (p < 0.67) return mix(wide, inside, (p - 0.22) / 0.45);
  return mix(inside, guard, (p - 0.67) / 0.33);
}

function uppercutPath(s: Vec, side: number, guard: Vec, p: number): Vec {
  const low = add(s, v(-side * 0.05, 0.3, -0.2));
  const high = add(s, v(-side * 0.08, -0.2, -0.3));
  if (p < 0.25) return mix(guard, low, p / 0.25);
  if (p < 0.7) return mix(low, high, (p - 0.25) / 0.45);
  return mix(high, guard, (p - 0.7) / 0.3);
}

/** Thigh and shin, metres: hip to ankle 0.88 standing, as in `standing`. */
const THIGH = 0.45;
const SHIN = 0.43;

/**
 * A squat facing the camera: the knee bends from straight to about 85 degrees (95 for a shallow
 * one) and back every SQUAT_MS, the knees travel towards the camera, the torso leans a little
 * forward and the hands stay clasped in front of the chest, below the chin, so no analyser reads
 * them as a guard or a punch. The hips drop in the picture by what the legs shorten.
 */
function squat(motion: Motion, t: number): Joints {
  const bottom = motion === 'squatsShallow' ? 118 : 85;
  const k = 0.5 - 0.5 * Math.cos((2 * Math.PI * t) / SQUAT_MS);
  const knee = ((180 - (180 - bottom) * k) * Math.PI) / 180;
  // Hip to ankle, by the law of cosines; the ankle stays under the hip.
  const d = Math.sqrt(THIGH ** 2 + SHIN ** 2 - 2 * THIGH * SHIN * Math.cos(knee));
  const alpha = Math.acos(Math.min(1, (THIGH ** 2 + d ** 2 - SHIN ** 2) / (2 * THIGH * d)));
  const lean = 0.18 * k;
  const j: Joints = {
    [LM.nose]: v(0, -0.72, -0.08 - lean),
    [LM.lShoulder]: v(0.18, -0.5, -lean),
    [LM.rShoulder]: v(-0.18, -0.5, -lean),
    [LM.lHip]: v(0.1, 0, 0),
    [LM.rHip]: v(-0.1, 0, 0),
    lift: THIGH + SHIN - d,
  };
  for (const side of [1, -1] as const) {
    const x = side * 0.12;
    j[side > 0 ? LM.lKnee : LM.rKnee] = v(x, THIGH * Math.cos(alpha), -THIGH * Math.sin(alpha));
    j[side > 0 ? LM.lAnkle : LM.rAnkle] = v(x, d, 0);
    const s = j[side > 0 ? LM.lShoulder : LM.rShoulder]!;
    j[side > 0 ? LM.lElbow : LM.rElbow] = add(s, v(side * 0.1, 0.25, -0.1));
    j[side > 0 ? LM.lWrist : LM.rWrist] = add(s, v(-side * 0.13, 0.22, -0.28));
  }
  return j;
}

function plank(motion: Motion, t: number,
  definition: PushupDefinition = DEFAULT_PUSHUP_DEFINITION): Joints {
  const floor = 0.3;
  const up = 0.545;
  const down = motion === 'pushupsShallow' ? 0.45 : definition.bottomHeightM;
  const h = down + (up - down) * (0.5 + 0.5 * Math.cos((2 * Math.PI * t) / definition.cycleMs));
  const sag = motion === 'pushupsSag' ? 0.16 : 0;
  const j: Joints = { vis: {} };
  for (const side of [1, -1] as const) {
    const z = side > 0 ? -0.18 : 0.18;
    const sh = v(-0.55, floor - h, z);
    const an = v(0.85, floor - 0.08, z * 0.5);
    const hip = add(mix(sh, an, 0.4), v(0, sag, 0));
    const e = elbow(sh, v(-0.55, floor, z * 1.1), v(1, 0, side > 0 ? -0.3 : 0.3));
    const ids = side > 0
      ? [LM.lShoulder, LM.lElbow, LM.lWrist, LM.lHip, LM.lKnee, LM.lAnkle]
      : [LM.rShoulder, LM.rElbow, LM.rWrist, LM.rHip, LM.rKnee, LM.rAnkle];
    const pts = [sh, e.elbow, e.wrist, hip, mix(hip, an, 0.5), an];
    ids.forEach((id, k) => {
      j[id] = pts[k];
      j.vis![id] = side > 0 ? 0.95 : 0.55;
    });
  }
  j[LM.nose] = v(-0.75, floor - h - 0.05, 0);
  return j;
}

/** Two-bone inverse kinematics: the elbow between a shoulder and a wrist target. */
function elbow(s: Vec, target: Vec, hint: Vec): { elbow: Vec; wrist: Vec } {
  let d = sub(target, s);
  let len = norm(d);
  if (len > REACH * 0.999) {
    d = scale(d, (REACH * 0.999) / len);
    len = REACH * 0.999;
  }
  const u = unit(d);
  const along = (UPPER * UPPER - FORE * FORE + len * len) / (2 * len);
  const height = Math.sqrt(Math.max(0, UPPER * UPPER - along * along));
  const p = unit(sub(hint, scale(u, dot(hint, u))));
  return { elbow: add(s, add(scale(u, along), scale(p, height))), wrist: add(s, d) };
}

function frame(j: Joints, t: number): PoseFrame {
  const hipMid = scale(add(j[LM.lHip]!, j[LM.rHip]!), 0.5);
  const world: Landmark[] = [];
  const image: Landmark[] = [];
  for (let i = 0; i < LANDMARK_COUNT; i++) {
    const p = j[i] ?? j[LM.nose]!;
    const known = j[i] !== undefined;
    const visibility = known ? (j.vis?.[i] ?? 0.95) : 0.1;
    const n = (k: number) => noise(t, i * 3 + k) * 0.004;
    const w = { x: p.x - hipMid.x + n(0), y: p.y - hipMid.y + n(1), z: p.z - hipMid.z + n(2) };
    world.push({ ...w, visibility });
    if (j.camera) {
      const k = (0.45 * j.camera) / (j.camera + p.z);
      image.push({ x: 0.5 + (p.x + n(0)) * k, y: 0.52 + (p.y + n(1) + (j.lift ?? 0)) * k,
        z: w.z, visibility });
      continue;
    }
    const lift = j.planted && i >= LM.lAnkle ? 0 : (j.lift ?? 0);
    const y = 0.52 + (w.y + lift) * 0.45;
    image.push({ x: 0.5 + w.x * 0.45, y, z: w.z, visibility });
  }
  return { t, world, image };
}

const v = (x: number, y: number, z: number): Vec => ({ x, y, z });
const mix = (a: Vec, b: Vec, k: number): Vec => add(a, scale(sub(b, a), k));

/** Deterministic noise in [-0.5, 0.5): the same t gives the same pose. */
function noise(t: number, k: number): number {
  const s = Math.sin(t * 12.9898 + k * 78.233) * 43758.5453;
  return s - Math.floor(s) - 0.5;
}

// ---- drills -------------------------------------------------------------------------------

/** One move of a drill: a punch of the lead or rear hand, a head movement, a block or parry. */
export type Move =
  | 'jab' | 'cross' | 'leadHook' | 'rearHook' | 'leadUppercut' | 'rearUppercut'
  | 'leadBodyHook' | 'rearBodyUppercut' | 'overhand'
  | 'slip' | 'slipRear' | 'weave' | 'weaveBack' | 'duck' | 'block' | 'parry'
  | 'bodyJab' | 'bodyCross'
  | FootMove;

/** Moves of the feet. A pivot turns the body off its line, or back onto it when turned; the
 *  `*Back` moves return where their pair went, and checkPivot is a lead pivot after a hook. */
export type FootMove =
  | 'stepForward' | 'stepBack' | 'stepLeft' | 'stepRight' | 'shuffle' | 'shuffleBack'
  | 'pendulum' | 'switchStance' | 'angleStep' | 'angleStepBack' | 'circling' | 'circlingBack'
  | 'leadPivot' | 'rearPivot' | 'checkPivot';

export interface DrillSpec {
  stance: 'orthodox' | 'southpaw';
  /** Length of one repetition of the drill (ms). */
  cycle: number;
  moves: Array<{ at: number; move: Move; dur: number }>;
  /** Poor form on purpose: square shoulders, slow hands, the other hand dropped, arm bent. */
  sloppy?: boolean;
  /** Share of the true depth the pose model returns: facing a laptop, punches go at the lens. */
  depth?: number;
  /** The feet move: the athlete stands in a room in front of a pinhole camera. */
  feet?: boolean;
}

/** Truth of each drill, in its own words: the tests count against it. */
export const DRILLS: Record<Drill, DrillSpec> = {
  boxOrthodox: {
    stance: 'orthodox',
    cycle: 3000,
    moves: [
      { at: 0, move: 'jab', dur: 300 },
      { at: 500, move: 'cross', dur: 300 },
      { at: 1100, move: 'leadHook', dur: 450 },
      { at: 1700, move: 'rearUppercut', dur: 400 },
    ],
  },
  boxSouthpaw: {
    stance: 'southpaw',
    cycle: 3000,
    moves: [
      { at: 0, move: 'jab', dur: 300 },
      { at: 500, move: 'cross', dur: 300 },
      { at: 1100, move: 'leadHook', dur: 450 },
      { at: 1700, move: 'rearUppercut', dur: 400 },
    ],
  },
  boxFrontal: {
    stance: 'orthodox',
    cycle: 3000,
    depth: 0.3,
    moves: [
      { at: 0, move: 'jab', dur: 300 },
      { at: 500, move: 'cross', dur: 300 },
      { at: 1100, move: 'leadHook', dur: 450 },
      { at: 1700, move: 'rearUppercut', dur: 400 },
    ],
  },
  bodyShots: {
    stance: 'orthodox',
    cycle: 2600,
    moves: [
      { at: 0, move: 'leadBodyHook', dur: 450 },
      { at: 1200, move: 'rearBodyUppercut', dur: 450 },
    ],
  },
  overhand: {
    stance: 'orthodox',
    cycle: 2400,
    moves: [
      { at: 0, move: 'jab', dur: 300 },
      { at: 900, move: 'overhand', dur: 550 },
    ],
  },
  slips: {
    stance: 'orthodox',
    cycle: 2400,
    moves: [
      { at: 0, move: 'slip', dur: 500 },
      { at: 1200, move: 'slipRear', dur: 500 },
    ],
  },
  rolls: {
    stance: 'orthodox',
    cycle: 2400,
    moves: [
      { at: 0, move: 'weave', dur: 900 },
      { at: 1200, move: 'weaveBack', dur: 900 },
    ],
  },
  ducks: { stance: 'orthodox', cycle: 2000, moves: [{ at: 0, move: 'duck', dur: 700 }] },
  blocks: { stance: 'orthodox', cycle: 2000, moves: [{ at: 0, move: 'block', dur: 800 }] },
  parries: { stance: 'orthodox', cycle: 1500, moves: [{ at: 0, move: 'parry', dur: 300 }] },
  combos: {
    stance: 'orthodox',
    cycle: 6000,
    moves: [
      { at: 0, move: 'jab', dur: 300 },
      { at: 350, move: 'cross', dur: 300 },
      { at: 1800, move: 'jab', dur: 300 },
      { at: 2150, move: 'cross', dur: 300 },
      { at: 2550, move: 'leadHook', dur: 450 },
      { at: 4000, move: 'jab', dur: 300 },
      { at: 4400, move: 'jab', dur: 300 },
      { at: 4800, move: 'cross', dur: 300 },
    ],
  },
  sloppy: {
    stance: 'orthodox',
    cycle: 2400,
    sloppy: true,
    moves: [
      { at: 0, move: 'jab', dur: 700 },
      { at: 1200, move: 'cross', dur: 700 },
    ],
  },
  bodyStraights: {
    stance: 'orthodox',
    cycle: 2400,
    moves: [
      { at: 0, move: 'bodyJab', dur: 350 },
      { at: 1200, move: 'bodyCross', dur: 350 },
    ],
  },
  doubles: {
    // The same hand twice in a row: a jab into a lead hook, and two rear uppercuts.
    stance: 'orthodox',
    cycle: 4000,
    moves: [
      { at: 0, move: 'jab', dur: 300 },
      { at: 320, move: 'leadHook', dur: 450 },
      { at: 2000, move: 'rearUppercut', dur: 400 },
      { at: 2450, move: 'rearUppercut', dur: 400 },
    ],
  },
  combosMore: {
    stance: 'orthodox',
    cycle: 6000,
    moves: [
      { at: 0, move: 'jab', dur: 300 },
      { at: 350, move: 'cross', dur: 300 },
      { at: 750, move: 'leadHook', dur: 450 },
      { at: 1300, move: 'cross', dur: 300 },
      { at: 3000, move: 'jab', dur: 300 },
      { at: 3400, move: 'rearUppercut', dur: 400 },
      { at: 3900, move: 'leadHook', dur: 450 },
      { at: 4500, move: 'cross', dur: 300 },
    ],
  },
  combosFootwork: {
    stance: 'orthodox',
    cycle: 8000,
    feet: true,
    moves: [
      { at: 0, move: 'jab', dur: 300 },
      { at: 350, move: 'cross', dur: 300 },
      { at: 750, move: 'leadPivot', dur: 500 },
      { at: 2400, move: 'leadPivot', dur: 500 },
      { at: 3600, move: 'jab', dur: 300 },
      { at: 4000, move: 'stepBack', dur: 500 },
      { at: 5600, move: 'stepForward', dur: 500 },
    ],
  },
  checkHooks: {
    stance: 'orthodox',
    cycle: 3000,
    feet: true,
    moves: [
      { at: 0, move: 'leadHook', dur: 450 },
      { at: 500, move: 'checkPivot', dur: 500 },
      { at: 1800, move: 'leadPivot', dur: 500 },
    ],
  },
  pivots: {
    stance: 'orthodox',
    cycle: 4000,
    feet: true,
    moves: [
      { at: 0, move: 'leadPivot', dur: 500 },
      { at: 1000, move: 'leadPivot', dur: 500 },
      { at: 2000, move: 'rearPivot', dur: 500 },
      { at: 3000, move: 'rearPivot', dur: 500 },
    ],
  },
  pivotsSouthpaw: {
    stance: 'southpaw',
    cycle: 4000,
    feet: true,
    moves: [
      { at: 0, move: 'leadPivot', dur: 500 },
      { at: 1000, move: 'leadPivot', dur: 500 },
      { at: 2000, move: 'rearPivot', dur: 500 },
      { at: 3000, move: 'rearPivot', dur: 500 },
    ],
  },
  stepCombos: {
    // A step in between the punches of a 1-2, and a step back out once it is over.
    stance: 'orthodox',
    cycle: 4000,
    feet: true,
    moves: [
      { at: 0, move: 'jab', dur: 300 },
      { at: 100, move: 'stepForward', dur: 300 },
      { at: 750, move: 'cross', dur: 300 },
      { at: 2400, move: 'stepBack', dur: 300 },
    ],
  },
  pendulumCross: {
    // A pendulum step and a rear straight right after it: the shoulders turn, the stance stays.
    stance: 'orthodox',
    cycle: 3000,
    feet: true,
    moves: [
      { at: 0, move: 'pendulum', dur: 500 },
      { at: 650, move: 'cross', dur: 300 },
    ],
  },
  steps: {
    stance: 'orthodox',
    cycle: 3000,
    feet: true,
    moves: [
      { at: 0, move: 'stepForward', dur: 500 },
      { at: 1500, move: 'stepBack', dur: 500 },
    ],
  },
  lateral: {
    stance: 'orthodox',
    cycle: 3000,
    feet: true,
    moves: [
      { at: 0, move: 'stepLeft', dur: 500 },
      { at: 1500, move: 'stepRight', dur: 500 },
    ],
  },
  shuffles: {
    stance: 'orthodox',
    cycle: 3000,
    feet: true,
    moves: [
      { at: 0, move: 'shuffle', dur: 350 },
      { at: 1500, move: 'shuffleBack', dur: 350 },
    ],
  },
  pendulums: {
    stance: 'orthodox',
    cycle: 1500,
    feet: true,
    moves: [{ at: 0, move: 'pendulum', dur: 500 }],
  },
  switches: {
    stance: 'orthodox',
    cycle: 3000,
    feet: true,
    moves: [
      { at: 0, move: 'switchStance', dur: 500 },
      { at: 1500, move: 'switchStance', dur: 500 },
    ],
  },
  angles: {
    stance: 'orthodox',
    cycle: 3000,
    feet: true,
    moves: [
      { at: 0, move: 'angleStep', dur: 500 },
      { at: 1500, move: 'angleStepBack', dur: 500 },
    ],
  },
  circling: {
    stance: 'orthodox',
    cycle: 3000,
    feet: true,
    moves: [
      { at: 0, move: 'circling', dur: 500 },
      { at: 1500, move: 'circlingBack', dur: 500 },
    ],
  },
};

/** How far (degrees) the shoulders turn into each punch, and the stance's own turn. */
const TURN: Partial<Record<Move, number>> = {
  jab: 15, cross: 35, leadHook: 30, rearHook: 30, leadUppercut: 25, rearUppercut: 25,
  leadBodyHook: 25, rearBodyUppercut: 25, overhand: 40, bodyJab: 15, bodyCross: 35,
};
const STANCE_TURN = 20;
/** Lateral head travel of a slip and of a weave, and the dip of a weave (m). */
const SLIP_X = 0.16;
const WEAVE_X = 0.12;
const WEAVE_DIP = 0.22;

/** The truth: every move of a drill that starts in [from, to) ms of drill time. */
export function drillMoves(d: Drill, from: number, to: number): Array<{ at: number; move: Move }> {
  const spec = DRILLS[d];
  const out: Array<{ at: number; move: Move }> = [];
  for (let c = Math.floor(from / spec.cycle) * spec.cycle; c < to; c += spec.cycle) {
    for (const m of spec.moves) {
      const at = c + m.at;
      if (at >= from && at < to) out.push({ at, move: m.move });
    }
  }
  return out;
}

const RAD = Math.PI / 180;
const bump = (p: number) => Math.sin(Math.PI * p);

function drillPose(spec: DrillSpec, t: number): Joints {
  const cyc = t % spec.cycle;
  const active = spec.moves.flatMap((m) => (cyc >= m.at && cyc < m.at + m.dur
    ? [{ move: m.move, p: (cyc - m.at) / m.dur }]
    : []));
  const st = stand(spec, cyc);
  // +1: the left side leads (orthodox); the lead shoulder sits nearer the camera. Mid-way
  // through a switch of stance `st.lw` is between 1 (left leads) and 0 (right leads).
  const lead = st.lw >= 0.5 ? 1 : -1;
  const sideOf = (m: Move) => (/^(jab|lead|bodyJab)/.test(m) || m === 'parry' ? lead : -lead);
  let yaw = spec.sloppy ? 0 : (2 * st.lw - 1) * STANCE_TURN;
  const head = v(0, 0, 0);
  let lift = 0;
  for (const { move, p } of active) {
    if (!spec.sloppy && TURN[move]) yaw += sideOf(move) * TURN[move]! * bump(p);
    // A straight punch to the body bends the knees until the shoulder is level with the target.
    if (move === 'bodyJab' || move === 'bodyCross') lift += BODY_DIP * bump(p);
    if (move === 'slip' || move === 'slipRear') {
      head.x += (move === 'slip' ? lead : -lead) * SLIP_X * bump(p);
    }
    if (move === 'duck') {
      // Straight down under a punch and up again: the knees do most of it.
      head.y += WEAVE_DIP * 0.3 * bump(p);
      lift += WEAVE_DIP * 0.7 * bump(p);
    }
    if (move === 'weave' || move === 'weaveBack') {
      // A U under a hook: down, across, up on the other side.
      const dir = move === 'weave' ? -lead : lead;
      head.x += dir * WEAVE_X * -Math.cos(Math.PI * p);
      head.y += WEAVE_DIP * 0.3 * bump(p);
      lift += WEAVE_DIP * 0.7 * bump(p);
    }
  }
  // Between the two weaves the head rests where the last one left it.
  if (active.every((a) => !a.move.startsWith('weave')) && spec.moves[0].move === 'weave') {
    const after = spec.moves.filter((m) => m.move.startsWith('weave') && cyc >= m.at + m.dur);
    const last = after[after.length - 1];
    const dir = !last ? lead : last.move === 'weave' ? -lead : lead;
    head.x += dir * WEAVE_X;
  }
  const y = yaw * RAD;
  const j: Joints = {
    [LM.nose]: add(v(0, -0.72, -0.08), head),
    [LM.lShoulder]: add(v(0.18 * Math.cos(y), -0.5, -0.18 * Math.sin(y)), head),
    [LM.rShoulder]: add(v(-0.18 * Math.cos(y), -0.5, 0.18 * Math.sin(y)), head),
    [LM.lHip]: v(0.1, 0, 0),
    [LM.rHip]: v(-0.1, 0, 0),
    [LM.lKnee]: v(0.1, 0.45, 0),
    [LM.rKnee]: v(-0.1, 0.45, 0),
    lift,
    planted: true,
  };
  for (const side of [1, -1] as const) {
    const s = j[side > 0 ? LM.lShoulder : LM.rShoulder]!;
    const w = side > 0 ? st.lw : 1 - st.lw;
    const front = v(side * 0.1, -0.6, -0.3);
    const back = v(side * 0.07, -0.62, -0.14);
    const guard = add(w === 1 ? front : w === 0 ? back : mix(back, front, w), head);
    let wrist = guard;
    let hint = v(side * 0.4, 0.3, 0.3);
    for (const { move, p } of active) {
      if (sideOf(move) !== side && move !== 'block') continue;
      [wrist, hint] = movePath(move, p, side, s, guard, Boolean(spec.sloppy)) ?? [wrist, hint];
    }
    // Sloppy: the hand that is not punching drops to the chest.
    if (spec.sloppy && wrist === guard && active.length) wrist = add(s, v(-side * 0.05, 0.3, -0.1));
    const e = elbow(s, wrist, hint);
    j[side > 0 ? LM.lElbow : LM.rElbow] = e.elbow;
    j[side > 0 ? LM.lWrist : LM.rWrist] = e.wrist;
  }
  if (spec.feet) {
    // Into the room: the body turned by its pivots and carried by its steps, knees over feet.
    for (const k of [LM.nose, LM.lShoulder, LM.rShoulder, LM.lElbow, LM.rElbow, LM.lWrist,
      LM.rWrist, LM.lHip, LM.rHip]) {
      const p = j[k]!;
      const o = spin(p.x, p.z, st.psi);
      j[k] = v(st.x + o.x, p.y, st.z + o.z);
    }
    for (const [hip, knee, side] of [[LM.lHip, LM.lKnee, 'left'], [LM.rHip, LM.rKnee, 'right']] as
      const) {
      const h = j[hip]!;
      const f = st.feet[side];
      j[knee] = v((h.x + f.x) / 2, 0.45, (h.z + f.z) / 2 - 0.04);
    }
    j.camera = CAMERA_DISTANCE;
  }
  for (const [side, ids] of [['left', [LM.lAnkle, LM.lHeel, LM.lFootIndex]],
    ['right', [LM.rAnkle, LM.rHeel, LM.rFootIndex]]] as const) {
    const f = st.feet[side];
    const heel = spin(0, 0.06, f.h);
    const toe = spin(0, -0.14, f.h);
    j[ids[0]] = v(f.x, 0.88, f.z);
    j[ids[1]] = v(f.x + heel.x, 0.94, f.z + heel.z);
    j[ids[2]] = v(f.x + toe.x, 0.97, f.z + toe.z);
  }
  if (spec.depth !== undefined) {
    for (const p of Object.values(j)) if (typeof p === 'object' && 'z' in p) p.z *= spec.depth;
  }
  return j;
}

// ---- feet ---------------------------------------------------------------------------------

type Side = 'left' | 'right';
const SIDES: readonly Side[] = ['left', 'right'];
const other = (s: Side): Side => (s === 'left' ? 'right' : 'left');

/** A foot on the floor of the room (m), and the way its toes point (degrees). */
interface Foot {
  x: number;
  z: number;
  h: number;
}

/** Where the athlete stands: the hips' centre in the room, the body's turn (degrees, as
 *  shoulderYaw counts it), how much the left side leads (1 orthodox, 0 southpaw), the feet. */
interface Stand {
  x: number;
  z: number;
  psi: number;
  lw: number;
  feet: Record<Side, Foot>;
}

/** A straight punch to the body sinks the body this far (m) in the picture. */
const BODY_DIP = 0.05;
/** How far (m) each step moves the body: x to the athlete's left, z away from the camera, and
 *  how far (degrees) it turns it; `together`: both feet at once (a shuffle). */
const FOOT_STEP: Partial<Record<FootMove, { dx: number; dz: number; turn?: number;
  together?: boolean }>> = {
  stepForward: { dx: 0, dz: -0.3 },
  stepBack: { dx: 0, dz: 0.3 },
  stepLeft: { dx: 0.3, dz: 0 },
  stepRight: { dx: -0.3, dz: 0 },
  shuffle: { dx: 0, dz: -0.2, together: true },
  shuffleBack: { dx: 0, dz: 0.2, together: true },
  angleStep: { dx: 0.25, dz: -0.25 },
  angleStepBack: { dx: -0.25, dz: 0.25 },
  circling: { dx: 0.25, dz: 0, turn: 20 },
  circlingBack: { dx: -0.25, dz: 0, turn: -20 },
};
const FOOT_MOVES: readonly Move[] = [
  'stepForward', 'stepBack', 'stepLeft', 'stepRight', 'shuffle', 'shuffleBack', 'pendulum',
  'switchStance', 'angleStep', 'angleStepBack', 'circling', 'circlingBack', 'leadPivot',
  'rearPivot', 'checkPivot',
];
/** A pivot's turn (degrees), a pendulum's reach (m) and the feet's travel in a switch (m). */
const PIVOT_DEG = 45;
/** A pivot turns on the ball of the planted foot, this far (m) ahead of its ankle: the heel and
 *  the ankle of the planted foot swing round too, as they do in a real pivot. */
const PIVOT_BALL = 0.1;
const PENDULUM_REACH = 0.25;
const SWITCH_DEPTH = 0.24;

const smooth = (p: number): number => {
  const q = Math.min(1, Math.max(0, p));
  return q * q * (3 - 2 * q);
};

/** (x, z) turned about the vertical by `a` degrees, the way shoulderYaw grows. */
function spin(x: number, z: number, a: number): { x: number; z: number } {
  const r = a * RAD;
  return { x: x * Math.cos(r) + z * Math.sin(r), z: -x * Math.sin(r) + z * Math.cos(r) };
}

/** The stance of a drill at `cyc` ms of its cycle: every foot move so far, applied in order. */
function stand(spec: DrillSpec, cyc: number): Stand {
  const lead = spec.stance === 'orthodox' ? 1 : -1;
  let st: Stand = {
    x: 0, z: 0, psi: 0, lw: lead > 0 ? 1 : 0,
    feet: { left: { x: 0.1, z: -lead * 0.12, h: 0 }, right: { x: -0.1, z: lead * 0.12, h: 0 } },
  };
  if (!spec.feet) return st;
  for (const m of spec.moves) {
    if (cyc < m.at) break;
    if (FOOT_MOVES.includes(m.move)) {
      st = footStep(st, m.move as FootMove, Math.min(1, (cyc - m.at) / m.dur));
    }
  }
  return st;
}

/** The stance `p` (0..1) of the way through one foot move from `st`. */
function footStep(st: Stand, move: FootMove, p: number): Stand {
  const lead: Side = st.lw >= 0.5 ? 'left' : 'right';
  const step = FOOT_STEP[move];
  if (step) {
    // The foot nearer the way it goes moves first, the other follows: forward the lead foot,
    // back the rear foot; a shuffle moves both at once.
    const first: Side = step.dx > 0 ? 'left' : step.dx < 0 ? 'right'
      : step.dz < 0 ? lead : other(lead);
    const turn = step.turn ?? 0;
    const s = smooth(p);
    const feet = Object.fromEntries(SIDES.map((side) => {
      const f = st.feet[side];
      const o = spin(f.x - st.x, f.z - st.z, turn);
      const k = step.together ? s : smooth(side === first ? p / 0.5 : (p - 0.5) / 0.5);
      return [side, { x: f.x + k * (st.x + step.dx + o.x - f.x),
        z: f.z + k * (st.z + step.dz + o.z - f.z), h: f.h + k * turn }];
    })) as Record<Side, Foot>;
    return { ...st, x: st.x + step.dx * s, z: st.z + step.dz * s, psi: st.psi + turn * s, feet };
  }
  if (move === 'pendulum') {
    const k = bump(p) * PENDULUM_REACH;
    const feet = Object.fromEntries(SIDES.map((side) =>
      [side, { ...st.feet[side], z: st.feet[side].z - k }])) as Record<Side, Foot>;
    return { ...st, z: st.z - k, feet };
  }
  if (move === 'switchStance') {
    // The lead foot draws back as the rear foot comes through, and the hands change over.
    const back = st.feet[lead];
    const through = st.feet[other(lead)];
    const feet = {
      [lead]: { ...back, z: back.z + SWITCH_DEPTH * smooth(p / 0.6) },
      [other(lead)]: { ...through, z: through.z - SWITCH_DEPTH * smooth((p - 0.4) / 0.6) },
    } as Record<Side, Foot>;
    const lw = lead === 'left' ? 0 : 1;
    return { ...st, lw: st.lw + (lw - st.lw) * smooth(p), feet };
  }
  // A pivot: the body and both feet turn about the ball of the planted foot, off the line or
  // back; the swinging foot sweeps round, the planted one only turns on its ball.
  const planted: Side = move === 'rearPivot' ? other(lead) : lead;
  const swing = other(planted);
  const target = Math.abs(st.psi) < 1 ? (lead === 'left' ? 1 : -1) * PIVOT_DEG : -st.psi;
  const a = target * smooth(p);
  const pf = st.feet[planted];
  const ball = spin(0, -PIVOT_BALL, pf.h);
  const c = { x: pf.x + ball.x, z: pf.z + ball.z };
  const about = (x: number, z: number) => {
    const o = spin(x - c.x, z - c.z, a);
    return { x: c.x + o.x, z: c.z + o.z };
  };
  const body = about(st.x, st.z);
  const f = st.feet[swing];
  const feet = { [planted]: { ...about(pf.x, pf.z), h: pf.h + a },
    [swing]: { ...about(f.x, f.z), h: f.h + a } } as Record<Side, Foot>;
  return { ...st, ...body, psi: st.psi + a, feet };
}

/**
 * How far the athlete of a drill has travelled in the room at `local` ms (m: x to the athlete's
 * left, z away from the camera). The world landmarks are centred on the hips, so they never
 * show it: a 3D view adds it to place the body.
 */
export function travelAt(motion: Motion, local: number): { x: number; z: number } {
  if (!(motion in DRILLS)) return { x: 0, z: 0 };
  const spec = DRILLS[motion as Drill];
  const st = stand(spec, local % spec.cycle);
  return { x: st.x, z: st.z };
}

/** Where one hand is during a move (p: 0..1 of it), and which way its elbow bends. */
function movePath(
  move: Move, p: number, side: number, s: Vec, guard: Vec, sloppy: boolean,
): [Vec, Vec] | null {
  const out = v(side * 0.4, 0.3, 0.3);
  switch (move) {
    case 'jab':
    case 'cross': {
      if (sloppy) {
        // Slow, short of full reach with the elbow down, and slow to come back.
        const k = p < 0.35 ? Math.sin((Math.PI / 2) * (p / 0.35)) : 1 - (p - 0.35) / 0.65;
        return [mix(guard, add(s, v(-side * 0.05, 0.05, -0.47)), k), v(0, 1, 0)];
      }
      return [mix(guard, straight(s, side), bump(p)), out];
    }
    case 'bodyJab':
    case 'bodyCross':
      // Full reach, angled down at the trunk.
      return [mix(guard, add(s, scale(unit(v(-side * 0.08, 0.38, -1)), REACH * 0.997)), bump(p)),
        out];
    case 'leadHook':
    case 'rearHook':
      return [hookPath(s, side, guard, p), v(side * 0.2, 0.5, 0.2)];
    case 'leadUppercut':
    case 'rearUppercut':
      return [uppercutPath(s, side, guard, p), v(side * 0.2, 0.4, 0.4)];
    case 'leadBodyHook': {
      const wide = add(s, v(side * 0.28, 0.25, -0.15));
      const inside = v(0, s.y + 0.25, -0.35);
      return [path3(guard, wide, inside, p), v(side * 0.2, 0.6, 0.2)];
    }
    case 'rearBodyUppercut': {
      const low = add(s, v(-side * 0.02, 0.42, -0.05));
      const high = add(s, v(-side * 0.1, 0.2, -0.32));
      return [path3(guard, low, high, p), v(side * 0.3, 0.5, 0.3)];
    }
    case 'overhand': {
      // Up and back over the shoulder, then over the top and down onto the target.
      const wind = add(s, v(side * 0.04, -0.3, 0.02));
      const land = add(s, scale(unit(v(-side * 0.2, 0.12, -1)), REACH * 0.997));
      return [path3(guard, wind, land, p, 0.35, 0.72), v(side * 0.5, -0.2, 0.3)];
    }
    case 'block':
      // Both forearms up in front of the forehead, held, then back.
      return [mix(guard, v(side * 0.09, -0.82, -0.16), Math.min(1, bump(p) * 2)),
        v(side * 0.3, 1, -0.2)];
    case 'parry': {
      // The palm taps across the face and comes straight back.
      const across = add(guard, v(-side * 0.2, 0.02, -0.08));
      return [mix(guard, across, bump(p)), v(side * 0.3, 1, 0)];
    }
    default:
      return null;
  }
}

/** guard -> a -> b -> guard, with the turns at pa and pb. */
function path3(guard: Vec, a: Vec, b: Vec, p: number, pa = 0.25, pb = 0.7): Vec {
  if (p < pa) return mix(guard, a, p / pa);
  if (p < pb) return mix(a, b, (p - pa) / (pb - pa));
  return mix(b, guard, (p - pb) / (1 - pb));
}

// ---- legs and holds -----------------------------------------------------------------------

/** Hip height over the ankles, standing (m). */
const LEGS = 0.88;

/** Two-bone inverse kinematics: the middle joint between a root and an end target. */
function twoBone(root: Vec, target: Vec, hint: Vec, a: number, b: number): {
  joint: Vec; end: Vec;
} {
  let d = sub(target, root);
  let len = norm(d);
  if (len > (a + b) * 0.999) {
    d = scale(d, ((a + b) * 0.999) / len);
    len = (a + b) * 0.999;
  }
  const u = unit(d);
  const along = (a * a - b * b + len * len) / (2 * len);
  const height = Math.sqrt(Math.max(0, a * a - along * along));
  const p = unit(sub(hint, scale(u, dot(hint, u))));
  return { joint: add(root, add(scale(u, along), scale(p, height))), end: add(root, d) };
}

/**
 * Alternating lunges seen from the side, facing -x: the front foot steps forward, the hips
 * sink until the front knee is near a right angle and the rear knee near the floor, and the
 * athlete stands up again; the next rep leads with the other leg. Hands on the hips.
 */
function lunge(motion: Motion, t: number): Joints {
  const rep = Math.floor(t / LUNGE_MS);
  const p = (t % LUNGE_MS) / LUNGE_MS;
  const k = (0.5 - 0.5 * Math.cos(2 * Math.PI * p)) * (motion === 'lungesShallow' ? 0.45 : 1);
  const lead = rep % 2 === 0 ? 1 : -1;
  // A short step puts the front knee far ahead of its ankle.
  const short = motion === 'lungesKneeForward';
  const step = short ? 0.22 : 0.45;
  const hipH = LEGS - k * (LEGS - (short ? 0.5 : 0.47));
  const lean = (motion === 'lungesLean' ? 35 : 0) * k * RAD;
  const j: Joints = { vis: {}, lift: LEGS - hipH };
  const sh = (z: number) => v(-Math.sin(lean) * 0.5, -Math.cos(lean) * 0.5, z);
  j[LM.lShoulder] = sh(-0.18);
  j[LM.rShoulder] = sh(0.18);
  j[LM.nose] = add(sh(0), v(-0.1 * Math.cos(lean) - 0.22 * Math.sin(lean),
    -0.22 * Math.cos(lean) + 0.1 * Math.sin(lean), 0));
  for (const side of [1, -1] as const) {
    const z = side > 0 ? -0.09 : 0.09;
    const hip = v(0, 0, z);
    const front = side === lead;
    const ankle = front ? v(-step * k, hipH, z) : v(0.55 * k, hipH - 0.08 * k, z);
    const { joint, end } = twoBone(hip, ankle, front ? v(-1, -1, 0) : v(-1, 1, 0), THIGH, SHIN);
    // A knee that caves in moves towards the body's midline.
    const knee = front && motion === 'lungesValgus' ? add(joint, v(0, 0, -Math.sign(z) * 0.12 * k))
      : joint;
    const s = j[side > 0 ? LM.lShoulder : LM.rShoulder]!;
    const arm = elbow(s, v(-0.02, -0.03, z * 2), v(1, 0, side > 0 ? -0.5 : 0.5));
    const ids = side > 0
      ? [LM.lHip, LM.lKnee, LM.lAnkle, LM.lElbow, LM.lWrist, LM.lShoulder]
      : [LM.rHip, LM.rKnee, LM.rAnkle, LM.rElbow, LM.rWrist, LM.rShoulder];
    [hip, knee, end, arm.elbow, arm.wrist, s].forEach((pt, i) => {
      j[ids[i]] = pt;
      j.vis![ids[i]] = side > 0 ? 0.95 : 0.8;
    });
  }
  // A caving knee is seen facing the camera only: the athlete turns to step towards it.
  if (motion === 'lungesValgus') {
    for (const id of Object.values(LM)) {
      const p = j[id];
      if (p) j[id] = v(-p.z, p.y, p.x);
    }
  }
  return j;
}

/** Jumping jacks face on: arms up the sides over the head while the feet jump apart. */
function jack(motion: Motion, t: number): Joints {
  const o = 0.5 - 0.5 * Math.cos((2 * Math.PI * (t % JACK_MS)) / JACK_MS);
  const top = (motion === 'jacksLowArms' ? 110 : 165) * RAD;
  const spread = motion === 'jacksNarrow' ? 0.06 : 0.27;
  const a = o * top;
  const j: Joints = {
    [LM.nose]: v(0, -0.72, -0.08),
    [LM.lShoulder]: v(0.18, -0.5, 0),
    [LM.rShoulder]: v(-0.18, -0.5, 0),
    [LM.lHip]: v(0.1, 0, 0),
    [LM.rHip]: v(-0.1, 0, 0),
  };
  let feet = LEGS;
  for (const side of [1, -1] as const) {
    const s = j[side > 0 ? LM.lShoulder : LM.rShoulder]!;
    const wrist = add(s, scale(v(side * Math.sin(a), Math.cos(a), 0), REACH * 0.999));
    j[side > 0 ? LM.lWrist : LM.rWrist] = wrist;
    j[side > 0 ? LM.lElbow : LM.rElbow] = mix(s, wrist, UPPER / REACH);
    const dx = spread * o;
    const ankle = v(side * (0.1 + dx), Math.sqrt(LEGS * LEGS - dx * dx), 0);
    feet = ankle.y;
    j[side > 0 ? LM.lAnkle : LM.rAnkle] = ankle;
    j[side > 0 ? LM.lKnee : LM.rKnee] = mix(j[side > 0 ? LM.lHip : LM.rHip]!, ankle, 0.5);
  }
  // The feet stay on the floor of the picture while the legs spread.
  j.lift = LEGS - feet;
  return j;
}

/**
 * High knees on the spot, face on: the knees take turns coming up to the hands, held still in
 * front of the hips, or (highKneesRun) with the arms pumping as in a run, each against its leg.
 * Leaning back shows from the side only, so that athlete turns sideways.
 */
function highKnees(motion: Motion, t: number): Joints {
  const p = (t % HIGH_KNEES_MS) / HIGH_KNEES_MS;
  const peak = (motion === 'highKneesLow' ? 62 : 95) * RAD;
  const lean = (motion === 'highKneesLean' ? 28 : 0) * RAD;
  const at = (x: number, up: number) => v(x, -up * Math.cos(lean), up * Math.sin(lean));
  const j: Joints = {
    [LM.nose]: add(at(0, 0.72), v(0, 0, -0.08)),
    [LM.lShoulder]: at(0.18, 0.5),
    [LM.rShoulder]: at(-0.18, 0.5),
  };
  for (const side of [1, -1] as const) {
    const q = side > 0 ? p * 2 : p * 2 - 1;
    const a = q > 0 && q < 1 ? peak * bump(q) : 0;
    const hip = v(side * 0.1, 0, 0);
    const knee = add(hip, scale(v(0, Math.cos(a), -Math.sin(a)), THIGH));
    const s = j[side > 0 ? LM.lShoulder : LM.rShoulder]!;
    // A runner's arm swings from the shoulder, the elbow held near a right angle: the hand goes
    // from beside the hip up to the chin while the other knee rises.
    const swing = (10 - 45 * Math.sin(2 * Math.PI * p) * side) * RAD;
    const upper = add(s, scale(v(side * 0.12, Math.cos(swing), -Math.sin(swing)), UPPER));
    const hand = motion === 'highKneesRun'
      ? { elbow: upper, wrist: add(upper, scale(v(-side * 0.2, -Math.sin(swing),
        -Math.cos(swing)), REACH - UPPER)) }
      : elbow(s, v(side * 0.14, -0.02, -0.3), v(side, 1, 1));
    const ids = side > 0 ? [LM.lHip, LM.lKnee, LM.lAnkle, LM.lElbow, LM.lWrist]
      : [LM.rHip, LM.rKnee, LM.rAnkle, LM.rElbow, LM.rWrist];
    [hip, knee, add(knee, v(0, SHIN, 0)), hand.elbow, hand.wrist].forEach((pt, i) => {
      j[ids[i]] = pt;
    });
  }
  if (lean > 0) {
    for (const id of Object.values(LM)) {
      const q = j[id];
      if (q) j[id] = v(q.z, q.y, -q.x);
    }
  }
  return j;
}

/**
 * A plank held side on: on the forearms (elbows under the shoulders), or on straight arms
 * (the top of a push-up). The faulty holds let the hips sag or pike for the first half of
 * every PLANK_CYCLE_MS.
 */
function plankHold(motion: Motion, t: number): Joints {
  if (motion === 'plankHigh') return plank('pushups', 0);
  const floor = 0.3;
  const off = t % PLANK_CYCLE_MS < PLANK_CYCLE_MS / 2;
  const bend = !off ? 0 : motion === 'plankSag' ? 0.16 : motion === 'plankPike' ? -0.16 : 0;
  // The picture is centred on the hips: the hips move, the elbows and feet stay on the floor.
  const j: Joints = { vis: {}, lift: bend };
  for (const side of [1, -1] as const) {
    const z = side > 0 ? -0.18 : 0.18;
    const sh = v(-0.55, floor - 0.28, z);
    const an = v(0.85, floor - 0.08, z * 0.5);
    const hip = add(mix(sh, an, 0.4), v(0, bend, 0));
    const ids = side > 0
      ? [LM.lShoulder, LM.lElbow, LM.lWrist, LM.lHip, LM.lKnee, LM.lAnkle]
      : [LM.rShoulder, LM.rElbow, LM.rWrist, LM.rHip, LM.rKnee, LM.rAnkle];
    const pts = [sh, v(-0.55, floor, z * 1.1), v(-0.82, floor, z * 1.1), hip, mix(hip, an, 0.5), an];
    ids.forEach((id, k) => {
      j[id] = pts[k];
      j.vis![id] = side > 0 ? 0.95 : 0.55;
    });
  }
  j[LM.nose] = v(-0.78, floor - 0.33, 0);
  return j;
}
