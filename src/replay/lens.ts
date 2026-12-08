import { ShadowboxAnalyzer } from '../analysis/shadowbox';
import { drillMoves, DRILLS, pose, type Drill, type Motion, type Move } from '../demo/synth';
import { createTsKernel } from '../kernel/index';
import { LANDMARK_COUNT, type Landmark, type PoseFrame } from '../vision/types';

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

const PUNCH = /^(jab|cross|overhand|body\w+)$|(Hook|Uppercut)$/;
export const isPunch = (m: Move): boolean => PUNCH.test(m);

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
export function noisy({ cm, lasts }: Noise, seed: number): (f: PoseFrame) => PoseFrame {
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
  /** Punches thrown, those read in their time, and punches read that nobody threw. */
  punches: number;
  read: number;
  falsePunches: number;
  /** The same for defence and footwork. */
  moves: number;
  readMoves: number;
  falseMoves: number;
}

/**
 * The synthetic athlete through the camera's path into the shadowbox analyser, scored against the
 * drill: `rest` holds the drill's guard still, and a motion that is no drill holds no punch.
 */
export function lensScore(
  motion: Motion, fps: number, noise: Noise, path: Path, seed = 1, rest = false,
): LensScore {
  const spec = motion in DRILLS ? DRILLS[motion as Drill] : null;
  const ms = spec ? spec.cycle * Math.ceil(LENS_MS / spec.cycle) : LENS_MS;
  const due = spec && !rest ? drillMoves(motion as Drill, 0, ms).map((m) => ({
    ...m, punch: isPunch(m.move), until: m.at + spec.moves.find((x) => x.move === m.move)!.dur,
  })) : [];
  const punches = due.filter((m) => m.punch).length;
  const out: LensScore = { seconds: ms / 1000, punches, read: 0, falsePunches: 0,
    moves: due.length - punches, readMoves: 0, falseMoves: 0 };
  const shake = noisy(noise, seed);
  const kernel = createTsKernel();
  const analyser = new ShadowboxAnalyzer();
  for (let i = 0; (i * 1000) / fps < ms; i++) {
    const t = (i * 1000) / fps;
    const seen = shake(pose(motion, rest ? REST_AT : t, t)!);
    const calm = kernel.smooth(seen);
    for (const e of analyser.update(calm, path === 'app' ? seen : calm)) {
      if (e.type !== 'punch' && e.type !== 'defence' && e.type !== 'footwork') continue;
      const punch = e.type === 'punch';
      const k = due.findIndex((m) => m.punch === punch && e.t >= m.at
        && e.t <= m.until + (punch ? PUNCH_LATE : MOVE_LATE));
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
    falsePunches: sum('falsePunches'), moves: sum('moves'), readMoves: sum('readMoves'),
    falseMoves: sum('falseMoves') };
}

const drills = Object.keys(DRILLS) as Drill[];
/** What the lens table measures: a name, its motions, and whether they stand still in guard. */
export const LENS_ROWS: ReadonlyArray<{ name: string; motions: Motion[]; rest?: boolean }> = [
  { name: 'facing the lens', motions: ['boxFrontal'] },
  { name: 'orthodox', motions: ['boxOrthodox'] },
  { name: 'southpaw', motions: ['boxSouthpaw'] },
  { name: 'body shots', motions: ['bodyShots', 'bodyStraights'] },
  { name: 'combinations', motions: ['combos', 'combosMore'] },
  { name: 'slow, bent punches', motions: ['sloppy'] },
  { name: 'defence', motions: ['slips', 'rolls', 'ducks', 'blocks', 'parries'] },
  { name: 'footwork', motions: drills.filter((d) => DRILLS[d].feet) },
  { name: 'guard at rest', motions: ['boxOrthodox', 'boxFrontal'], rest: true },
  { name: 'arm circles', motions: ['circlesForward', 'circlesBackward', 'circlesSide',
    'circlesAlternate', 'circlesFlat'] },
];
