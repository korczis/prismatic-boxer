import { Coach, type Fault, type SessionSummary } from '../analysis/coach';
import { QualityGate } from '../analysis/gate';
import { pose, truthCount, type Motion, type Segment } from '../demo/synth';
import { createTsKernel } from '../kernel/index';
import { EXERCISES, type Exercise, type PoseFrame } from '../vision/types';
import { DEMO_FPS, RECORDINGS } from './demo';
import { score } from './score';
import { TRACE_FORMAT, type TraceLabel } from './trace';

/** The pose rates (a second) the corpus is replayed at; the rate limits are among them. */
export const RATES = [1, 1.5, 2, 3, 4, 5, 6, 8, 10, 12, 15, 30] as const;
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

/** `exact`: the poses without the synthetic athlete's own noise, for a truth. */
export function paced(programme: readonly Segment[], pace: number, exact = false): Paced {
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
      return pose(p.motion, (t - p.from) * p.rate, t, undefined, exact);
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
  /** Reps, circles, punches or seconds counted beyond what the labels hold, over all starts. */
  added: number;
  /** Sessions of the exercise where none of it was done, over all starts. */
  falseStarts: number;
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
    [ex, { labelled: 0, matched: 0, falseCues: 0, added: 0, falseStarts: 0 }]));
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
        sum[ex].added += report.byExercise[ex].counted - report.byExercise[ex].matched;
      }
      for (const x of seen.sessions) {
        const to = x.startT + x.durationMs;
        const done = p.labels.some((l) =>
          l.exercise === x.exercise && l.from < to && x.startT < l.to);
        if (!done) sum[x.exercise].falseStarts++;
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
    added: sum[ex].added, falseStarts: sum[ex].falseStarts,
  }])) as Record<Exercise, RateCell>;
}

export type RateTable = Record<Pace, Map<number, Record<Exercise, RateCell>>>;

/** The whole table: every rate at every pace. */
export function measureRates(): RateTable {
  return Object.fromEntries((Object.keys(PACES) as Pace[]).map((pace) =>
    [pace, new Map(RATES.map((fps) => [fps, measureRate(fps, pace)]))])) as RateTable;
}

/** Whether any start, at any pace, counted more than was done or opened a session of `ex` where
 *  none of it was done: a count the gate must hold back at this rate. */
export function invents(table: RateTable, ex: Exercise, fps: number): boolean {
  return (Object.keys(PACES) as Pace[]).some((pace) => {
    const cell = table[pace].get(fps)![ex];
    return cell.added > 0 || cell.falseStarts > 0;
  });
}

/** The rep limit the corpus gives: the lowest measured rate from which up nothing is invented.
 *  A slow camera mostly loses reps, which the note between the two limits says; Infinity when
 *  even the camera's own rate invents. */
export function repLimit(table: RateTable, ex: Exercise): number {
  const last = RATES.findLastIndex((fps) => invents(table, ex, fps));
  return last < 0 ? RATES[0] : (RATES[last + 1] ?? Infinity);
}

/** Exercises whose limits are kept off the rule, each with its reason; the gate test and the
 *  derived table list them in every run. */
export const RATE_EXEMPT: Partial<Record<Exercise, string>> = {
  armCircles: 'tests/e2e/framing.spec.ts proves arm circles counted in a real browser on a runner '
    + 'that delivers 1.5 poses a second; the rule would stop counting below 6 fps and cues below '
    + '4. Kept at 1.5 until the orchestrating session decides.',
};

/** Where the rate limits break the rule, one line each; empty when they follow it. Reps: nothing
 *  invented at the limit or above it, and something invented just below it, unless nothing is
 *  invented at any rate. Cues: no false cue at the cue limit or above it, which is never under
 *  the rep limit. An exempt exercise is refused only once it follows the rule. */
export function staleLimits(
  table: RateTable, reps: Record<Exercise, number>, cues: Record<Exercise, number>,
  exempt: Partial<Record<Exercise, string>> = RATE_EXEMPT,
): string[] {
  return EXERCISES.flatMap((ex) => {
    const out: string[] = [];
    const i = (RATES as readonly number[]).indexOf(reps[ex]);
    if (i < 0) return [`${ex}: ${reps[ex]} fps is not a measured rate`];
    for (const fps of RATES.slice(i).filter((r) => invents(table, ex, r))) {
      out.push(`${ex}: ${fps} fps invents counts, at or above the rep limit`);
    }
    if (i > 0 && !invents(table, ex, RATES[i - 1])) {
      out.push(`${ex}: ${RATES[i - 1]} fps invents nothing, so the rep limit is too strict`);
    }
    if (cues[ex] < reps[ex]) out.push(`${ex}: corrected at a rate it is not counted at`);
    for (const fps of RATES.filter((r) => r >= cues[ex])) {
      const n = table.normal.get(fps)![ex].falseCues;
      if (n > 0) out.push(`${ex}: ${n} false cues at ${fps} fps, over the cue limit`);
    }
    if (!exempt[ex]) return out;
    return out.length ? [] : [`${ex}: exempt, but its limits follow the rule`];
  });
}
