import { TECHNIQUES } from '../analysis/techniques';
import { evidenceOf, hypotheticalText, isHypothetical } from '../biomech/evidence';
import { metric, METRICS, type Metric } from '../biomech/metrics';
import { EXERCISE_FILES } from '../content';
import type { Motion } from '../demo/synth';
import { GUIDES } from '../guides/catalogue';
import { EXERCISE_NAME } from '../ui/labels';
import { DEMO_FPS } from '../vision/demo';
import { EXERCISES, type Exercise } from '../vision/types';
import { spans } from './demo';
import {
  constantMetric, exerciseOfMotion, faultMetric, faultsIn, linesFor, metricFits, sourceOf,
} from './derive';
import type { ChartSpec } from './types';

/**
 * Which motion of the synthetic athlete a live chart plays. A metric is drawn on a motion that
 * moves it: a chart that would stay flat or empty is not made, and the page says so instead.
 */

/** The drill of an athlete in a stance: the shoulders turn into every punch. */
export const STANCE_DRILL: Motion = 'boxOrthodox';
/** An angle that swings this far (degrees) is the exercise's own movement: its chart opens
 *  first. */
const SWINGS = 30;

/** Exercises some technique belongs to: only there does a fast hand count as a punch. */
export const boxingExercises = (): Exercise[] => [...new Set(TECHNIQUES
  .map((t) => exerciseOfMotion(t.figure.motion)).filter((e): e is Exercise => e !== null))];

const isBoxing = (motion: Motion): boolean => {
  const ex = exerciseOfMotion(motion);
  return ex !== null && boxingExercises().includes(ex);
};

/** How far a motion moves a metric; zero when its chart would be flat or empty. */
export const spanOf = (motion: Motion, id: string): number =>
  spans(motion, isBoxing(motion)).get(id) ?? 0;

/** The exercises during which a metric means something. */
export const metricExercises = (m: Metric): Exercise[] => EXERCISES.filter((ex) =>
  metricFits(m, ex) && (m.group !== 'punch' || boxingExercises().includes(ex)));

/** The metrics an exercise's charts can switch between (angles, wrist speed, arm force), the
 *  angle its movement swings and its faults are measured by first. */
export function chartMetrics(ex: Exercise): string[] {
  const { motion } = GUIDES[ex];
  const leads = (id: string) => faultsIn(ex).some((f) => faultMetric(f)?.id === id)
    && spanOf(motion, id) >= SWINGS;
  return METRICS.filter((m) => (/Angle$/.test(m.id) || m.chart === 'speed' || m.chart === 'force')
    && metricExercises(m).includes(ex) && spanOf(motion, m.id) > 0)
    .map((m) => m.id).sort((a, b) => Number(leads(b)) - Number(leads(a)));
}

/** The motion a metric's chart plays: correct form (the guides', then the stance drill), the
 *  first that moves it at least half as far as the one that moves it most. */
export function motionFor(id: string, exs: readonly Exercise[]): Motion | null {
  const all: Motion[] = [...exs.map((ex) => GUIDES[ex].motion),
    ...(exs.some((ex) => boxingExercises().includes(ex)) ? [STANCE_DRILL] : [])];
  const most = Math.max(0, ...all.map((m) => spanOf(m, id)));
  return most > 0 ? all.find((m) => spanOf(m, id) >= most / 2)! : null;
}

/** A demo chart of a motion: the metrics that move in it, each with its threshold lines (of the
 *  constants the page is about, or of the exercise's faults). */
export function demoChart(title: string, motion: Motion, metrics: readonly string[],
  among?: readonly string[], side = 0): ChartSpec[] {
  const moving = metrics.filter((id) => spanOf(motion, id) > 0);
  if (!moving.length) return [];
  const ex = exerciseOfMotion(motion);
  return [{
    type: 'demo',
    title,
    motion,
    metrics: moving,
    lines: Object.fromEntries(moving.map((id) => [id, linesFor(id, ex, among)])),
    boxing: isBoxing(motion),
    side,
  }];
}

/** A chart of metrics wherever the first that moves at all moves best. */
export function metricChart(label: string, all: readonly string[]): ChartSpec[] {
  // What carries no information at the demo's rate is not drawn as a curve of numbers.
  const metrics = all.filter((id) => !evidenceOf(metric(id), DEMO_FPS).uninformative);
  for (const id of metrics) {
    const motion = motionFor(id, metricExercises(metric(id)));
    const ex = motion && exerciseOfMotion(motion);
    // A chart of a model of an assumed mass says so in its title, beside its numbers.
    const model = metrics.some((x) => isHypothetical(metric(x))) ? ` (${hypotheticalText().cs})`
      : '';
    if (ex) return demoChart(`${label} na ukázce: ${EXERCISE_NAME[ex]}${model}`, motion, metrics);
  }
  return [];
}

/** Every exercise whose analyser a source file is, or whose script reads the threshold a file
 *  of content/ defines: a threshold may be shared (LUNGE_SPLIT, PLANK_TILT). */
export const exercisesOfFile = (path: string): Exercise[] =>
  EXERCISES.filter((ex) => path === `src/analysis/${ex}.ts` || EXERCISE_FILES[ex]?.constants
    .some((n) => path === `content/thresholds/${n}.json`));

/** The first of them, or null. */
export const exerciseOfFile = (path: string): Exercise | null => exercisesOfFile(path)[0] ?? null;

/** The motion that shows a constant at work: a technique it decides, else its analyser's
 *  exercise, else null. */
export function motionOfConstant(name: string): Motion | null {
  const t = TECHNIQUES.find((x) => x.constants.includes(name));
  const ex = exerciseOfFile(sourceOf(name).path);
  return t?.figure.motion ?? (ex ? GUIDES[ex].motion : null);
}

/** A chart of the angles or the speed some constants are levels of, with those as its lines. */
export function constantChart(title: string, names: readonly string[]): ChartSpec[] {
  const drawn = names.filter((n) => constantMetric(n) !== null);
  if (!drawn.length) return [];
  return demoChart(title, motionOfConstant(drawn[0]) ?? STANCE_DRILL,
    [...new Set(drawn.map((n) => constantMetric(n)!))], drawn);
}
