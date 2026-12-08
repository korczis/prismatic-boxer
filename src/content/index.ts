import { EXERCISE_LIST, THRESHOLD_LIST } from './generated';
import type { ExerciseFile, ThresholdFile } from './types';

export type { ExerciseFile, ThresholdFile, Unit } from './types';

/**
 * The content tree (ADR 0012): one file per definition under content/, imported by
 * src/content/generated.ts, which scripts/content.mjs derives from the tree. The same gate
 * refuses the tree at build time when a file breaks its schema (content/schema/) or names what
 * does not exist, so this module only looks definitions up, and throws on a name it lacks.
 */

/** Every threshold, by name. */
export const THRESHOLD_FILES: Readonly<Record<string, ThresholdFile>> = Object.fromEntries(
  THRESHOLD_LIST.map((t) => [t.name, t]));

/** Every exercise interface, by id. */
export const EXERCISE_FILES: Readonly<Record<string, ExerciseFile>> = Object.fromEntries(
  EXERCISE_LIST.map((e) => [e.id, e]));

/** A threshold's value; throws on a name no file defines. */
export function threshold(name: string): number {
  const t = THRESHOLD_FILES[name];
  if (!t) throw new Error(`no content/thresholds/${name}.json`);
  return t.value;
}

/** The values of the named thresholds, as an object to destructure. */
export function thresholds<N extends string>(names: readonly N[]): Record<N, number> {
  return Object.fromEntries(names.map((n) => [n, threshold(n)])) as Record<N, number>;
}

/** An exercise interface; throws on an id no file defines. */
export function exercise(id: string): ExerciseFile {
  const e = EXERCISE_FILES[id];
  if (!e) throw new Error(`no content/exercises/${id}.json`);
  return e;
}
