import { EXERCISE_FILES } from '../content';
import { PROGRAMMES, type Segment } from '../demo/synth';
import type { Exercise } from '../vision/types';

/** The motions the hero simulator can show, in picker order, with the exercises they show. */
export const MOTIONS = [
  { id: 'pushups', label: 'Kliky', programme: 'pushups', exercises: ['pushups'] },
  { id: 'circles', label: 'Točení', programme: 'circles', exercises: ['armCircles'] },
  { id: 'shadowbox', label: 'Shadowbox', programme: 'shadowbox', exercises: ['shadowbox'] },
  { id: 'faults', label: 'Chyby', programme: 'faults', exercises: ['pushups', 'shadowbox'] },
] as const satisfies ReadonlyArray<{ id: string; label: string; programme: string;
  exercises: readonly Exercise[]; }>;

/** Whether a motion shows an exercise a script counts (content/exercises, ADR 0012). */
export const needsScripts = (motion: MotionId): boolean =>
  MOTIONS.find((m) => m.id === motion)!.exercises.some((x) => x in EXERCISE_FILES);

export type MotionId = (typeof MOTIONS)[number]['id'];

export const DEFAULT_MOTION: MotionId = 'pushups';

export const isMotion = (x: unknown): x is MotionId => MOTIONS.some((m) => m.id === x);

/** The motion named by `?motion=` in a query string, or the default. */
export function readMotion(search: string): MotionId {
  const m = new URLSearchParams(search).get('motion');
  return isMotion(m) ? m : DEFAULT_MOTION;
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

export function programmeOf(motion: MotionId): Segment[] {
  const m = MOTIONS.find((x) => x.id === motion)!;
  return PROGRAMMES[m.programme];
}
