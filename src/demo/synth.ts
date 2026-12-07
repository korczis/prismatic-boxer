import {
  absent, armCircle, block, bodyHook, bodyUppercut, compile, cross, defineScenario, duck, guard,
  hook, idle, jab, legacyObserver, loop, motion, MOTIONS, observe, overhand, parry, pushup,
  sample, sequence, slip, squat, toPoseFrame, uppercut, weave, type CompiledScenario, type MotionNode,
  type ObserverSpec,
} from '../athlete';
import type { Exercise, PoseFrame } from '../vision/types';

export { CIRCLE_MS, COMBO_MS, PUSHUP_MS, SQUAT_MS } from '../athlete/motions';

/**
 * The demo athlete, by the names the app has always used. A thin facade: every pose comes from
 * the Synthetic Athlete Engine (src/athlete, docs/athlete.md), each motion here being one
 * scenario of it seen by the observer the demo always had. It drives the demo (training without
 * a camera) and the tests, so both exercise the very code a camera feeds.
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
  | Drill;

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
  | 'sloppy';

export interface Segment {
  motion: Motion;
  ms: number;
}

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
  techniques: [
    { motion: 'boxOrthodox', ms: 9000 }, { motion: 'combos', ms: 6000 },
    { motion: 'bodyShots', ms: 5200 }, { motion: 'overhand', ms: 4800 },
    { motion: 'slips', ms: 4800 }, { motion: 'rolls', ms: 4800 }, { motion: 'ducks', ms: 4000 },
    { motion: 'blocks', ms: 4000 }, { motion: 'parries', ms: 3000 },
  ],
  pushups: [{ motion: 'idle', ms: 1000 }, { motion: 'pushups', ms: 20000 }],
  circles: [{ motion: 'idle', ms: 1000 }, { motion: 'circlesForward', ms: 20000 }],
  shadowbox: [{ motion: 'idle', ms: 1000 }, { motion: 'shadowbox', ms: 20000 }],
  squats: [{ motion: 'idle', ms: 1000 }, { motion: 'squats', ms: 20000 }],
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
  const m = unit(motion);
  return toPoseFrame(observe(sample(m.compiled, local), m.observer, 0, t));
}

/**
 * What a person labelling `ms` of a motion would count: the reps and circles it completes, and
 * the punches it throws (a punch counts half way along its path, out and back). It is the truth
 * of the demo athlete's trace labels (src/replay/demo.ts), read from the engine's actions.
 */
export function truthCount(motion: Motion, ms: number): { exercise: Exercise | null;
  count: number } {
  if (motion in DRILLS) throw new Error(`no labelled truth for the drill ${motion}`);
  const node = BODY[motion as Exclude<Motion, Drill>].node;
  const exercise = node.op === 'motion' ? MOTIONS[node.id].exercise : null;
  if (ms <= 0) return { exercise, count: 0 };
  const c = compile(defineScenario({ motion: loop(ms, node) }));
  return { exercise, count: c.actions.filter((a) => a.countAt !== null).length };
}

// ---- the motions as scenarios -----------------------------------------------------------------

interface Unit {
  node: MotionNode;
  stance?: 'orthodox' | 'southpaw';
  /** What the observer changes for this motion: a camera facing the athlete squeezes depth. */
  observer?: Partial<ObserverSpec>;
}

const BODY: Record<Exclude<Motion, Drill>, Unit> = {
  absent: { node: absent(1000) },
  idle: { node: idle(1000) },
  pushups: { node: pushup() },
  pushupsSag: { node: pushup({ hips: 'sag' }) },
  pushupsShallow: { node: pushup({ depth: 'shallow' }) },
  squats: { node: squat() },
  squatsShallow: { node: squat({ depth: 'shallow' }) },
  circlesForward: { node: armCircle() },
  circlesBackward: { node: armCircle({ direction: 'backward' }) },
  circlesBent: { node: armCircle({ style: 'bent' }) },
  circlesSide: { node: armCircle({ style: 'side' }) },
  circlesAlternate: { node: armCircle({ style: 'alternate' }) },
  // A phone camera sees depth poorly: the pose model's z of a forward circle comes back
  // squeezed to a fraction of the truth.
  circlesFlat: { node: armCircle(), observer: { depth: 0.3 } },
  shadowbox: { node: motion('demo/shadowbox') },
  shadowboxGuardDown: { node: motion('demo/shadowbox', { guard: 'down' }) },
};

const units = new Map<Motion, { compiled: CompiledScenario; observer: ObserverSpec }>();

function unit(m: Motion): { compiled: CompiledScenario; observer: ObserverSpec } {
  let u = units.get(m);
  if (!u) {
    const spec: Unit = m in DRILLS ? drillUnit(DRILLS[m as Drill])
      : BODY[m as Exclude<Motion, Drill>];
    u = {
      compiled: compile(defineScenario({ id: m, motion: spec.node, loop: true,
        athlete: { stance: spec.stance ?? 'orthodox' } })),
      observer: legacyObserver(spec.observer),
    };
    units.set(m, u);
  }
  return u;
}

// ---- drills -------------------------------------------------------------------------------

/** One move of a drill: a punch of the lead or rear hand, a head movement, a block or parry. */
export type Move =
  | 'jab' | 'cross' | 'leadHook' | 'rearHook' | 'leadUppercut' | 'rearUppercut'
  | 'leadBodyHook' | 'rearBodyUppercut' | 'overhand'
  | 'slip' | 'slipRear' | 'weave' | 'weaveBack' | 'duck' | 'block' | 'parry';

export interface DrillSpec {
  stance: 'orthodox' | 'southpaw';
  /** Length of one repetition of the drill (ms). */
  cycle: number;
  moves: Array<{ at: number; move: Move; dur: number }>;
  /** Poor form on purpose: square shoulders, slow hands, the other hand dropped, arm bent. */
  sloppy?: boolean;
  /** Share of the true depth the pose model returns: facing a laptop, punches go at the lens. */
  depth?: number;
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
};

/** Each move as the engine's motion, for `ms` and in a form. */
const MOVE: Record<Move, (ms: number, form: string) => MotionNode> = {
  jab: (ms, form) => jab({ ms, form }),
  cross: (ms, form) => cross({ ms, form }),
  leadHook: (ms) => hook({ ms, hand: 'lead' }),
  rearHook: (ms) => hook({ ms, hand: 'rear' }),
  leadUppercut: (ms) => uppercut({ ms, hand: 'lead' }),
  rearUppercut: (ms) => uppercut({ ms, hand: 'rear' }),
  leadBodyHook: (ms) => bodyHook({ ms, hand: 'lead' }),
  rearBodyUppercut: (ms) => bodyUppercut({ ms, hand: 'rear' }),
  overhand: (ms) => overhand({ ms, hand: 'rear' }),
  slip: (ms) => slip({ ms, toward: 'lead' }),
  slipRear: (ms) => slip({ ms, toward: 'rear' }),
  weave: (ms) => weave({ ms, toward: 'rear' }),
  weaveBack: (ms) => weave({ ms, toward: 'lead' }),
  duck: (ms) => duck({ ms }),
  block: (ms) => block({ ms }),
  parry: (ms) => parry({ ms, hand: 'lead' }),
};

/**
 * A drill as one cycle of the engine's motion tree: its moves in order, the guard held between
 * them. Between two weaves the head rests where the last one left it.
 */
export function drillNode(d: DrillSpec): MotionNode {
  const form = d.sloppy ? 'sloppy' : 'clean';
  const moves = [...d.moves].sort((a, b) => a.at - b.at);
  let lean = moves.some((m) => m.move.startsWith('weave')) ? 'lead' : 'none';
  const parts: MotionNode[] = [];
  let at = 0;
  for (const m of moves) {
    if (m.at < at) throw new Error(`the drill's ${m.move} at ${m.at} ms overlaps the move before`);
    if (m.at > at) parts.push(guard(m.at - at, { form, lean }));
    parts.push(MOVE[m.move](m.dur, form));
    if (m.move === 'weave') lean = 'rear';
    if (m.move === 'weaveBack') lean = 'lead';
    at = m.at + m.dur;
  }
  if (d.cycle > at) parts.push(guard(d.cycle - at, { form, lean }));
  return sequence(...parts);
}

const drillUnit = (d: DrillSpec): Unit => ({ node: drillNode(d), stance: d.stance,
  ...(d.depth === undefined ? {} : { observer: { depth: d.depth } }) });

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
