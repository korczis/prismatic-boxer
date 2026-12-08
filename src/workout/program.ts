import type { Exercise } from '../vision/types';
import type { ExerciseSettings, Phase, Routine } from './types';

export type ProgramSpec = { routine: Routine } | { exercise: Exercise; settings: ExerciseSettings };

/** Default length of the countdown before the first phase, seconds. */
export const COUNTDOWN_S = 5;

type Draft = Omit<Phase, 'index'>;

/**
 * Expands a routine (or one exercise) into the flat list of phases a runner walks through.
 * Rest after the last set of an exercise is never emitted; between exercises of a routine a
 * `ready` phase waits for the person (gloves on) when the routine asks for it.
 */
export function buildProgram(spec: ProgramSpec, opts: { countdownS?: number } = {}): Phase[] {
  const order = 'routine' in spec ? spec.routine.order : [spec.exercise];
  const settings = 'routine' in spec ? spec.routine.settings : spec.settings;
  const confirm = 'routine' in spec && spec.routine.confirmBetween;
  const out: Draft[] = [];
  const countdownS = opts.countdownS ?? COUNTDOWN_S;
  if (countdownS > 0 && order.length > 0) {
    const exercise = order[0];
    out.push({ exercise, kind: 'countdown', durationS: countdownS, set: 0, measured: false });
  }
  order.forEach((exercise, i) => {
    if (i > 0 && confirm) {
      out.push({ exercise, kind: 'ready', durationS: null, set: 0, measured: false });
    }
    out.push(...phasesOf(exercise, settings));
  });
  return out.map((p, index) => ({ ...p, index }));
}

function phasesOf(exercise: Exercise, s: ExerciseSettings): Draft[] {
  const out: Draft[] = [];
  const rest = (set: number, durationS: number) =>
    out.push({ exercise, kind: 'rest', durationS, set, measured: true });
  if (exercise === 'armCircles') {
    const c = s.armCircles;
    for (let set = 1; set <= c.sets; set++) {
      if (set > 1) rest(set - 1, c.restS);
      const turns = [['forward', c.forwardS], ['backward', c.backwardS]] as const;
      for (const [direction, durationS] of turns) {
        out.push({ exercise, kind: 'work', durationS, set, direction, measured: true });
      }
    }
  } else if (exercise === 'pushups' || exercise === 'squats') {
    const p = s[exercise];
    p.sets.forEach((targetReps, k) => {
      if (k > 0) rest(k, p.restS);
      const set = k + 1;
      out.push({ exercise, kind: 'work', durationS: null, set, targetReps, measured: false });
    });
  } else if (exercise === 'shadowbox') {
    const b = s.shadowbox;
    for (let set = 1; set <= b.rounds; set++) {
      if (set > 1) rest(set - 1, b.restS);
      out.push({ exercise, kind: 'work', durationS: b.roundS, set, measured: true });
    }
  } else {
    // Timed sets: lunges, jumping jacks, high knees, plank holds.
    const x = s[exercise];
    for (let set = 1; set <= x.sets; set++) {
      if (set > 1) rest(set - 1, x.restS);
      out.push({ exercise, kind: 'work', durationS: x.workS, set, measured: true });
    }
  }
  return out;
}
