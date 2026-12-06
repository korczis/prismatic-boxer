import type { Block, Totals } from './types';

/** Totals of a record, derived from its blocks only. */
export function totalsOf(blocks: Block[]): Totals {
  let workMs = 0;
  let restMs = 0;
  let reps = 0;
  let sets = 0;
  let workIncomplete = false;
  for (const b of blocks) {
    if (b.workMs === null) {
      if (b.sets > 0) workIncomplete = true;
    } else {
      workMs += b.workMs;
    }
    restMs += b.restMs;
    reps += b.reps ?? 0;
    sets += b.sets;
  }
  return { workMs, restMs, reps, sets, workIncomplete };
}
