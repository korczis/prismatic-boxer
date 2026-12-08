import type { Side } from '../analysis/body';
import { ShadowboxAnalyzer } from '../analysis/shadowbox';
import type { PunchKind } from '../analysis/techniques';
import {
  drillMoves, DRILLS, pose, type Drill, type DrillSpec, type Motion, type Move,
} from '../demo/synth';
import { createTsKernel } from '../kernel/index';
import { LANDMARK_COUNT, LM, type Landmark, type PoseFrame } from '../vision/types';

/** Landmark noise: its standard deviation (cm) on every axis, and for how long (ms) an error
 *  lasts; 0 draws every frame anew (white noise). */
export interface Noise {
  cm: number;
  lasts: number;
}

/** What the shadowbox analyser reads: the filtered pose alone, or, as the app does, the punches
 *  before the filter and the rest after it. */
export type Path = 'filtered' | 'app';

/** The pictured athlete's metre in image units (src/demo/synth.ts). */
const IMAGE_SCALE = 0.45;
/** How long (ms) after its move ended a punch, and a defence or step, may still be read. */
const PUNCH_LATE = 150;
const MOVE_LATE = 900;
/** A drill runs whole cycles for at least this long (ms). */
export const LENS_MS = 12000;
/** A moment (ms) of every boxing drill of three seconds in which the athlete stands in guard. */
const REST_AT = 2600;

/** Poses of a moment (ms) that the pose model might return, with its error already in them. */
export type Shake = (f: PoseFrame) => PoseFrame;

/** Half a step of the walk (ms), and how far (degrees) the arms swing with it. */
const WALK_MS = 550;
const JOG_MS = 350;
const ARM_SWING = 30;

/**
 * Walking on the spot towards the camera, or jogging with the elbows bent at a right angle: the
 * arms swing from the shoulders against the legs. Nobody throws a punch in it.
 */
export function walk(t: number, jog: boolean): PoseFrame {
  const f = pose('idle', t, t)!;
  const beat = Math.sin((Math.PI * t) / (jog ? JOG_MS : WALK_MS));
  const put = (joint: number, from: number, length: number, angle: number) => {
    const a = (angle * Math.PI) / 180;
    const [w, i] = [f.world[from], f.image[from]];
    const [dy, dz] = [Math.cos(a) * length, -Math.sin(a) * length];
    f.world[joint] = { ...f.world[joint], x: w.x, y: w.y + dy, z: w.z + dz };
    f.image[joint] = { ...f.image[joint], x: i.x, y: i.y + dy * IMAGE_SCALE, z: w.z + dz };
  };
  for (const [side, shoulder, elbow, wrist, hip, knee, ankle] of [
    [1, LM.lShoulder, LM.lElbow, LM.lWrist, LM.lHip, LM.lKnee, LM.lAnkle],
    [-1, LM.rShoulder, LM.rElbow, LM.rWrist, LM.rHip, LM.rKnee, LM.rAnkle],
  ]) {
    const arm = side * beat * ARM_SWING;
    put(elbow, shoulder, 0.28, arm);
    put(wrist, elbow, 0.26, arm + (jog ? 90 : 15));
    const lift = Math.max(0, -side * beat) * 40;
    put(knee, hip, 0.45, lift);
    put(ankle, knee, 0.43, -lift / 2);
  }
  return f;
}

/** The same body seen from its left side, with the share of the depth the pose model returns. */
export function sideOn(f: PoseFrame, depth = 1): PoseFrame {
  const world = f.world.map((l) => ({ ...l, x: l.z, z: -l.x * depth }));
  return { t: f.t, world,
    image: f.image.map((l, i) => ({ ...l, x: 0.5 + world[i].x * IMAGE_SCALE, z: world[i].z })) };
}

const PUNCH = /^(jab|cross|overhand|body\w+)$|(Hook|Uppercut)$/;
export const isPunch = (m: Move): boolean => PUNCH.test(m);

/** The hand that throws a drill's move: its stance names it, until the feet switch. */
function handOf(spec: DrillSpec, { at, move }: DrillSpec['moves'][number]): Side {
  const switches = spec.moves.filter((m) => m.move === 'switchStance' && m.at < at).length;
  const leftLeads = (spec.stance === 'orthodox') === (switches % 2 === 0);
  return leftLeads === /^(jab|lead|bodyJab)/.test(move) ? 'left' : 'right';
}

/** The technique a drill's punch is. */
export function kindOf(move: Move): PunchKind {
  if (move === 'overhand') return 'overhand';
  if (move === 'jab' || move === 'cross') return 'straight';
  if (move === 'bodyJab' || move === 'bodyCross') return 'bodyStraight';
  const name = move.replace(/^(lead|rear)/, '');
  return `${name[0].toLowerCase()}${name.slice(1)}` as PunchKind;
}

/** A repeatable source of numbers in [0, 1) (mulberry32). */
function random(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** Adds Gaussian noise to the poses it is given, in order; the same seed gives the same noise. */
export function noisy({ cm, lasts }: Noise, seed: number): Shake {
  const next = random(seed);
  const gauss = () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next());
  const error = new Float64Array(LANDMARK_COUNT * 3);
  let last = -Infinity;
  return (f) => {
    const keep = lasts > 0 ? Math.exp((last - f.t) / lasts) : 0;
    last = f.t;
    for (let i = 0; i < error.length; i++) {
      error[i] = keep * error[i] + Math.sqrt(1 - keep * keep) * gauss();
    }
    const move = (ls: Landmark[], k: number) => ls.map((l, i) => ({
      ...l, x: l.x + error[i * 3] * k, y: l.y + error[i * 3 + 1] * k, z: l.z + error[i * 3 + 2] * k,
    }));
    const metres = cm / 100;
    return { t: f.t, world: move(f.world, metres), image: move(f.image, metres * IMAGE_SCALE) };
  };
}

export interface LensScore {
  seconds: number;
  /** Punches thrown, those read in their time from the hand that threw them (whatever technique
   *  it was read as), and punches read that nobody threw. */
  punches: number;
  read: number;
  /** Those of the read punches that were also read as the technique they are. */
  named: number;
  falsePunches: number;
  /** The same for defence and footwork. */
  moves: number;
  readMoves: number;
  falseMoves: number;
}

/** A row of the lens table: motions scored together, drills against their moves, the rest against
 *  no punch at all. */
export interface LensRow {
  name: string;
  motions: Array<Motion | 'walk' | 'jog'>;
  view?: (f: PoseFrame) => PoseFrame;
  /** Holds each drill's guard still: nothing is thrown. */
  rest?: boolean;
}

const poseOf = (motion: LensRow['motions'][number], at: number, t: number): PoseFrame =>
  (motion === 'walk' || motion === 'jog' ? walk(t, motion === 'jog') : pose(motion, at, t)!);

/** One motion of a row through the camera's path into the shadowbox analyser, scored. */
export function lensScore(
  { view = (f) => f, rest = false }: Pick<LensRow, 'view' | 'rest'>,
  motion: LensRow['motions'][number], fps: number, shake: Shake, path: Path,
): LensScore {
  const spec = motion in DRILLS ? DRILLS[motion as Drill] : null;
  const ms = spec ? spec.cycle * Math.ceil(LENS_MS / spec.cycle) : LENS_MS;
  const due = spec && !rest ? drillMoves(motion as Drill, 0, ms).map(({ at }, i) => {
    const m = spec.moves[i % spec.moves.length];
    return { at, until: at + m.dur, punch: isPunch(m.move), hand: handOf(spec, m),
      move: m.move };
  }) : [];
  const punches = due.filter((m) => m.punch).length;
  const out: LensScore = { seconds: ms / 1000, punches, read: 0, named: 0, falsePunches: 0,
    moves: due.length - punches, readMoves: 0, falseMoves: 0 };
  const kernel = createTsKernel();
  const analyser = new ShadowboxAnalyzer();
  for (let i = 0; (i * 1000) / fps < ms; i++) {
    const t = (i * 1000) / fps;
    const seen = shake(view(poseOf(motion, rest ? REST_AT : t, t)));
    const calm = kernel.smooth(seen);
    for (const e of analyser.update(calm, path === 'app' ? seen : calm)) {
      if (e.type !== 'punch' && e.type !== 'defence' && e.type !== 'footwork') continue;
      const punch = e.type === 'punch';
      const k = due.findIndex((m) => m.punch === punch && e.t >= m.at
        && (e.type !== 'punch' || e.hand === m.hand)
        && e.t <= m.until + (punch ? PUNCH_LATE : MOVE_LATE));
      if (punch && k >= 0 && kindOf(due[k].move) === e.kind) out.named++;
      if (k >= 0) due.splice(k, 1);
      out[punch ? (k >= 0 ? 'read' : 'falsePunches') : k >= 0 ? 'readMoves' : 'falseMoves']++;
    }
  }
  return out;
}

/** Several drills and seeds as one score. */
export function lensSum(scores: LensScore[]): LensScore {
  const sum = (k: keyof LensScore) => scores.reduce((n, s) => n + s[k], 0);
  return { seconds: sum('seconds'), punches: sum('punches'), read: sum('read'),
    named: sum('named'), falsePunches: sum('falsePunches'),
    moves: sum('moves'), readMoves: sum('readMoves'),
    falseMoves: sum('falseMoves') };
}

export const LENS_ROWS: readonly LensRow[] = [
  { name: 'facing the lens', motions: ['boxFrontal'] },
  { name: 'orthodox', motions: ['boxOrthodox'] },
  { name: 'southpaw', motions: ['boxSouthpaw'] },
  { name: 'side on', motions: ['boxOrthodox'], view: (f) => sideOn(f) },
  { name: 'side on, flat', motions: ['boxOrthodox'], view: (f) => sideOn(f, 0.3) },
  { name: 'body shots', motions: ['bodyShots', 'bodyStraights'] },
  { name: 'combinations', motions: ['combos', 'combosMore'] },
  { name: 'same hand twice', motions: ['doubles'] },
  { name: 'slow, bent punches', motions: ['sloppy'] },
  { name: 'slips, rolls, ducks', motions: ['slips', 'rolls', 'ducks'] },
  { name: 'blocks', motions: ['blocks'] },
  { name: 'parries', motions: ['parries'] },
  { name: 'footwork', motions: ['steps', 'pivots', 'stepCombos'] },
  { name: 'guard at rest', motions: ['boxOrthodox', 'boxFrontal'], rest: true },
  { name: 'arm circles', motions: ['circlesForward', 'circlesBackward', 'circlesSide',
    'circlesAlternate', 'circlesBent', 'circlesFlat'] },
  { name: 'squats', motions: ['squats', 'squatsShallow'] },
  { name: 'push-ups', motions: ['pushups', 'pushupsSag', 'pushupsShallow'] },
  { name: 'walking', motions: ['walk'] },
  { name: 'walking, side on', motions: ['walk'], view: (f) => sideOn(f) },
  { name: 'jogging', motions: ['jog'] },
  { name: 'jogging, side on', motions: ['jog'], view: (f) => sideOn(f) },
];
