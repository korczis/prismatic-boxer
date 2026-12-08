import type { Exercise } from '../vision/types';

/** Timed sets: `sets` stretches of `workS` seconds (a plank's hold), `restS` between them. */
export interface TimedSets {
  sets: number;
  workS: number;
  restS: number;
}

/** Per-exercise settings the person chose; a routine reuses them. */
export interface ExerciseSettings {
  armCircles: { sets: number; forwardS: number; backwardS: number; restS: number };
  /** One target per set (12 and 8 = two sets); the work of a push-up set is not timed. */
  pushups: { sets: number[]; restS: number };
  shadowbox: { rounds: number; roundS: number; restS: number };
  /** Like push-ups: one target per set, the work not timed. */
  squats: { sets: number[]; restS: number };
  lunges: TimedSets;
  jumpingJacks: TimedSets;
  highKnees: TimedSets;
  /** Each set is one hold; the camera counts only the seconds held with the body in line. */
  plank: TimedSets;
}

export const DEFAULT_SETTINGS: ExerciseSettings = {
  armCircles: { sets: 3, forwardS: 90, backwardS: 90, restS: 60 },
  pushups: { sets: [12, 8], restS: 45 },
  shadowbox: { rounds: 3, roundS: 120, restS: 60 },
  squats: { sets: [15, 12], restS: 60 },
  lunges: { sets: 3, workS: 45, restS: 30 },
  jumpingJacks: { sets: 3, workS: 40, restS: 20 },
  highKnees: { sets: 3, workS: 30, restS: 30 },
  plank: { sets: 3, workS: 30, restS: 30 },
};

/**
 * Exercises whose camera count goes into a block's reps: sets to a target (countsReps in
 * vision/types.ts) and timed sets of lunges, jumping jacks and high knees;
 * the others count circles, punches or held seconds, kept in the block's detail.
 */
export const COUNTS_REPS: readonly Exercise[] = ['pushups', 'squats', 'lunges',
  'jumpingJacks', 'highKnees'];

/** Settings saved before an exercise existed, completed with its defaults. */
export const withDefaults = (s: Partial<ExerciseSettings> | undefined): ExerciseSettings =>
  ({ ...DEFAULT_SETTINGS, ...s });

/** A saved, repeatable sequence of exercises. Its id is stable across edits and runs. */
export interface Routine {
  id: string;
  name: string;
  order: Exercise[];
  settings: ExerciseSettings;
  /** Wait for an explicit "ready" between exercises (gloves on); the wait is never work. */
  confirmBetween: boolean;
}

/**
 * One phase of a programme. `durationS` null means open-ended: it ends on a confirmation (a
 * push-up set ends when the person says it is done, or the camera counts the target).
 */
export type PhaseKind = 'countdown' | 'work' | 'rest' | 'ready';
export interface Phase {
  index: number;
  exercise: Exercise;
  kind: PhaseKind;
  durationS: number | null;
  /** 1-based set or round within the exercise. */
  set: number;
  /** Arm circles: which way this work phase turns. */
  direction?: 'forward' | 'backward';
  /** Push-ups and squats: reps targeted in this set. */
  targetReps?: number;
  /** Whether a measured duration of this phase counts towards work or rest totals. */
  measured: boolean;
}

/** What one exercise of a run contributed, as stored in the journal. */
export interface Block {
  exercise: Exercise;
  /** Completed sets or rounds (both arm-circle directions make one set). */
  sets: number;
  /** Measured work in ms; null when the work was not timed (push-ups, squats). */
  workMs: number | null;
  /** Measured rest between sets in ms (rest after the last set and countdowns excluded). */
  restMs: number;
  reps: number | null;
  /** Recognition details when a camera watched (punch kinds, circle directions, faults). */
  detail?: Record<string, number>;
  faults?: Record<string, number>;
  /** Biomechanics summaries by metric id of src/biomech/metrics.ts (finite, any sign). */
  biomech?: Record<string, number>;
}

export interface Totals {
  workMs: number;
  restMs: number;
  reps: number;
  sets: number;
  /** True when some work was not timed, so workMs is a lower bound. */
  workIncomplete: boolean;
}

/** Events a running programme emits for sound and display; at most one per kind per tick. */
export type Cue = 'start' | 'turn' | 'rest' | 'ready' | 'done' | 'countdown'
  | 'padHit' | 'padMiss';
