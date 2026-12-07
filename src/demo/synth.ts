import {
  absent, angleStep, armCircle, block, bodyCross, bodyHook, bodyJab, bodyUppercut, circle,
  compile, cross, defineScenario, delay, duck, guard, hook, idle, jab, jack, legacyObserver,
  loop, lunge, motion, observe, OBSERVER_DEFAULTS, overhand, parallel, parry, pendulum, pivot,
  plank, pushup, sample, sequence, shuffle, slip, squat, step, switchStance, toPoseFrame,
  transform, uppercut, weave, type CompiledScenario, type MotionNode, type ObserverSpec,
} from '../athlete';
import type { Exercise, PoseFrame } from '../vision/types';

export {
  CIRCLE_MS, COMBO_MS, JACK_MS, LUNGE_MS, PUSHUP_MS, SQUAT_MS,
} from '../athlete/motions';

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
  | 'pendulumCross';

export interface Segment {
  motion: Motion;
  ms: number;
}

/** A faulty plank breaks its line for the first half of every PLANK_CYCLE_MS. */
export const PLANK_CYCLE_MS = 4000;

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
    { motion: 'bodyStraights', ms: 4800 }, { motion: 'combosMore', ms: 6000 },
  ],
  footwork: [
    { motion: 'steps', ms: 6000 }, { motion: 'lateral', ms: 6000 },
    { motion: 'pivots', ms: 8000 }, { motion: 'checkHooks', ms: 6000 },
    { motion: 'switches', ms: 6000 }, { motion: 'shuffles', ms: 6000 },
    { motion: 'pendulums', ms: 3000 }, { motion: 'angles', ms: 6000 },
    { motion: 'circling', ms: 6000 }, { motion: 'combosFootwork', ms: 8000 },
  ],
  pushups: [{ motion: 'idle', ms: 1000 }, { motion: 'pushups', ms: 20000 }],
  circles: [{ motion: 'idle', ms: 1000 }, { motion: 'circlesForward', ms: 20000 }],
  shadowbox: [{ motion: 'idle', ms: 1000 }, { motion: 'shadowbox', ms: 20000 }],
  squats: [{ motion: 'idle', ms: 1000 }, { motion: 'squats', ms: 20000 }],
  lunges: [{ motion: 'idle', ms: 1000 }, { motion: 'lunges', ms: 19200 }],
  jacks: [{ motion: 'idle', ms: 1000 }, { motion: 'jacks', ms: 20000 }],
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
 * How far the athlete of a drill has travelled in the room at `local` ms (m: x to the athlete's
 * left, z away from the camera). The world landmarks are centred on the hips, so they never
 * show it: a 3D view adds it to place the body.
 */
export const travelAt = (motion: Motion, local: number): { x: number; z: number } =>
  sample(unit(motion).compiled, local).travel;

/**
 * What a person labelling `ms` of a motion would count: the reps and circles it completes, and
 * the punches it throws (a punch counts half way along its path, out and back), or the whole
 * seconds of a plank held in line. It is the truth of the demo athlete's trace labels
 * (src/replay/demo.ts), read from the engine's actions.
 */
export function truthCount(motion: Motion, ms: number): { exercise: Exercise | null;
  count: number } {
  if (motion in DRILLS) throw new Error(`no labelled truth for the drill ${motion}`);
  const node = BODY[motion as Exclude<Motion, Drill>].node;
  const exercise = unit(motion).compiled.actions[0]?.exercise ?? null;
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

/** Lunges in one form, the legs taking turns in front. */
const lunges = (form: string): MotionNode =>
  sequence(lunge({ front: 'left', form }), lunge({ front: 'right', form }));
const brokenPlank = (hips: string): MotionNode =>
  sequence(plank(PLANK_CYCLE_MS / 2, { hips }), plank(PLANK_CYCLE_MS / 2));

const BODY: Record<Exclude<Motion, Drill>, Unit> = {
  absent: { node: absent(1000) },
  idle: { node: idle(1000) },
  pushups: { node: pushup() },
  pushupsSag: { node: pushup({ hips: 'sag' }) },
  pushupsShallow: { node: pushup({ depth: 'shallow' }) },
  squats: { node: squat() },
  squatsShallow: { node: squat({ depth: 'shallow' }) },
  lunges: { node: lunges('clean') },
  lungesShallow: { node: lunges('shallow') },
  lungesKneeForward: { node: lunges('kneeForward') },
  // A caving knee is seen facing the camera only: the athlete turns to step towards it.
  lungesValgus: { node: transform({ yaw: 90 }, lunges('valgus')) },
  lungesLean: { node: lunges('lean') },
  jacks: { node: jack() },
  jacksLowArms: { node: jack({ form: 'lowArms' }) },
  jacksNarrow: { node: jack({ form: 'narrow' }) },
  plank: { node: plank(1000) },
  plankHigh: { node: plank(1000, { arms: 'straight' }) },
  plankSag: { node: brokenPlank('sag') },
  plankPike: { node: brokenPlank('pike') },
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
  bodyJab: (ms) => bodyJab({ ms }),
  bodyCross: (ms) => bodyCross({ ms }),
  stepForward: (ms) => step({ ms, to: 'forward' }),
  stepBack: (ms) => step({ ms, to: 'back' }),
  stepLeft: (ms) => step({ ms, to: 'left' }),
  stepRight: (ms) => step({ ms, to: 'right' }),
  shuffle: (ms) => shuffle({ ms, to: 'forward' }),
  shuffleBack: (ms) => shuffle({ ms, to: 'back' }),
  pendulum: (ms) => pendulum({ ms }),
  switchStance: (ms) => switchStance({ ms }),
  angleStep: (ms) => angleStep({ ms, to: 'in' }),
  angleStepBack: (ms) => angleStep({ ms, to: 'out' }),
  circling: (ms) => circle({ ms, to: 'left' }),
  circlingBack: (ms) => circle({ ms, to: 'right' }),
  leadPivot: (ms) => pivot({ ms, foot: 'lead' }),
  rearPivot: (ms) => pivot({ ms, foot: 'rear' }),
  checkPivot: (ms) => pivot({ ms, foot: 'lead' }),
};

const movesFeet = (n: MotionNode): boolean => n.op === 'motion' && n.id.startsWith('footwork/');

/**
 * A drill as one cycle of the engine's motion tree: its moves in order, the guard held between
 * them. Between two weaves the head rests where the last one left it. A step may set off during
 * a punch (or a punch during a step); no other two moves overlap.
 */
export function drillNode(d: DrillSpec): MotionNode {
  const form = d.sloppy ? 'sloppy' : 'clean';
  const moves = [...d.moves].sort((a, b) => a.at - b.at);
  let lean = moves.some((m) => m.move.startsWith('weave')) ? 'lead' : 'none';
  const parts: MotionNode[] = [];
  let from = 0;
  let at = 0;
  for (const m of moves) {
    const node = MOVE[m.move](m.dur, form);
    if (m.at < at) {
      const last = parts.pop()!;
      if (last.op !== 'motion' || movesFeet(last) === movesFeet(node)) {
        throw new Error(`the drill's ${m.move} at ${m.at} ms overlaps the move before`);
      }
      parts.push(parallel(last, m.at > from ? sequence(delay(m.at - from), node) : node));
    } else {
      if (m.at > at) parts.push(guard(m.at - at, { form, lean }));
      parts.push(node);
      from = m.at;
    }
    if (m.move === 'weave') lean = 'rear';
    if (m.move === 'weaveBack') lean = 'lead';
    at = Math.max(at, m.at + m.dur);
  }
  if (d.cycle > at) parts.push(guard(d.cycle - at, { form, lean }));
  return sequence(...parts);
}

/** How far the synthetic camera stands from a drill with footwork (m). */
export const CAMERA_DISTANCE = 2.5;

const drillUnit = (d: DrillSpec): Unit => ({ node: drillNode(d), stance: d.stance, observer: {
  ...(d.depth === undefined ? {} : { depth: d.depth }),
  ...(d.feet ? { camera: { ...OBSERVER_DEFAULTS.camera, distance: CAMERA_DISTANCE } } : {}),
} });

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
