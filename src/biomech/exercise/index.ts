import type { Coach } from '../../analysis/coach';
import { EXERCISES, type Exercise } from '../../vision/types';
import { armCirclesOverlay } from './armCircles';
import { highKneesOverlay } from './highKnees';
import { jumpingJacksOverlay } from './jumpingJacks';
import { lungesOverlay } from './lunges';
import type { ExerciseInput, ExerciseOverlay, Mark } from './marks';
import { plankOverlay } from './plank';
import { pushupsOverlay } from './pushups';
import { shadowboxOverlay } from './shadowbox';
import { squatsOverlay } from './squats';

/** One overlay per exercise: the type refuses an exercise without one. */
export const OVERLAYS: Record<Exercise, ExerciseOverlay> = {
  armCircles: armCirclesOverlay,
  pushups: pushupsOverlay,
  shadowbox: shadowboxOverlay,
  squats: squatsOverlay,
  lunges: lungesOverlay,
  jumpingJacks: jumpingJacksOverlay,
  highKnees: highKneesOverlay,
  plank: plankOverlay,
};

/** In the order of EXERCISES, for the help. */
export const OVERLAY_LIST: readonly ExerciseOverlay[] = EXERCISES.map((e) => OVERLAYS[e]);

/** The exercise the overlay shows: the one the session runs, else the one recognised. */
export const shownExercise = (c: Coach): Exercise | null => c.exercise ?? c.detectedExercise;

/** The marks of the exercise in progress, or none. */
export function exerciseMarks(i: ExerciseInput): { exercise: Exercise | null; marks: Mark[] } {
  const exercise = shownExercise(i.coach);
  return { exercise, marks: exercise ? OVERLAYS[exercise].marks(i) : [] };
}
