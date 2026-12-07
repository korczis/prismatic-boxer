// The registry of named, versioned motion operators a scenario may use. Each one declares its
// parameters (with defaults and ranges), its duration, the body channels it owns, the actions it
// performs (the ground truth the tests and the comparison count against) and how it moves the
// skeleton at a local time. Two kinds:
//   body:  a whole-body pose (push-up, arm circle, standing idle, nobody there); owns every channel
//   layer: a boxing move on the guard posture; owns the arms it moves and adds to the torso, or
//          moves the feet (stance.ts)
import { add, scale, unit, type Vec } from '../analysis/geometry';
import type { Exercise } from '../vision/types';
import { LM } from '../vision/types';
import type { Role } from './schema';
import {
  armGeometry, bump, elbow, mix, RAD, SIDE_JOINTS, v, type ArmGeometry, type JointMap,
  type SideSign,
} from './skeleton';
import {
  firstFoot, leadOf, pivoted, spin, stepped, swung, switched, type Stand, type Step,
} from './stance';

/** One push-up, top to top (ms). */
export const PUSHUP_MS = 2000;
/** One squat, standing to standing (ms). */
export const SQUAT_MS = 2500;
/** One arm circle (ms). */
export const CIRCLE_MS = 1000;
/** One lunge, standing to standing (ms). */
export const LUNGE_MS = 2400;
/** One jumping jack, closed to closed (ms). */
export const JACK_MS = 1000;
/** The demo's square-stance combination repeats every COMBO_MS: lead jab, rear cross, lead
 *  hook, rear uppercut, each from `at` for `dur` ms. */
export const COMBO_MS = 3000;
export const COMBO = { jab: { at: 0, dur: 300 }, cross: { at: 500, dur: 300 },
  hook: { at: 1100, dur: 450 }, upper: { at: 1700, dur: 400 } } as const;

/** How far (degrees) the shoulders turn into each punch, and the stance's own turn. */
export const TURN = {
  jab: 15, cross: 35, hook: 30, uppercut: 25, bodyHook: 25, bodyUppercut: 25, overhand: 40,
  bodyJab: 15, bodyCross: 35,
} as const;
export const STANCE_TURN = 20;
/** Lateral head travel of a slip and of a weave, and the dip of a weave (m). */
export const SLIP_X = 0.16;
export const WEAVE_X = 0.12;
export const WEAVE_DIP = 0.22;
/** A straight punch to the body sinks the body this far (m) in the picture. */
const BODY_DIP = 0.05;

/** What an evaluation knows of the athlete. */
export interface MotionContext {
  /** The anatomical side that leads as the motion starts: +1 left (orthodox), -1 right
   *  (southpaw). A switch of stance before it changes it. */
  lead: SideSign;
  arm: ArmGeometry;
}

export type ParamSpec =
  | { kind: 'enum'; values: readonly string[]; default: string; doc: string }
  | { kind: 'number'; min: number; max: number; default: number; integer?: boolean; doc: string };

/** A performed action, relative to the start of the motion that performs it. */
export interface ActionSpec {
  at: number;
  dur: number;
  /** The recogniser's word for it: a technique id (jab, hook, slip ...), `rep` or `circle`. */
  action: string;
  role: Role | null;
  /** Anatomical side of the hand (or foot) that does it, when one does. */
  side: SideSign | null;
  /** The limb `side` speaks of, a hand unless told. */
  limb?: 'foot';
  /** What the mirrored athlete does, when it has another name (a step left is a step right). */
  mirrored?: string;
  /** Whether a person labelling it would count it, and when (ms from the motion's start). */
  countAt: number | null;
}

/** The torso of the guard posture moved by a layer: shoulder turn, head offset, body drop. */
export interface Torso {
  yaw: number;
  head: Vec;
  lift: number;
  sloppy: boolean;
}

/** The guard posture a layer's arms move from. */
export interface Posture {
  shoulder: Record<SideSign, Vec>;
  guard: Record<SideSign, Vec>;
  sloppy: boolean;
}

/** A whole-body pose. `exposure`: how much of a joint the body itself leaves in view (0..1). */
export interface BodyPose {
  present: boolean;
  joints: JointMap;
  lift: number;
  /** The same for the ankles and the feet. A squat's ankles come up to the hips by as much as
   *  it drops, so they sink with it and stay on the floor; a boxing stance does not bend its
   *  legs in the joints, so its feet do not sink. */
  footLift: number;
  exposure: Partial<Record<number, number>>;
}

interface Common {
  id: string;
  version: 1;
  doc: string;
  exercise: Exercise | null;
  params: Readonly<Record<string, ParamSpec>>;
  duration(p: P): number;
  /** `rate`: how many ms of the motion pass in one of the scenario (timeScale); only what is
   *  counted by the clock, a plank, needs it. */
  actions(p: P, ctx: MotionContext, rate: number): ActionSpec[];
}
type P = Readonly<Record<string, string | number>>;

export interface BodyMotion extends Common {
  kind: 'body';
  pose(p: P, local: number, ctx: MotionContext): BodyPose;
}

export interface LayerMotion extends Common {
  kind: 'layer';
  /** The anatomical arms it moves. */
  arms(p: P, ctx: MotionContext): SideSign[];
  /** What it adds to the torso at progress 0..1. */
  torso(p: P, progress: number, ctx: MotionContext): Partial<Torso>;
  /** Where each arm it owns has its wrist (and which way the elbow bends) at progress 0..1. */
  wrist(p: P, progress: number, side: SideSign, posture: Posture, ctx: MotionContext): [Vec, Vec];
  /** The stance at progress 0..1, for a move of the feet that set off from `from`. */
  step?(p: P, from: Stand, progress: number): Stand;
}

export type MotionDef = BodyMotion | LayerMotion;

const ms = (d: number, min = 100, max = 10000): ParamSpec =>
  ({ kind: 'number', min, max, default: d, doc: 'duration (ms)' });
const hand = (values: readonly Role[], d: Role): ParamSpec =>
  ({ kind: 'enum', values, default: d, doc: 'the hand, by boxing role' });
const form: ParamSpec = { kind: 'enum', values: ['clean', 'sloppy'], default: 'clean',
  doc: 'sloppy: square shoulders, a slow bent straight, the other hand dropped' };

const sideOf = (role: Role, ctx: MotionContext): SideSign => (role === 'lead' ? ctx.lead
  : (-ctx.lead as SideSign));
const roleOf = (p: P): Role => p.hand as Role;
const out = (side: number): Vec => v(side * 0.4, 0.3, 0.3);

// ---- standing and plank poses (whole body) ---------------------------------------------------

function standingJoints(): JointMap {
  return {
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
}

/** A standing pose whose hands `hand` places. */
function standing(ctx: MotionContext, hand: (side: SideSign, s: Vec) => [Vec, Vec]): BodyPose {
  const j = standingJoints();
  for (const side of [1, -1] as const) {
    const ids = SIDE_JOINTS[side];
    const s = j[ids.shoulder]!;
    const [wrist, hint] = hand(side, s);
    const e = elbow(ctx.arm, s, wrist, hint);
    j[ids.elbow] = e.elbow;
    j[ids.wrist] = e.wrist;
  }
  return { present: true, joints: j, lift: 0, footLift: 0, exposure: {} };
}

const straight = (ctx: MotionContext, s: Vec, side: number): Vec =>
  add(s, scale(unit(v(-side * 0.08, 0.02, -1)), ctx.arm.reach * 0.997));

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

/** guard -> a -> b -> guard, with the turns at pa and pb. */
function path3(guard: Vec, a: Vec, b: Vec, p: number, pa = 0.25, pb = 0.7): Vec {
  if (p < pa) return mix(guard, a, p / pa);
  if (p < pb) return mix(a, b, (p - pa) / (pb - pa));
  return mix(b, guard, (p - pb) / (1 - pb));
}

const none = (): ActionSpec[] => [];
const fixed = (d: number) => (): number => d;
const byMs = (p: P): number => p.ms as number;

export const IDLE: BodyMotion = {
  kind: 'body', id: 'body/idle', version: 1, exercise: null,
  doc: 'Standing, arms hanging: nothing to count.',
  params: { ms: ms(1000, 1, 3600000) },
  duration: byMs,
  actions: none,
  pose: (_p, _t, ctx) => standing(ctx, (side, s) =>
    [add(s, v(side * 0.03, ctx.arm.reach, 0)), v(0, 0, -1)]),
};

const absent: BodyMotion = {
  kind: 'body', id: 'body/absent', version: 1, exercise: null,
  doc: 'Nobody in front of the camera.',
  params: { ms: ms(1000, 1, 3600000) },
  duration: byMs,
  actions: none,
  pose: () => ({ present: false, joints: {}, lift: 0, footLift: 0, exposure: {} }),
};

/** The floor under a lying body, the shoulders' height over it on straight arms, and how far the
 *  hips of a broken line leave it (m). */
const FLOOR = 0.3;
const ARMS_UP = 0.545;
const HIPS_OFF = 0.16;

/** A body seen from the side, in a straight line from the shoulders, `h` over the floor, to the
 *  ankles, the hips `bend` below it; `arm` places each elbow and wrist. */
function lying(
  h: number, bend: number, nose: number, arm: (s: Vec, z: number, side: SideSign) => [Vec, Vec],
): BodyPose {
  const j: JointMap = { [LM.nose]: v(nose, FLOOR - h - 0.05, 0) };
  const exposure: Partial<Record<number, number>> = {};
  for (const side of [1, -1] as const) {
    const z = side > 0 ? -0.18 : 0.18;
    const sh = v(-0.55, FLOOR - h, z);
    const an = v(0.85, FLOOR - 0.08, z * 0.5);
    const hip = add(mix(sh, an, 0.4), v(0, bend, 0));
    const [el, wrist] = arm(sh, z * 1.1, side);
    const ids = SIDE_JOINTS[side];
    const pts: Array<[number, Vec]> = [[ids.shoulder, sh], [ids.elbow, el], [ids.wrist, wrist],
      [ids.hip, hip], [ids.knee, mix(hip, an, 0.5)], [ids.ankle, an]];
    for (const [id, pt] of pts) {
      j[id] = pt;
      // The far side of a body seen from the side is half hidden behind it.
      exposure[id] = side > 0 ? 1 : 0.55;
    }
  }
  return { present: true, joints: j, lift: 0, footLift: 0, exposure };
}

/** The same, on the hands: the arms bend as the shoulders come down. */
const onHands = (ctx: MotionContext, h: number, bend: number): BodyPose =>
  lying(h, bend, -0.75, (sh, z, side) => {
    const e = elbow(ctx.arm, sh, v(-0.55, FLOOR, z), v(1, 0, side > 0 ? -0.3 : 0.3));
    return [e.elbow, e.wrist];
  });

const pushup: BodyMotion = {
  kind: 'body', id: 'exercise/pushup', version: 1, exercise: 'pushups',
  doc: 'One push-up seen from the side, top to top.',
  params: {
    ms: ms(PUSHUP_MS, 500, 10000),
    depth: { kind: 'enum', values: ['full', 'shallow'], default: 'full', doc: 'how low' },
    hips: { kind: 'enum', values: ['line', 'sag'], default: 'line', doc: 'body line' },
  },
  duration: byMs,
  actions: (p) => [{ at: 0, dur: p.ms as number, action: 'rep', role: null, side: null,
    countAt: p.ms as number }],
  pose(p, t, ctx) {
    const down = p.depth === 'shallow' ? 0.45 : 0.2;
    const h = down + (ARMS_UP - down)
      * (0.5 + 0.5 * Math.cos((2 * Math.PI * t) / (p.ms as number)));
    return onHands(ctx, h, p.hips === 'sag' ? HIPS_OFF : 0);
  },
};

/** Thigh and shin, metres: hip to ankle 0.88 standing, as in `standing`. */
const THIGH = 0.45;
const SHIN = 0.43;
const LEG = armGeometry(THIGH, SHIN);

/**
 * A squat facing the camera: the knees travel towards the camera, the torso leans a little
 * forward and the hands stay clasped in front of the chest, below the chin, so no analyser reads
 * them as a guard or a punch. The hips drop in the picture by what the legs shorten.
 */
const squat: BodyMotion = {
  kind: 'body', id: 'exercise/squat', version: 1, exercise: 'squats',
  doc: 'One squat facing the camera, standing to standing; a shallow one is not a rep.',
  params: {
    ms: ms(SQUAT_MS, 500, 10000),
    depth: { kind: 'enum', values: ['full', 'shallow'], default: 'full',
      doc: 'the knee bends to 85 degrees, or stops at 118' },
  },
  duration: byMs,
  actions: (p) => [{ at: 0, dur: p.ms as number, action: 'rep', role: null, side: null,
    countAt: p.depth === 'shallow' ? null : p.ms as number }],
  pose(p, t) {
    const bottom = p.depth === 'shallow' ? 118 : 85;
    const k = 0.5 - 0.5 * Math.cos((2 * Math.PI * t) / (p.ms as number));
    const knee = ((180 - (180 - bottom) * k) * Math.PI) / 180;
    // Hip to ankle, by the law of cosines; the ankle stays under the hip.
    const d = Math.sqrt(THIGH ** 2 + SHIN ** 2 - 2 * THIGH * SHIN * Math.cos(knee));
    const alpha = Math.acos(Math.min(1, (THIGH ** 2 + d ** 2 - SHIN ** 2) / (2 * THIGH * d)));
    const lean = 0.18 * k;
    const j: JointMap = { [LM.nose]: v(0, -0.72, -0.08 - lean) };
    for (const side of [1, -1] as const) {
      const ids = SIDE_JOINTS[side];
      const s = v(side * 0.18, -0.5, -lean);
      j[ids.shoulder] = s;
      j[ids.hip] = v(side * 0.1, 0, 0);
      j[ids.knee] = v(side * 0.12, THIGH * Math.cos(alpha), -THIGH * Math.sin(alpha));
      j[ids.ankle] = v(side * 0.12, d, 0);
      j[ids.elbow] = add(s, v(side * 0.1, 0.25, -0.1));
      j[ids.wrist] = add(s, v(-side * 0.13, 0.22, -0.28));
    }
    const lift = THIGH + SHIN - d;
    return { present: true, joints: j, lift, footLift: lift, exposure: {} };
  },
};

/** Hip height over the ankles, standing (m). */
const LEGS = 0.88;

/**
 * A lunge seen from the side, facing -x: the front foot steps forward, the hips sink until the
 * front knee is near a right angle and the rear knee near the floor, and the athlete stands up
 * again. Hands on the hips.
 */
const lunge: BodyMotion = {
  kind: 'body', id: 'exercise/lunge', version: 1, exercise: 'lunges',
  doc: 'One lunge seen from the side, standing to standing; a shallow one is not a rep. A caving '
    + 'knee shows only to a camera in front: turn the athlete with a transform.',
  params: {
    ms: ms(LUNGE_MS, 500, 10000),
    front: { kind: 'enum', values: ['left', 'right'], default: 'left', doc: 'the front leg' },
    form: { kind: 'enum', values: ['clean', 'shallow', 'kneeForward', 'valgus', 'lean'],
      default: 'clean', doc: 'too high; a short step with the knee far past the ankle; the front '
        + 'knee caving in; the trunk leaning 35 degrees' },
  },
  duration: byMs,
  actions: (p) => [{ at: 0, dur: p.ms as number, role: null, limb: 'foot',
    ...(p.front === 'left' ? { action: 'lungeLeft', mirrored: 'lungeRight', side: 1 }
      : { action: 'lungeRight', mirrored: 'lungeLeft', side: -1 }),
    countAt: p.form === 'shallow' ? null : p.ms as number }],
  pose(p, t, ctx) {
    const k = (0.5 - 0.5 * Math.cos((2 * Math.PI * t) / (p.ms as number)))
      * (p.form === 'shallow' ? 0.45 : 1);
    const short = p.form === 'kneeForward';
    const hipH = LEGS - k * (LEGS - (short ? 0.5 : 0.47));
    const lean = (p.form === 'lean' ? 35 : 0) * k * RAD;
    const trunk = (z: number) => v(-Math.sin(lean) * 0.5, -Math.cos(lean) * 0.5, z);
    const j: JointMap = { [LM.nose]: add(trunk(0), v(-0.1 * Math.cos(lean)
      - 0.22 * Math.sin(lean), -0.22 * Math.cos(lean) + 0.1 * Math.sin(lean), 0)) };
    const exposure: Partial<Record<number, number>> = {};
    for (const side of [1, -1] as const) {
      const ids = SIDE_JOINTS[side];
      const z = side * -0.09;
      const front = (side > 0) === (p.front === 'left');
      const hip = v(0, 0, z);
      const foot = front ? v((short ? -0.22 : -0.45) * k, hipH, z)
        : v(0.55 * k, hipH - 0.08 * k, z);
      // A leg is two bones, as an arm is: the knee sits where an elbow would.
      const leg = elbow(LEG, hip, foot, v(-1, front ? -1 : 1, 0));
      const caves = front && p.form === 'valgus' ? side * 0.12 * k : 0;
      const s = trunk(side * -0.18);
      const arm = elbow(ctx.arm, s, v(-0.02, -0.03, z * 2), v(1, 0, side * -0.5));
      const pts: Array<[number, Vec]> = [[ids.shoulder, s], [ids.elbow, arm.elbow],
        [ids.wrist, arm.wrist], [ids.hip, hip], [ids.knee, add(leg.elbow, v(0, 0, caves))],
        [ids.ankle, leg.wrist]];
      for (const [id, pt] of pts) {
        j[id] = pt;
        exposure[id] = side > 0 ? 1 : 0.8;
      }
    }
    return { present: true, joints: j, lift: LEGS - hipH, footLift: LEGS - hipH, exposure };
  },
};

const jack: BodyMotion = {
  kind: 'body', id: 'exercise/jumpingJack', version: 1, exercise: 'jumpingJacks',
  doc: 'One jumping jack face on, closed to closed; with low arms or narrow feet it is not a rep.',
  params: {
    ms: ms(JACK_MS, 300, 10000),
    form: { kind: 'enum', values: ['clean', 'lowArms', 'narrow'], default: 'clean',
      doc: 'the arms stop at 110 degrees; the feet barely part' },
  },
  duration: byMs,
  actions: (p) => [{ at: 0, dur: p.ms as number, action: 'rep', role: null, side: null,
    countAt: p.form === 'clean' ? p.ms as number : null }],
  pose(p, t, ctx) {
    const open = 0.5 - 0.5 * Math.cos((2 * Math.PI * t) / (p.ms as number));
    const a = open * (p.form === 'lowArms' ? 110 : 165) * RAD;
    const dx = open * (p.form === 'narrow' ? 0.06 : 0.27);
    const down = Math.sqrt(LEGS * LEGS - dx * dx);
    const j: JointMap = { [LM.nose]: v(0, -0.72, -0.08) };
    for (const side of [1, -1] as const) {
      const ids = SIDE_JOINTS[side];
      const s = v(side * 0.18, -0.5, 0);
      const hip = v(side * 0.1, 0, 0);
      const ankle = v(side * (0.1 + dx), down, 0);
      const wrist = add(s, scale(v(side * Math.sin(a), Math.cos(a), 0), ctx.arm.reach * 0.999));
      j[ids.shoulder] = s;
      j[ids.elbow] = mix(s, wrist, ctx.arm.upper / ctx.arm.reach);
      j[ids.wrist] = wrist;
      j[ids.hip] = hip;
      j[ids.knee] = mix(hip, ankle, 0.5);
      j[ids.ankle] = ankle;
    }
    // The feet stay on the floor of the picture while the legs spread.
    return { present: true, joints: j, lift: LEGS - down, footLift: LEGS - down, exposure: {} };
  },
};

const plank: BodyMotion = {
  kind: 'body', id: 'exercise/plank', version: 1, exercise: 'plank',
  doc: 'A plank held side on. Each whole second of the hold counts, by the scenario\'s clock; one '
    + 'with the hips out of line counts nothing.',
  params: {
    ms: ms(1000, 100, 3600000),
    arms: { kind: 'enum', values: ['forearm', 'straight'], default: 'forearm',
      doc: 'on the forearms, or the top of a push-up' },
    hips: { kind: 'enum', values: ['line', 'sag', 'pike'], default: 'line', doc: 'body line' },
  },
  duration: byMs,
  actions(p, _ctx, rate) {
    const all = p.ms as number;
    const second = 1000 * rate;
    const held = p.hips === 'line' ? Math.floor(all / second + 1e-9) : 0;
    const hold = { role: null, side: null };
    const out: ActionSpec[] = Array.from({ length: held }, (_, i) => ({ ...hold, at: i * second,
      dur: second, action: 'heldS', countAt: (i + 1) * second }));
    // What is left is held too, but it is no whole second.
    const rest = all - held * second;
    return rest > 1e-6 ? [...out, { ...hold, at: held * second, dur: rest, action: 'hold',
      countAt: null }] : out;
  },
  pose(p, _t, ctx) {
    const bend = p.hips === 'line' ? 0 : p.hips === 'sag' ? HIPS_OFF : -HIPS_OFF;
    const { upper, fore } = ctx.arm;
    const pose = p.arms === 'straight' ? onHands(ctx, ARMS_UP, bend)
      : lying(upper, bend, -0.78, (_sh, z) => [v(-0.55, FLOOR, z), v(-0.55 - fore, FLOOR, z)]);
    // The picture is centred on the hips: the hips move, the elbows and feet stay on the floor.
    return { ...pose, lift: bend, footLift: bend };
  },
};

const armCircle: BodyMotion = {
  kind: 'body', id: 'exercise/armCircle', version: 1, exercise: 'armCircles',
  doc: 'One circle of both arms.',
  params: {
    ms: ms(CIRCLE_MS, 300, 10000),
    direction: { kind: 'enum', values: ['forward', 'backward'], default: 'forward',
      doc: 'which way the arms turn' },
    style: { kind: 'enum', values: ['straight', 'bent', 'side', 'alternate'],
      default: 'straight', doc: 'straight arms, bent arms, windmills in the frontal plane, or '
        + 'the right arm half a circle behind the left' },
  },
  duration: byMs,
  actions: (p) => [{ at: 0, dur: p.ms as number, action: 'circle', role: null, side: null,
    countAt: p.ms as number }],
  pose: (p, t, ctx) => standing(ctx, (side, s) => {
    const dir = p.direction === 'backward' ? -1 : 1;
    const reach = ctx.arm.reach;
    if (p.style === 'side') {
      // Windmills in the frontal plane: each wrist rises on the outside, over the top, down the
      // middle. The camera sees them face on, with no depth at all.
      const th = dir * 2 * Math.PI * (t / (p.ms as number));
      return [add(s, v(side * Math.sin(th) * reach, Math.cos(th) * reach, 0)), v(0, 0, -1)];
    }
    const lag = p.style === 'alternate' && side < 0 ? Math.PI : 0;
    const th = dir * 2 * Math.PI * (t / (p.ms as number)) + lag;
    const r = p.style === 'bent' ? 0.36 : reach;
    return [add(s, v(0, Math.cos(th) * r, -Math.sin(th) * r)), v(side, 0, 0.3)];
  }),
};

/** The demo's square-stance combination; every punch of it from COMBO. */
const shadowboxSquare: BodyMotion = {
  kind: 'body', id: 'demo/shadowbox', version: 1, exercise: 'shadowbox',
  doc: 'The demo combination in a square stance: jab, cross, lead hook, rear uppercut.',
  params: { guard: { kind: 'enum', values: ['up', 'down'], default: 'up',
    doc: 'down: the hands rest at the chest (the guard-down fault)' } },
  duration: fixed(COMBO_MS),
  actions: (_p, ctx) => ([['jab', 'lead'], ['cross', 'rear'], ['hook', 'lead'],
    ['upper', 'rear']] as const).map(([k, role]) => ({
    at: COMBO[k].at, dur: COMBO[k].dur, action: k === 'upper' ? 'uppercut' : k, role,
    side: sideOf(role, ctx), countAt: COMBO[k].at + COMBO[k].dur / 2,
  })),
  pose: (p, t, ctx) => standing(ctx, (side, s) => {
    const guard = p.guard === 'down'
      ? add(s, v(-side * 0.03, 0.25, -0.15))
      : v(side * 0.08, -0.62, -0.18);
    const punch = (start: number, dur: number) => (t >= start && t < start + dur
      ? (t - start) / dur
      : null);
    if (side === ctx.lead) {
      const jab = punch(COMBO.jab.at, COMBO.jab.dur);
      if (jab !== null) return [mix(guard, straight(ctx, s, side), bump(jab)), out(side)];
      const hook = punch(COMBO.hook.at, COMBO.hook.dur);
      if (hook !== null) return [hookPath(s, side, guard, hook), v(side * 0.2, 0.5, 0.2)];
    } else {
      const cross = punch(COMBO.cross.at, COMBO.cross.dur);
      if (cross !== null) return [mix(guard, straight(ctx, s, side), bump(cross)), out(side)];
      const upper = punch(COMBO.upper.at, COMBO.upper.dur);
      if (upper !== null) return [uppercutPath(s, side, guard, upper), v(side * 0.2, 0.4, 0.4)];
    }
    return [guard, out(side)];
  }),
};

// ---- boxing moves on the guard posture (layers) ---------------------------------------------

/** Each boxing move in words, by the action it performs. */
const MOVE_DOC: Readonly<Record<string, string>> = {
  jab: 'The lead hand straight out to full reach and back.',
  cross: 'The rear hand straight out, the shoulders turning into it.',
  hook: 'A bent arm swung round at head height.',
  uppercut: 'A bent arm driven upward from below the chin.',
  bodyHook: 'A bent arm swung round low, to the body.',
  bodyUppercut: 'A bent arm driven upward from low, to the body.',
  overhand: 'Up and back over the shoulder, then over the top and down onto the target.',
  bodyJab: 'The lead hand straight out and down to the body, the knees bending into it.',
  bodyCross: 'The rear hand straight out and down to the body, the knees bending into it.',
  slip: 'The head moves off the centre line to one side; no arm moves.',
  roll: 'A weave: the head goes down, across and up on the other side, under a hook.',
  duck: 'Straight down under a punch and up again, the knees doing most of it.',
};

/** A punch of one hand: turns the shoulders into it and moves that hand along `path`. */
function punch(
  id: string, action: keyof typeof TURN, roles: readonly Role[], d: Role, dur: number,
  path: (p: number, side: number, s: Vec, guard: Vec, sloppy: boolean, ctx: MotionContext)
    => [Vec, Vec],
): LayerMotion {
  const sloppyOk = action === 'jab' || action === 'cross';
  const dip = action === 'bodyJab' || action === 'bodyCross' ? BODY_DIP : 0;
  return {
    kind: 'layer', id: `boxing/${id}`, version: 1, exercise: 'shadowbox',
    doc: MOVE_DOC[action]!,
    params: { ms: ms(dur), hand: hand(roles, d), ...(sloppyOk ? { form } : {}) },
    duration: byMs,
    actions: (p, ctx) => [{ at: 0, dur: p.ms as number, action, role: roleOf(p),
      side: sideOf(roleOf(p), ctx), countAt: (p.ms as number) / 2 }],
    // Sloppy: the other hand drops while this one punches, so the move owns both arms.
    arms: (p, ctx) => (p.form === 'sloppy' ? [ctx.lead, -ctx.lead as SideSign]
      : [sideOf(roleOf(p), ctx)]),
    torso: (p, k, ctx) => (p.form === 'sloppy' ? { sloppy: true }
      : { yaw: sideOf(roleOf(p), ctx) * TURN[action] * bump(k), lift: dip * bump(k) }),
    wrist(p, k, side, posture, ctx) {
      const s = posture.shoulder[side];
      if (side !== sideOf(roleOf(p), ctx)) return [add(s, v(-side * 0.05, 0.3, -0.1)), out(side)];
      return path(k, side, s, posture.guard[side], p.form === 'sloppy', ctx);
    },
  };
}

const straightPath = (p: number, side: number, s: Vec, guard: Vec, sloppy: boolean,
  ctx: MotionContext): [Vec, Vec] => {
  if (sloppy) {
    // Slow, short of full reach with the elbow down, and slow to come back.
    const k = p < 0.35 ? Math.sin((Math.PI / 2) * (p / 0.35)) : 1 - (p - 0.35) / 0.65;
    return [mix(guard, add(s, v(-side * 0.05, 0.05, -0.47)), k), v(0, 1, 0)];
  }
  return [mix(guard, straight(ctx, s, side), bump(p)), out(side)];
};

const jab = punch('jab', 'jab', ['lead'], 'lead', 300, straightPath);
const cross = punch('cross', 'cross', ['rear'], 'rear', 300, straightPath);
/** Full reach, angled down at the trunk. */
const bodyStraightPath = (p: number, side: number, s: Vec, guard: Vec, _sloppy: boolean,
  ctx: MotionContext): [Vec, Vec] => [mix(guard,
  add(s, scale(unit(v(-side * 0.08, 0.38, -1)), ctx.arm.reach * 0.997)), bump(p)), out(side)];
const bodyJab = punch('bodyJab', 'bodyJab', ['lead'], 'lead', 350, bodyStraightPath);
const bodyCross = punch('bodyCross', 'bodyCross', ['rear'], 'rear', 350, bodyStraightPath);
const hook = punch('hook', 'hook', ['lead', 'rear'], 'lead', 450, (p, side, s, guard) =>
  [hookPath(s, side, guard, p), v(side * 0.2, 0.5, 0.2)]);
const uppercut = punch('uppercut', 'uppercut', ['lead', 'rear'], 'rear', 400,
  (p, side, s, guard) => [uppercutPath(s, side, guard, p), v(side * 0.2, 0.4, 0.4)]);
const bodyHook = punch('bodyHook', 'bodyHook', ['lead', 'rear'], 'lead', 450,
  (p, side, s, guard) => {
    const wide = add(s, v(side * 0.28, 0.25, -0.15));
    const inside = v(0, s.y + 0.25, -0.35);
    return [path3(guard, wide, inside, p), v(side * 0.2, 0.6, 0.2)];
  });
const bodyUppercut = punch('bodyUppercut', 'bodyUppercut', ['lead', 'rear'], 'rear', 450,
  (p, side, s, guard) => {
    const low = add(s, v(-side * 0.02, 0.42, -0.05));
    const high = add(s, v(-side * 0.1, 0.2, -0.32));
    return [path3(guard, low, high, p), v(side * 0.3, 0.5, 0.3)];
  });
const overhand = punch('overhand', 'overhand', ['lead', 'rear'], 'rear', 550,
  (p, side, s, guard, _sloppy, ctx) => {
    // Up and back over the shoulder, then over the top and down onto the target.
    const wind = add(s, v(side * 0.04, -0.3, 0.02));
    const land = add(s, scale(unit(v(-side * 0.2, 0.12, -1)), ctx.arm.reach * 0.997));
    return [path3(guard, wind, land, p, 0.35, 0.72), v(side * 0.5, -0.2, 0.3)];
  });

/** A head movement: no arm moves, the torso does. */
function defence(
  id: string, action: string, dur: number, extra: Record<string, ParamSpec>,
  torso: LayerMotion['torso'],
): LayerMotion {
  return {
    kind: 'layer', id: `boxing/${id}`, version: 1, exercise: 'shadowbox',
    doc: MOVE_DOC[action]!,
    params: { ms: ms(dur), ...extra },
    duration: byMs,
    actions: (p) => [{ at: 0, dur: p.ms as number, action, role: null, side: null,
      countAt: null }],
    arms: () => [],
    torso,
    // untested-begin: a move that owns no arm is never asked where a wrist is
    wrist: (_p, _k, side, posture) => [posture.guard[side], out(side)],
    // untested-end
  };
}

const toward = (doc: string, d: Role = 'lead'): ParamSpec =>
  ({ kind: 'enum', values: ['lead', 'rear'], default: d, doc });

const slip = defence('slip', 'slip', 500, { toward: toward('the side the head moves to') },
  (p, k, ctx) => ({ head: v((p.toward === 'lead' ? ctx.lead : -ctx.lead) * SLIP_X * bump(k), 0,
    0) }));
const weave = defence('weave', 'roll', 900,
  { toward: toward('the side the head ends on', 'rear') },
  (p, k, ctx) => {
    // A U under a hook: down, across, up on the other side.
    const dir = p.toward === 'rear' ? -ctx.lead : ctx.lead;
    return { head: v(dir * WEAVE_X * -Math.cos(Math.PI * k), WEAVE_DIP * 0.3 * bump(k), 0),
      lift: WEAVE_DIP * 0.7 * bump(k) };
  });
const duck = defence('duck', 'duck', 700, {}, (_p, k) =>
  // Straight down under a punch and up again: the knees do most of it.
  ({ head: v(0, WEAVE_DIP * 0.3 * bump(k), 0), lift: WEAVE_DIP * 0.7 * bump(k) }));

const block: LayerMotion = {
  kind: 'layer', id: 'boxing/block', version: 1, exercise: 'shadowbox',
  doc: 'Both forearms up in front of the forehead, held, then back.',
  params: { ms: ms(800) },
  duration: byMs,
  actions: (p) => [{ at: 0, dur: p.ms as number, action: 'block', role: null, side: null,
    countAt: null }],
  arms: (_p, ctx) => [ctx.lead, -ctx.lead as SideSign],
  torso: () => ({}),
  wrist: (_p, k, side, posture) => [mix(posture.guard[side], v(side * 0.09, -0.82, -0.16),
    Math.min(1, bump(k) * 2)), v(side * 0.3, 1, -0.2)],
};

const parry: LayerMotion = {
  kind: 'layer', id: 'boxing/parry', version: 1, exercise: 'shadowbox',
  doc: 'The palm taps across the face and comes straight back.',
  params: { ms: ms(300), hand: hand(['lead', 'rear'], 'lead') },
  duration: byMs,
  actions: (p, ctx) => [{ at: 0, dur: p.ms as number, action: 'parry', role: roleOf(p),
    side: sideOf(roleOf(p), ctx), countAt: null }],
  arms: (p, ctx) => [sideOf(roleOf(p), ctx)],
  torso: () => ({}),
  wrist(_p, k, side, posture) {
    const guard = posture.guard[side];
    const across = add(guard, v(-side * 0.2, 0.02, -0.08));
    return [mix(guard, across, bump(k)), v(side * 0.3, 1, 0)];
  },
};

const guard: LayerMotion = {
  kind: 'layer', id: 'boxing/guard', version: 1, exercise: null,
  doc: 'Holding the guard: hands up, chin down, the stance turned.',
  params: {
    ms: ms(500, 1, 3600000),
    form,
    lean: { kind: 'enum', values: ['none', 'lead', 'rear'], default: 'none',
      doc: 'the head held off centre, where a weave left it' },
  },
  duration: byMs,
  actions: none,
  arms: () => [],
  torso: (p, _k, ctx) => ({
    sloppy: p.form === 'sloppy',
    head: v(p.lean === 'none' ? 0 : (p.lean === 'lead' ? ctx.lead : -ctx.lead) * WEAVE_X, 0, 0),
  }),
  // untested-begin: the guard owns no arm and is never asked where a wrist is
  wrist: (_p, _k, side, posture) => [posture.guard[side], out(side)],
  // untested-end
};

// ---- moves of the feet (layers) ---------------------------------------------------------------

/** A move of the feet: no arm moves, the stance does. `by` is the foot that does it. */
function footwork(
  id: string, doc: string, dur: number, extra: Record<string, ParamSpec>,
  act: (p: P, ctx: MotionContext) => { action: string; mirrored?: string; by: SideSign | null },
  step: NonNullable<LayerMotion['step']>,
): LayerMotion {
  return {
    kind: 'layer', id: `footwork/${id}`, version: 1, exercise: 'shadowbox', doc,
    params: { ms: ms(dur), ...extra },
    duration: byMs,
    actions(p, ctx) {
      const { by, ...named } = act(p, ctx);
      return [{ at: 0, dur: p.ms as number, ...named, limb: 'foot', side: by,
        role: by === null ? null : by === ctx.lead ? 'lead' : 'rear', countAt: null }];
    },
    arms: () => [],
    torso: () => ({}),
    // untested-begin: a move that owns no arm is never asked where a wrist is
    wrist: (_p, _k, side, posture) => [posture.guard[side], out(side)],
    // untested-end
    step,
  };
}

/** A move of the feet that steps one of several ways, by the foot that sets off first. */
function steps(
  id: string, doc: string, dur: number, toDoc: string,
  ways: Readonly<Record<string, Step & { action: string; mirrored?: string }>>,
): LayerMotion {
  const values = Object.keys(ways);
  return footwork(id, doc, dur, { to: { kind: 'enum', values, default: values[0], doc: toDoc } },
    (p, ctx) => {
      const way = ways[p.to];
      return { action: way.action, mirrored: way.mirrored,
        by: way.together ? null : firstFoot(way, ctx.lead) };
    },
    (p, from, k) => stepped(from, ways[p.to], k));
}

const FEET: readonly LayerMotion[] = [
  steps('step', 'One step: the foot nearer the way it goes first, then the other.', 500,
    'the way it goes, by the athlete\'s own left and right', {
      forward: { action: 'stepForward', dx: 0, dz: -0.3 },
      back: { action: 'stepBack', dx: 0, dz: 0.3 },
      left: { action: 'stepLeft', mirrored: 'stepRight', dx: 0.3, dz: 0 },
      right: { action: 'stepRight', mirrored: 'stepLeft', dx: -0.3, dz: 0 },
    }),
  steps('shuffle', 'A short step of both feet at once.', 350, 'the way it goes', {
    forward: { action: 'shuffle', dx: 0, dz: -0.2, together: true },
    back: { action: 'shuffle', dx: 0, dz: 0.2, together: true },
  }),
  steps('angleStep', 'A diagonal step: in to the athlete\'s front left, or back out.', 500,
    'in or back out', {
      in: { action: 'angleStep', dx: 0.25, dz: -0.25 },
      out: { action: 'angleStep', dx: -0.25, dz: 0.25 },
    }),
  steps('circle', 'A sideways step that turns the body, round an opponent.', 500,
    'the way it goes, by the athlete\'s own left and right', {
      left: { action: 'circling', dx: 0.25, dz: 0, turn: 20 },
      right: { action: 'circling', dx: -0.25, dz: 0, turn: -20 },
    }),
  footwork('pendulum', 'Both feet in towards the camera and straight back.', 500, {},
    () => ({ action: 'pendulum', by: null }), (_p, from, k) => swung(from, k)),
  footwork('switchStance', 'The lead foot goes back and the rear foot comes through: the other '
    + 'hand leads from then on.', 500, {},
  (_p, ctx) => ({ action: 'switchStance', by: ctx.lead }), (_p, from, k) => switched(from, k)),
  footwork('pivot', 'The body turns 45 degrees on the ball of one foot, or back when turned.', 500,
    { foot: { kind: 'enum', values: ['lead', 'rear'], default: 'lead', doc: 'the planted foot' } },
    (p, ctx) => ({ action: `${p.foot}Pivot`, by: sideOf(p.foot as Role, ctx) }),
    (p, from, k) => pivoted(from, p.foot === 'lead' ? leadOf(from) : (-leadOf(from) as SideSign),
      k)),
];

/** Every motion a scenario may name, by id. */
export const MOTIONS: Readonly<Record<string, MotionDef>> = Object.fromEntries([
  IDLE, absent, pushup, squat, lunge, jack, plank, armCircle, shadowboxSquare, guard, jab, cross,
  hook, uppercut, bodyHook, bodyUppercut, overhand, bodyJab, bodyCross, slip, weave, duck, block,
  parry, ...FEET,
].map((m) => [m.id, m]));

/** The guard posture of an athlete whose torso the active layers moved. */
export function posture(st: Stand, torso: Torso): { joints: JointMap; posture: Posture } {
  const head = torso.head;
  const yaw = (torso.sloppy ? 0 : (2 * st.left - 1) * STANCE_TURN) + torso.yaw;
  const y = yaw * RAD;
  const joints: JointMap = {
    [LM.nose]: add(v(0, -0.72, -0.08), head),
    [LM.lShoulder]: add(v(0.18 * Math.cos(y), -0.5, -0.18 * Math.sin(y)), head),
    [LM.rShoulder]: add(v(-0.18 * Math.cos(y), -0.5, 0.18 * Math.sin(y)), head),
    [LM.lHip]: v(0.1, 0, 0),
    [LM.rHip]: v(-0.1, 0, 0),
  };
  // The lead hand in front, the rear one by the chin; a switch of stance changes them over.
  const guardOf = (side: SideSign) => {
    const w = side > 0 ? st.left : 1 - st.left;
    const front = v(side * 0.1, -0.6, -0.3);
    const back = v(side * 0.07, -0.62, -0.14);
    return add(w === 1 ? front : w === 0 ? back : mix(back, front, w), head);
  };
  return {
    joints,
    posture: {
      shoulder: { 1: joints[LM.lShoulder]!, [-1]: joints[LM.rShoulder]! },
      guard: { 1: guardOf(1), [-1]: guardOf(-1) },
      sloppy: torso.sloppy,
    },
  };
}

/** Places both arms of a posture: the given wrist targets, else the guard. */
export function arms(
  ctx: MotionContext, joints: JointMap, p: Posture,
  wrists: Partial<Record<SideSign, [Vec, Vec]>>,
): void {
  for (const side of [1, -1] as const) {
    const [wrist, hint] = wrists[side] ?? [p.guard[side], out(side)];
    const e = elbow(ctx.arm, p.shoulder[side], wrist, hint);
    joints[SIDE_JOINTS[side].elbow] = e.elbow;
    joints[SIDE_JOINTS[side].wrist] = e.wrist;
  }
}

/**
 * Sets the legs of a guard, its hips already turned, on the feet of the stance. `follow`: the
 * knees lie between the hips and the feet, as the legs of an athlete who moves them do; an
 * athlete boxing on the spot keeps the knees under the hips, as the demo always had them.
 */
export function legs(joints: JointMap, st: Stand, follow: boolean): void {
  for (const side of [1, -1] as const) {
    const ids = SIDE_JOINTS[side];
    const hip = joints[ids.hip]!;
    const f = st.feet[side];
    const heel = spin(0, 0.06, f.h);
    const toe = spin(0, -0.14, f.h);
    joints[ids.knee] = follow ? v((hip.x + f.x) / 2, 0.45, (hip.z + f.z) / 2 - 0.04)
      : v(side * 0.1, 0.45, 0);
    joints[ids.ankle] = v(f.x, 0.88, f.z);
    joints[ids.heel] = v(f.x + heel.x, 0.94, f.z + heel.z);
    joints[ids.toe] = v(f.x + toe.x, 0.97, f.z + toe.z);
  }
}
