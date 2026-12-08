import { Coach, type Fault, type SessionSummary } from '../analysis/coach';
import { QualityGate } from '../analysis/gate';
import { pose, truthCount, type Motion, type Segment } from '../demo/synth';
import { createTsKernel } from '../kernel/index';
import { EXERCISES, type Exercise, type PoseFrame } from '../vision/types';
import { DEMO_FPS, RECORDINGS } from './demo';
import { score } from './score';
import { TRACE_FORMAT, type TraceLabel } from './trace';

/** The pose rates (a second) the corpus is replayed at; the rate limits are among them. */
export const RATES = [1, 1.5, 2, 5, 8, 10, 12, 15, 30] as const;
/** How fast the athlete moves: as a share of the recordings' own pace. */
export const PACES = { slow: 0.5, normal: 1, fast: 1.5 } as const;
export type Pace = keyof typeof PACES;
/** Where in the first interval (share of it) the thinned camera starts: a rep may fall between
 *  two pictures or on one. */
const PHASES = [0, 0.2, 0.4, 0.6, 0.8];
const GRID_MS = 1000 / DEMO_FPS;

/** A recording at another pace: rests keep their length, the movement its count. */
interface Paced {
  at(t: number): PoseFrame | null;
  labels: TraceLabel[];
  end: number;
}

export function paced(programme: readonly Segment[], pace: number): Paced {
  const labels: TraceLabel[] = [];
  const parts: Array<Segment & { from: number; rate: number }> = [];
  let end = 0;
  for (const s of programme) {
    const truth = truthCount(s.motion, s.ms);
    const rate = truth.exercise === null ? 1 : pace;
    const ms = s.ms / rate;
    // A plank counts its seconds, so a hold played slower holds more of them.
    const count = truth.exercise === 'plank' ? Math.floor(ms / 1000) : truth.count;
    labels.push({ exercise: truth.exercise, count, from: end, to: end + ms });
    parts.push({ ...s, from: end, ms, rate });
    end += ms;
  }
  return {
    labels,
    end,
    at: (t) => {
      const p = parts.findLast((x) => x.from <= t)!;
      return pose(p.motion, (t - p.from) * p.rate, t);
    },
  };
}

export interface Seen {
  sessions: SessionSummary[];
  /** Every cue, with its time. */
  cues: Array<{ t: number; fault: Fault }>;
}

/** The times (ms) of the pictures a device keeps of a 30-a-second camera at `fps`. */
export function thinned(end: number, fps: number, phase = 0): number[] {
  const out: number[] = [];
  for (let t = (phase * 1000) / fps; t < end; t += 1000 / fps) {
    const g = Math.round(t / GRID_MS) * GRID_MS;
    if (g !== out.at(-1) && g < end) out.push(g);
  }
  return out;
}

/** Runs frames through an automatic coach on the camera's path: the filter for everything but
 *  the punches. */
export function watch(times: readonly number[], at: Paced['at'], coach: Coach): Seen {
  const kernel = createTsKernel();
  const seen: Seen = { sessions: [], cues: [] };
  const take = (events: ReturnType<Coach['update']>) => {
    for (const e of events) {
      if (e.type === 'end') seen.sessions.push(e.summary);
      if (e.type === 'fault') seen.cues.push({ t: e.t, fault: e.fault });
    }
  };
  for (const t of times) {
    const raw = at(t);
    take(coach.update(raw && kernel.smooth(raw), t, raw));
  }
  take(coach.stop(times.at(-1)!));
  return seen;
}

export interface RateCell {
  /** Share of the labelled reps, circles, punches or seconds counted. */
  recall: number;
  /** Cues for a fault the movement does not have, over all starts. */
  falseCues: number;
}

/** The faults a coach that knows the exercise names in a movement at full rate: the true ones. */
const faultCache = new Map<string, Set<Fault>>();
function faultsOf(exercise: Exercise, motion: Motion, ms: number, pace: number): Set<Fault> {
  const key = `${motion} ${ms} ${pace}`;
  const known = faultCache.get(key);
  if (known) return known;
  const coach = new Coach(exercise, {}, new QualityGate(false));
  coach.begin(0);
  const at = (t: number) => pose(motion, t * pace, t);
  const faults = new Set(watch(thinned(ms / pace, DEMO_FPS), at, coach).cues.map((c) => c.fault));
  faultCache.set(key, faults);
  return faults;
}

/**
 * What each exercise keeps of its reps, and which cues are invented, at a pose rate and a pace:
 * the whole corpus, up to five starts each, without the rate limits, which are set from it.
 */
export function measureRate(fps: number, pace: Pace): Record<Exercise, RateCell> {
  const sum = Object.fromEntries(EXERCISES.map((ex) =>
    [ex, { labelled: 0, matched: 0, falseCues: 0 }]));
  for (const [name, programme] of Object.entries(RECORDINGS)) {
    const p = paced(programme, PACES[pace]);
    const real = programme.map((s, i) => {
      const ex = p.labels[i].exercise;
      return ex ? faultsOf(ex, s.motion, s.ms, PACES[pace]) : new Set<Fault>();
    });
    // At a high rate several starts give the same pictures.
    const starts = new Map(PHASES.map((phase) => thinned(p.end, fps, phase))
      .map((times) => [times.join(), times]));
    for (const times of starts.values()) {
      const seen = watch(times, p.at,
        new Coach(null, {}, new QualityGate(false)));
      const report = score({ format: TRACE_FORMAT, source: 'synthetic', name, fps, joints: [],
        labels: p.labels, frames: [] }, seen.sessions.map((s) => ({ exercise: s.exercise,
        from: s.startT, to: s.startT + s.durationMs, count: s.count })));
      for (const ex of EXERCISES) {
        sum[ex].labelled += report.byExercise[ex].labelled;
        sum[ex].matched += report.byExercise[ex].matched;
      }
      // A cue belongs to the movement it was given in; one in a rest, to the movement before.
      for (const c of seen.cues) {
        let i = p.labels.findLastIndex((l) => l.from <= c.t);
        if (p.labels[i].exercise === null) i--;
        if (!real[i].has(c.fault)) sum[p.labels[i].exercise!].falseCues++;
      }
    }
  }
  return Object.fromEntries(EXERCISES.map((ex) => [ex, {
    recall: sum[ex].matched / sum[ex].labelled, falseCues: sum[ex].falseCues,
  }])) as Record<Exercise, RateCell>;
}

/** What a limit must keep: this share of the reps at it, at a normal or a slow pace. */
export const KEPT = 0.75;
/** What the rate one step lower must lose, or the limit is too strict: a fast athlete keeps less
 *  than this share of the reps there. */
export const LOST = 0.85;

export type RateTable = Record<Pace, Map<number, Record<Exercise, RateCell>>>;

/** The whole table: every rate at every pace. */
export function measureRates(): RateTable {
  return Object.fromEntries((Object.keys(PACES) as Pace[]).map((pace) =>
    [pace, new Map(RATES.map((fps) => [fps, measureRate(fps, pace)]))])) as RateTable;
}

/** Where the rate limits no longer follow from the table, one line each; empty when they do. */
export function staleLimits(
  table: RateTable, reps: Record<Exercise, number>, cues: Record<Exercise, number>,
): string[] {
  return EXERCISES.flatMap((ex) => {
    const out: string[] = [];
    const at = (pace: Pace, fps: number) => table[pace].get(fps)?.[ex];
    const i = (RATES as readonly number[]).indexOf(reps[ex]);
    if (i < 1) return [`${ex}: ${reps[ex]} fps is not a measured rate`];
    const kept = Math.max(at('slow', RATES[i])!.recall, at('normal', RATES[i])!.recall);
    if (kept < KEPT) out.push(`${ex}: ${reps[ex]} fps counts only ${kept.toFixed(2)} of the reps`);
    const below = at('fast', RATES[i - 1])!.recall;
    if (below >= LOST) {
      out.push(`${ex}: ${RATES[i - 1]} fps still counts ${below.toFixed(2)} of fast reps`);
    }
    if (cues[ex] < reps[ex]) out.push(`${ex}: corrected at a rate it is not counted at`);
    for (const fps of RATES.filter((r) => r >= cues[ex])) {
      const n = at('normal', fps)!.falseCues;
      if (n > 0) out.push(`${ex}: ${n} false cues at ${fps} fps, over the cue limit`);
    }
    return out;
  });
}
