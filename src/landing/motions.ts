import { EXERCISE_FILES } from '../content';
import { PROGRAMMES, truthCount, type Segment } from '../demo/synth';
import { translate } from '../i18n/t';
import { EXERCISE_NAME } from '../ui/labels';
import { EXERCISES, type Exercise } from '../vision/types';

/** The exercise the athlete's labels give a segment; undefined for a drill they do not label. */
function labelled(s: Segment): Exercise | null | undefined {
  try {
    return truthCount(s.motion, s.ms).exercise;
  } catch {
    return undefined;
  }
}

/** The non-idle segments of a programme, with the exercise the athlete's labels give each. */
const exercisesIn = (p: readonly Segment[]): Array<Exercise | null | undefined> =>
  p.filter((s) => s.motion !== 'idle').map(labelled);

/**
 * The programme that shows one exercise alone, as plainly as the athlete has it: of the programmes
 * whose every segment is that exercise, the one with the fewest segments (the first on a tie).
 */
export function programmeFor(e: Exercise,
  programmes: Readonly<Record<string, readonly Segment[]>> = PROGRAMMES): string | undefined {
  return Object.entries(programmes)
    .map(([name, p]) => ({ name, xs: exercisesIn(p) }))
    .filter((x) => x.xs.length > 0 && x.xs.every((y) => y === e))
    .sort((a, b) => a.xs.length - b.xs.length)[0]?.name;
}

/** The programme of the athlete's faults, after the exercises in the picker. */
export const FAULTS = 'faults';

/**
 * The motions the hero simulator and the laboratory can show, in picker order: every exercise of
 * EXERCISES the synthetic athlete performs alone (its id is the exercise's, its name the
 * catalogue's), then the faults. A new exercise with a programme is offered with no edit here.
 */
export const MOTIONS: ReadonlyArray<{ id: string; label: string; programme: string }> = [
  ...EXERCISES.flatMap((e) => {
    const programme = programmeFor(e);
    return programme ? [{ id: e, label: EXERCISE_NAME[e], programme }] : [];
  }),
  { id: FAULTS, label: translate('showcase.motion.faults'), programme: FAULTS },
];

export type MotionId = string;

/** Old addresses named arm circles by their programme; a shared link still opens them. */
const ALIASES: Readonly<Record<string, MotionId>> = { circles: 'armCircles' };

/** The motion an address names, its old name resolved; null when it names none. */
export const motionOf = (x: string | null): MotionId | null => {
  const m = x !== null && x in ALIASES ? ALIASES[x] : x;
  return isMotion(m) ? m : null;
};

export const DEFAULT_MOTION: MotionId = 'pushups' satisfies Exercise;

export const isMotion = (x: unknown): x is MotionId => MOTIONS.some((m) => m.id === x);

/** The motion named by `?motion=` in a query string, or the default. */
export function readMotion(search: string): MotionId {
  return motionOf(new URLSearchParams(search).get('motion')) ?? DEFAULT_MOTION;
}

/**
 * The query with `motion` set, keeping every other parameter (merge, never rebuild). The
 * default motion is written too, so a shared link always says what it shows.
 */
export function writeMotion(search: string, motion: MotionId): string {
  const q = new URLSearchParams(search);
  q.set('motion', motion);
  return `?${q.toString()}`;
}

/** Whether `?max=hero` asks for the simulator maximised. */
export const readMaximised = (search: string): boolean =>
  new URLSearchParams(search).get('max') === 'hero';

export function writeMaximised(search: string, on: boolean): string {
  const q = new URLSearchParams(search);
  if (on) q.set('max', 'hero');
  else q.delete('max');
  const s = q.toString();
  return s ? `?${s}` : '';
}

/** The programme a motion plays; an old name (the virtual camera's `circles`) resolves too. */
export function programmeOf(motion: MotionId): Segment[] {
  const id = motionOf(motion);
  const m = MOTIONS.find((x) => x.id === id);
  if (!m) throw new Error(`no motion ${motion}`);
  return PROGRAMMES[m.programme];
}

/**
 * The exercises a motion's programme shows, as the athlete's own labels say (synth.ts
 * truthCount): a new programme or segment needs no edit here.
 */
export function exercisesOf(motion: MotionId): Exercise[] {
  return [...new Set(programmeOf(motion).map((s) => truthCount(s.motion, s.ms).exercise)
    .filter((x): x is Exercise => x !== null))];
}

/** Whether a motion shows an exercise a script counts (content/exercises, ADR 0012). */
export const needsScripts = (motion: MotionId): boolean =>
  exercisesOf(motion).some((x) => x in EXERCISE_FILES);
