import {
  BUDGET_LIST, EXERCISE_LIST, QUALITY_LIST, SOURCE_LIST, THRESHOLD_LIST,
} from './generated';
import type { BudgetFile, ExerciseFile, QualityFile, SourceFile, ThresholdFile } from './types';

export type {
  BudgetFile, ExerciseFile, QualityCell, QualityFile, Quantity, SourceFile, ThresholdFile, Tier,
  Unit,
} from './types';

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

/** Every error budget, by name (content/budgets/, I007). */
export const BUDGET_FILES: Readonly<Record<string, BudgetFile>> = Object.fromEntries(
  BUDGET_LIST.map((b) => [b.name, b]));

/** Every gauge's measured accuracy, by the gauge's id `<exercise>.<gauge>` (content/quality/). */
export const QUALITY_FILES: Readonly<Record<string, QualityFile>> = Object.fromEntries(QUALITY_LIST);

/** Every source a budget may cite, by id (content/sources.json). */
export const SOURCE_FILES: Readonly<Record<string, SourceFile>> = Object.fromEntries(
  SOURCE_LIST.map((x) => [x.id, x]));

/** A gauge's measured accuracy; throws on an id no file holds. */
export function quality(id: string): QualityFile {
  const q = QUALITY_FILES[id];
  if (!q) throw new Error(`no content/quality/${id}.json`);
  return q;
}

/** A budget; throws on a name no file defines. */
export function budget(name: string): BudgetFile {
  const b = BUDGET_FILES[name];
  if (!b) throw new Error(`no content/budgets/${name}.json`);
  return b;
}

/** From which pose rate a gauge's number may be shown, and whether as measured. */
export interface Shown {
  /** Poses a second; null when no rate gives it. */
  fps: number | null;
  /** Within its budget there (Measured ±U), or only where its error stops growing (Estimate). */
  measured: boolean;
}

/** The measured rates of a quality file, lowest first. */
export const ratesOf = (q: QualityFile): number[] =>
  Object.keys(q.byFps).map(Number).sort((a, b) => a - b);

/** The lowest rate whose largest error is at most `limit`, at it and at every rate above. */
function lowestWithin(q: QualityFile, limit: number): number | null {
  let from: number | null = null;
  for (const fps of ratesOf(q).reverse()) {
    const max = q.byFps[fps].max;
    if (max === null || max > limit) break;
    from = fps;
  }
  return from;
}

/**
 * From which rate a gauge is shown: its minFps, measured, when it is within its budget there;
 * else, as an estimate, the lowest rate from which its error is no larger than at the highest
 * rate measured (where it stops growing); null when even the highest rate lost its events.
 */
export function shownFrom(q: QualityFile): Shown {
  if (q.minFps !== null) return { fps: q.minFps, measured: true };
  const top = q.byFps[ratesOf(q).at(-1)!].max;
  return { fps: top === null ? null : lowestWithin(q, top), measured: false };
}
