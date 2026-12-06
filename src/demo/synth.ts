import { add, dot, norm, scale, sub, unit, type Vec } from '../analysis/geometry';
import { LANDMARK_COUNT, LM, type Landmark, type PoseFrame } from '../vision/types';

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
  | 'circlesForward'
  | 'circlesBackward'
  | 'circlesBent'
  | 'circlesSide'
  | 'circlesAlternate'
  | 'circlesFlat'
  | 'shadowbox'
  | 'shadowboxGuardDown';

export interface Segment {
  motion: Motion;
  ms: number;
}

const UPPER = 0.28;
const FORE = 0.27;
const REACH = UPPER + FORE;

/** The demo programme: each exercise once, with pauses the coach should notice. */
export const DEMO: Segment[] = [
  { motion: 'idle', ms: 2000 },
  { motion: 'pushups', ms: 12000 },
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
  pushups: [{ motion: 'idle', ms: 1000 }, { motion: 'pushups', ms: 20000 }],
  circles: [{ motion: 'idle', ms: 1000 }, { motion: 'circlesForward', ms: 20000 }],
  shadowbox: [{ motion: 'idle', ms: 1000 }, { motion: 'shadowbox', ms: 20000 }],
  faults: [
    { motion: 'pushupsSag', ms: 9000 },
    { motion: 'idle', ms: 7000 },
    { motion: 'shadowboxGuardDown', ms: 9000 },
    { motion: 'idle', ms: 10000 },
  ],
};

export const programmeLength = (p: Segment[]): number => p.reduce((s, x) => s + x.ms, 0);

/** The pose at time t (ms) of a looping programme. */
export function programmeAt(p: Segment[], t: number): PoseFrame | null {
  const local = t % programmeLength(p);
  let end = 0;
  const seg = p.find((x) => (end += x.ms) > local)!;
  return pose(seg.motion, local - (end - seg.ms), t);
}

/** The pose of one motion at its local time `local`, stamped with `t`. */
export function pose(motion: Motion, local: number, t: number = local): PoseFrame | null {
  if (motion === 'absent') return null;
  const j = motion.startsWith('pushups') ? plank(motion, local) : standing(motion, local);
  return frame(j, t);
}

type Joints = Partial<Record<number, Vec>> & { vis?: Partial<Record<number, number>> };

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
    const th = 2 * Math.PI * (t / 1000);
    return [add(s, v(side * Math.sin(th) * REACH, Math.cos(th) * REACH, 0)), v(0, 0, -1)];
  }
  if (motion.startsWith('circles')) {
    const dir = motion === 'circlesBackward' ? -1 : 1;
    // Alternating arms: the right arm half a circle behind the left.
    const lag = motion === 'circlesAlternate' && side < 0 ? Math.PI : 0;
    const th = dir * 2 * Math.PI * (t / 1000) + lag;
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
  const cycle = t % 3000;
  // A combination every 3 s: left jab, right cross, left hook, right uppercut.
  const punch = (start: number, dur: number) => (cycle >= start && cycle < start + dur
    ? (cycle - start) / dur
    : null);
  if (side === 1) {
    const jab = punch(0, 300);
    if (jab !== null) return [mix(guard, straight(s, side), Math.sin(Math.PI * jab)), out];
    const hook = punch(1100, 450);
    if (hook !== null) return [hookPath(s, side, guard, hook), v(side * 0.2, 0.5, 0.2)];
  } else {
    const cross = punch(500, 300);
    if (cross !== null) return [mix(guard, straight(s, side), Math.sin(Math.PI * cross)), out];
    const upper = punch(1700, 400);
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

function plank(motion: Motion, t: number): Joints {
  const floor = 0.3;
  const up = 0.545;
  const down = motion === 'pushupsShallow' ? 0.45 : 0.2;
  const h = down + (up - down) * (0.5 + 0.5 * Math.cos((2 * Math.PI * t) / 2000));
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
    image.push({ x: 0.5 + w.x * 0.45, y: 0.52 + w.y * 0.45, z: w.z, visibility });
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
