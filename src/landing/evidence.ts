// What the landing page may claim, and on how much evidence (plan issue I014, roadmap R14): the
// method, the sample behind every number, and the replay of the labelled synthetic trace that the
// visitor runs in the page. No accuracy figure is shown until the pilot's stage B data exists;
// the gate scripts/gates/claims.mjs refuses one typed without its sample size.
import { GLOSSARY, type GlossaryGroup } from '../analysis/glossary';
import { createTsKernel } from '../kernel/index';
import { DEMO, programmeLength, truthCount, type Segment } from '../demo/synth';
import { demoTrace } from '../replay/demo';
import { replay, score, type Report } from '../replay/score';
import { decodeFrame, encodeFrame, type Trace } from '../replay/trace';
import { EXERCISES, type Exercise } from '../vision/types';
import { countWord } from '../ui/labels';
import { PLANS } from '../workout/plans';
import { shake } from './lab';
import { EXERCISE_LABEL } from './live';
import { STORY } from './story';

/** The labelled sample of a programme: what a person labelling it would count. */
export interface Sample {
  /** Reps, circles or punches labelled, by exercise. */
  byExercise: Record<Exercise, number>;
  /** All of them together: the n behind any number the replay shows. */
  events: number;
  /** Stretches in which nothing may be counted, and how long they last. */
  negatives: number;
  negativeSeconds: number;
  seconds: number;
}

/** The labels of a programme, summed: derived from the same truth the replay is scored on. */
export function sampleOf(programme: Segment[] = DEMO): Sample {
  const byExercise = Object.fromEntries(EXERCISES.map((e) => [e, 0])) as Record<Exercise, number>;
  let negatives = 0;
  let negativeMs = 0;
  for (const seg of programme) {
    const truth = truthCount(seg.motion, seg.ms);
    if (truth.exercise) byExercise[truth.exercise] += truth.count;
    else {
      negatives += 1;
      negativeMs += seg.ms;
    }
  }
  return {
    byExercise,
    events: EXERCISES.reduce((n, e) => n + byExercise[e], 0),
    negatives,
    negativeSeconds: negativeMs / 1000,
    seconds: programmeLength(programme) / 1000,
  };
}

/** The synthetic trace the replay harness holds the coach to (tests/fixtures/traces/demo). */
export const SYNTHETIC = sampleOf();

/** "16 kruhů, 6 kliků, 20 úderů": the events of each exercise the sample holds, in Czech. */
export const partsOf = (s: Sample): string => EXERCISES.filter((e) => s.byExercise[e] > 0)
  .map((e) => `${s.byExercise[e]} ${countWord(e, s.byExercise[e])}`).join(', ');

/**
 * Labelled recordings of real people committed under tests/fixtures/traces/ (source "pilot").
 * None yet: a unit test counts the fixtures and fails when this stops being true.
 */
export const REAL: Real = { traces: 0, reps: 0, matched: 0, people: 0, phones: 0, negatives: 0 };

/** What recordings of real people amount to; `matched` are the labelled reps the coach counted. */
export interface Real {
  traces: number;
  reps: number;
  matched: number;
  people: number;
  phones: number;
  negatives: number;
}

/**
 * The pilot's stage B (docs/roadmap.md, R01): the evidence required before any public accuracy
 * claim. A unit test reads these numbers back out of the roadmap.
 */
export const STAGE_B = { reps: 300, people: 6, phones: 2, negatives: 60 } as const;

/** Whether the page may show an accuracy figure at all: every criterion of stage B is met. */
export const mayClaimAccuracy = (real: Real = REAL): boolean =>
  (Object.keys(STAGE_B) as Array<keyof typeof STAGE_B>).every((k) => real[k] >= STAGE_B[k]);

let clean: Trace | null = null;

/**
 * The demo trace as the pose model would return it from a shaky camera: every frame a person is
 * in gets jitter (`cm` centimetres from peak to peak on each axis). The filter comes after it, in
 * runReplay.
 */
export function cameraTrace(cm: number, base: Trace = (clean ??= demoTrace())): Trace {
  return {
    ...base,
    frames: base.frames.map((row) => {
      const f = decodeFrame(row);
      return f ? encodeFrame(shake(f, row[0], cm), row[0]) : row;
    }),
  };
}

/** One row of the replay table: counts only, each with the labelled n it is judged against. */
export interface ReplayRow {
  exercise: Exercise;
  labelled: number;
  counted: number;
  matched: number;
}

export interface ReplayView {
  noise: number;
  /** The exercises the sample holds, and any other one the coach counted by mistake. */
  rows: ReplayRow[];
  falseStarts: number;
  negatives: number;
  events: number;
}

/** The scorer's report as the page shows it. */
export function replayView(r: Report, noise: number, sample: Sample = SYNTHETIC): ReplayView {
  return {
    noise,
    rows: EXERCISES.map((exercise) => ({ exercise, labelled: r.byExercise[exercise].labelled,
      counted: r.byExercise[exercise].counted, matched: r.byExercise[exercise].matched }))
      .filter((row) => row.labelled > 0 || row.counted > 0),
    falseStarts: r.falseStarts,
    negatives: sample.negatives,
    events: sample.events,
  };
}

/**
 * The replay's result, one row per exercise (counts only, never a ratio), and its false starts.
 * A stacked list rather than a table: the name above, the three counts side by side below, so a
 * row fits the narrowest phone and the narrow third column of the method row alike, with no
 * fixed width that could push past its card. Every number comes from the scorer; labels come
 * from the story.
 */
export function replayHtml(v: ReplayView, pending = false): string {
  const t = STORY.method.table;
  const got = (n: number) => (pending ? '–' : n);
  const rows = v.rows.map((r) => `<li data-exercise="${r.exercise}" data-labelled="${r.labelled}" `
    + `data-counted="${got(r.counted)}" class="py-3"><p class="mb-1 font-medium text-gray-900 `
    + `dark:text-white">${EXERCISE_LABEL[r.exercise]}</p><dl class="grid grid-cols-3 gap-2">`
    + ([[t.labelled, r.labelled], [t.counted, got(r.counted)],
      [t.matched, got(r.matched)]] as const)
      .map(([h, n]) => '<div class="min-w-0"><dt class="break-words text-xs text-gray-600 '
        + `dark:text-gray-400">${h}</dt><dd class="text-lg font-semibold tabular-nums `
        + `text-gray-900 dark:text-white">${n}</dd></div>`).join('')
    + '</dl></li>').join('');
  return '<ul class="divide-y divide-gray-200 text-sm dark:divide-gray-700" '
    + `aria-label="${t.exercise}">${rows}</ul>`
    + '<p class="mt-3 text-sm text-gray-600 dark:text-gray-400" data-testid="replay-false-starts" '
    + `data-false-starts="${got(v.falseStarts)}">`
    + `${STORY.method.falseStarts(got(v.falseStarts))}</p>`;
}

/** The result's rows before the replay ran, built into the page so nothing moves when it does. */
export const pendingHtml = (): string => replayHtml({ noise: 0, falseStarts: 0,
  negatives: SYNTHETIC.negatives, events: SYNTHETIC.events,
  rows: EXERCISES.filter((e) => SYNTHETIC.byExercise[e] > 0).map((exercise) => ({ exercise,
    labelled: SYNTHETIC.byExercise[exercise], counted: 0, matched: 0 })) }, true);

/** Replays the labelled synthetic trace, with the noise, the way the training view reads the
 *  camera: the punches before the filter (the kernel's TypeScript twin), the rest after it. */
export function runReplay(noise: number): ReplayView {
  const trace = cameraTrace(noise);
  return replayView(score(trace, replay(trace, createTsKernel())), noise);
}

/** The training plans the app ships, for the count the page links. */
export const PLAN_COUNT = PLANS.length;

/** The glossary's size, and one entry of each group the page shows as a way in. */
export const GLOSSARY_COUNT = GLOSSARY.length;
export const GLOSSARY_SHOWN: readonly GlossaryGroup[] = ['technique', 'fault', 'metric'];
export const glossarySamples = () => GLOSSARY_SHOWN
  .map((g) => GLOSSARY.find((e) => e.group === g))
  .filter((e): e is (typeof GLOSSARY)[number] => !!e);
