import { Coach } from '../analysis/coach';
import type { Kernel } from '../kernel/index';
import { EXERCISES, type Exercise } from '../vision/types';
import { decodeFrame, type Trace } from './trace';

/** A session the coach opened and closed while a trace replayed. */
export interface ReplaySession {
  exercise: Exercise;
  from: number;
  to: number;
  count: number;
}

/**
 * Replays a trace through the coach in automatic mode. With a kernel it is the camera's path in
 * the training view: the filter for everything but the punches, which are read before it.
 * Without one, the coach reads the trace as it is.
 */
export function replay(trace: Trace, kernel: Kernel | null = null): ReplaySession[] {
  const coach = new Coach();
  const out: ReplaySession[] = [];
  const take = (events: ReturnType<Coach['update']>) => {
    for (const e of events) {
      if (e.type !== 'end') continue;
      const s = e.summary;
      out.push({ exercise: s.exercise, from: s.startT, to: s.startT + s.durationMs,
        count: s.count });
    }
  };
  let last = 0;
  for (const row of trace.frames) {
    last = row[0];
    const seen = decodeFrame(row);
    take(coach.update(seen && kernel ? kernel.smooth(seen) : seen, last, seen));
  }
  take(coach.stop(last));
  return out;
}

export interface ExerciseScore {
  /** Reps, circles or punches the labels hold. */
  labelled: number;
  /** What the coach counted in its sessions of this exercise, wherever they were. */
  counted: number;
  /** Counted inside a labelled stretch of the same exercise, at most what that stretch holds. */
  matched: number;
  /** Count-based true positives inferred by the trace's aggregate labels. */
  truePositives: number;
  falsePositives: number;
  falseNegatives: number;
  /** Null when the trace has no prediction/label denominator for this measure. */
  precision: number | null;
  recall: number | null;
  /** Count-based F1; null when neither labels nor predictions contain this exercise. */
  f1: number | null;
}

export interface Report {
  trace: string;
  byExercise: Record<Exercise, ExerciseScore>;
  /** Sessions that overlap no labelled stretch of their own exercise. */
  falseStarts: number;
  /** Minutes of negative (exercise: null) labels: the exposure the false starts are rated on. */
  negativeMinutes: number;
  /** False-start sessions per minute of labelled idle; null without negative exposure. */
  falseStartsPerNegativeMinute: number | null;
  sessions: ReplaySession[];
}

const overlaps = (a: { from: number; to: number }, b: { from: number; to: number }) =>
  a.from < b.to && b.from < a.to;

const ratio = (n: number, d: number) =>
  (d === 0 ? null : Math.round((n / d) * 10000) / 10000);

/** Prints a count-derived metric without presenting a missing denominator as a perfect score. */
export const formatMetric = (value: number | null): string =>
  value === null ? 'n/a' : value.toFixed(4);

/** Scores the sessions of a replay against the trace's labels. */
export function score(trace: Trace, sessions: ReplaySession[] = replay(trace)): Report {
  const byExercise = {} as Record<Exercise, ExerciseScore>;
  for (const ex of EXERCISES) {
    const labels = trace.labels.filter((l) => l.exercise === ex);
    const mine = sessions.filter((s) => s.exercise === ex);
    // A session may span several stretches: what one of them took is not there for the next.
    const left = mine.map((s) => s.count);
    let matched = 0;
    for (const l of labels) {
      let open = l.count;
      mine.forEach((s, i) => {
        if (!overlaps(s, l)) return;
        const taken = Math.min(open, left[i]);
        open -= taken;
        left[i] -= taken;
        matched += taken;
      });
    }
    const labelled = labels.reduce((n, l) => n + l.count, 0);
    const counted = mine.reduce((n, s) => n + s.count, 0);
    const truePositives = Math.min(matched, counted, labelled);
    const falsePositives = counted - truePositives;
    const falseNegatives = labelled - truePositives;
    const f1Denominator = 2 * truePositives + falsePositives + falseNegatives;
    byExercise[ex] = {
      labelled, counted, matched, truePositives, falsePositives, falseNegatives,
      precision: ratio(truePositives, truePositives + falsePositives),
      recall: ratio(truePositives, truePositives + falseNegatives),
      f1: f1Denominator === 0 ? null
        : Math.round((2 * truePositives / f1Denominator) * 10000) / 10000,
    };
  }
  const falseStarts = sessions.filter((s) =>
    !trace.labels.some((l) => l.exercise === s.exercise && overlaps(s, l))).length;
  const negativeMs = trace.labels.filter((l) => l.exercise === null)
    .reduce((n, l) => n + l.to - l.from, 0);
  const negativeMinutes = Math.round((negativeMs / 60000) * 100) / 100;
  return {
    trace: trace.name, byExercise, falseStarts, negativeMinutes,
    falseStartsPerNegativeMinute: negativeMs === 0 ? null
      : Math.round((falseStarts * 60000 / negativeMs) * 100) / 100,
    sessions,
  };
}

/** The committed numbers a replay may not fall below (recall, by more than RECALL_SLACK) or
 *  rise above (false starts). */
export interface Baseline {
  recall: Record<Exercise, number | null>;
  falseStarts: number;
}

/** How far recall may drop below the baseline before the replay fails (roadmap R02: 2 points). */
export const RECALL_SLACK = 0.02;

export function baselineOf(r: Report): Baseline {
  const recall = {} as Record<Exercise, number | null>;
  for (const ex of EXERCISES) recall[ex] = r.byExercise[ex].recall;
  return { recall, falseStarts: r.falseStarts };
}

/** What in a report breaks the baseline, one line each; empty when it holds. */
export function regressions(r: Report, b: Baseline): string[] {
  const out: string[] = [];
  for (const ex of EXERCISES) {
    const now = r.byExercise[ex].recall;
    const baseline = b.recall[ex];
    if (now !== null && baseline !== null && now < baseline - RECALL_SLACK) {
      out.push(`${r.trace}: ${ex} recall ${now} is more than ${RECALL_SLACK} below the `
        + `baseline ${b.recall[ex]}`);
    }
  }
  if (r.falseStarts > b.falseStarts) {
    out.push(`${r.trace}: ${r.falseStarts} false starts, the baseline allows ${b.falseStarts}`);
  }
  return out;
}
