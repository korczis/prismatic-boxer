// The numbers the landing quotes about one training, read from the default routine as the app
// builds it (src/workout/program.ts over src/store/journal.ts defaultRoutine and DEFAULT_SETTINGS),
// never typed: change a default and the page says the new numbers at the next build.
import { defaultRoutine } from '../store/journal';
import { countWord, enumerate } from '../ui/labels';
import { buildProgram } from '../workout/program';
import { DEFAULT_SETTINGS, type Phase, type Routine } from '../workout/types';
import type { Exercise } from '../vision/types';
import type { ControlTotals } from './story';

/** What a routine plans: measured work and rest, sets and rounds, the reps its sets target. */
export function plannedTotals(routine: Routine = defaultRoutine(DEFAULT_SETTINGS)):
  ControlTotals & { repsBy: Partial<Record<Exercise, number>> } {
  const phases: Phase[] = buildProgram({ routine });
  const sum = (kind: Phase['kind']) => phases
    .filter((p) => p.kind === kind && p.measured && p.durationS !== null)
    .reduce((n, p) => n + p.durationS!, 0);
  const work = phases.filter((p) => p.kind === 'work');
  const repsBy: Partial<Record<Exercise, number>> = {};
  for (const p of work) {
    if (p.targetReps !== undefined) repsBy[p.exercise] = (repsBy[p.exercise] ?? 0) + p.targetReps;
  }
  return {
    workS: sum('work'),
    restS: sum('rest'),
    // Both directions of an arm-circle set are one set: a set is an exercise's numbered round.
    sets: new Set(work.map((p) => `${p.exercise}:${p.set}`)).size,
    reps: enumerate(Object.entries(repsBy).map(([e, n]) => countWord(e as Exercise, n))),
    repsBy,
    order: routine.order,
  };
}
