import type { Session } from '../store/types';
import { NEEDS } from '../vision/framing';
import { EXERCISES, type Exercise } from '../vision/types';
import catalogue from './plans.json' with { type: 'json' };
import { buildProgram } from './program';
import { DEFAULT_SETTINGS, type ExerciseSettings, type Routine } from './types';

/**
 * Training plans: a catalogue (plans.json) of short series of trainings, each a sequence of the
 * recognised exercises with their targets. A plan's training runs as a routine; the journal
 * record it leaves carries the plan and the day in its routine id, so the progress through a
 * plan is read from the journal alone and nothing else is stored.
 */

/** One exercise of a planned training with its targets: that exercise's settings. */
export type PlanStep = { [E in Exercise]: { exercise: E } & ExerciseSettings[E] }[Exercise];

export const LEVELS = ['beginner', 'intermediate', 'advanced', 'break'] as const;
export type Level = (typeof LEVELS)[number];

export interface PlanDay {
  /** The one thing to concentrate on that day, in a sentence. */
  focus: string;
  steps: PlanStep[];
}

export interface Plan {
  id: string;
  name: string;
  level: Level;
  summary: string;
  /** Wait for "ready" between exercises (gloves on); a desk break flows straight on. */
  confirmBetween: boolean;
  days: PlanDay[];
}

const PREFIX = 'plan:';
const posInt = (x: unknown, max: number) => Number.isInteger(x) && (x as number) > 0
  && (x as number) <= max;
const seconds = (x: unknown) => posInt(x, 3600);

/** Every reason a step is not a step of a known exercise with sane targets. */
function stepErrors(s: Record<string, unknown>, where: string): string[] {
  if (!EXERCISES.includes(s?.exercise as Exercise)) {
    return [`${where}: unknown exercise ${String(s?.exercise)}`];
  }
  const bad = (field: string) => `${where}: ${String(s.exercise)}.${field} is not valid`;
  if (s.exercise === 'armCircles') {
    return [
      ...(posInt(s.sets, 20) ? [] : [bad('sets')]),
      ...(['forwardS', 'backwardS', 'restS'] as const).filter((k) => !seconds(s[k])).map(bad),
    ];
  }
  if (s.exercise === 'pushups' || s.exercise === 'squats') {
    const sets = s.sets;
    const ok = Array.isArray(sets) && sets.length > 0 && sets.length <= 20
      && sets.every((n) => posInt(n, 500));
    return [...(ok ? [] : [bad('sets')]), ...(seconds(s.restS) ? [] : [bad('restS')])];
  }
  if (s.exercise === 'shadowbox') {
    return [
      ...(posInt(s.rounds, 20) ? [] : [bad('rounds')]),
      ...(['roundS', 'restS'] as const).filter((k) => !seconds(s[k])).map(bad),
    ];
  }
  // Timed sets: lunges, jumping jacks, high knees, plank holds.
  return [
    ...(posInt(s.sets, 20) ? [] : [bad('sets')]),
    ...(['workS', 'restS'] as const).filter((k) => !seconds(s[k])).map(bad),
  ];
}

/** Every reason a catalogue is not a list of valid plans; empty when it is. */
export function validatePlans(raw: unknown): string[] {
  const plans = (raw as { plans?: unknown })?.plans;
  if (!Array.isArray(plans) || plans.length === 0) return ['no plans'];
  const errors: string[] = [];
  const ids = new Set<string>();
  plans.forEach((p: Record<string, unknown>, i) => {
    const where = `plan ${typeof p?.id === 'string' ? p.id : i}`;
    if (typeof p?.id !== 'string' || !/^[a-z0-9-]+$/.test(p.id)) errors.push(`${where}: bad id`);
    else if (ids.has(p.id)) errors.push(`${where}: duplicate id`);
    else ids.add(p.id);
    for (const k of ['name', 'summary']) {
      if (typeof p?.[k] !== 'string' || !(p[k] as string).trim()) errors.push(`${where}: no ${k}`);
    }
    if (!LEVELS.includes(p?.level as Level)) errors.push(`${where}: unknown level`);
    if (typeof p?.confirmBetween !== 'boolean') errors.push(`${where}: confirmBetween missing`);
    if (!Array.isArray(p?.days) || p.days.length === 0) {
      errors.push(`${where}: no days`);
      return;
    }
    p.days.forEach((d: { steps?: unknown; focus?: unknown }, k: number) => {
      const at = `${where} day ${k + 1}`;
      if (typeof d?.focus !== 'string' || !d.focus.trim()) errors.push(`${at}: no focus`);
      if (!Array.isArray(d?.steps) || d.steps.length === 0) {
        errors.push(`${at}: no steps`);
        return;
      }
      const seen = new Set<unknown>();
      d.steps.forEach((s: Record<string, unknown>) => {
        errors.push(...stepErrors(s, at));
        // A routine holds one setting per exercise: the same exercise twice in a day cannot run.
        if (seen.has(s?.exercise)) errors.push(`${at}: ${String(s?.exercise)} twice`);
        seen.add(s?.exercise);
      });
    });
  });
  return errors;
}

/** The plans of a catalogue, or an error naming every defect. */
export function loadPlans(raw: unknown): Plan[] {
  const errors = validatePlans(raw);
  if (errors.length) throw new Error(`Invalid training plans: ${errors.join('; ')}`);
  return (raw as { plans: Plan[] }).plans;
}

export const PLANS: Plan[] = loadPlans(catalogue);

export const planById = (id: string | null | undefined): Plan | undefined =>
  PLANS.find((p) => p.id === id);

/** The routine id a plan's training is recorded under: plan:<id>:<day, 1-based>. */
export const planRoutineId = (plan: Plan, day: number): string => `${PREFIX}${plan.id}:${day + 1}`;

/** The plan and day (0-based) a routine id names, or null for any other routine. */
export function parsePlanRoutineId(id: string | undefined): { plan: Plan; day: number } | null {
  if (!id?.startsWith(PREFIX)) return null;
  const [pid, n] = id.slice(PREFIX.length).split(':');
  const plan = planById(pid);
  const day = Number(n) - 1;
  return plan && Number.isInteger(day) && day >= 0 && day < plan.days.length
    ? { plan, day }
    : null;
}

/** A day of a plan as a routine: its exercises in order, their targets over the defaults. */
export function planRoutine(plan: Plan, day: number): Routine {
  const settings: ExerciseSettings = structuredClone(DEFAULT_SETTINGS);
  for (const step of plan.days[day].steps) {
    const { exercise, ...target } = step;
    Object.assign(settings[exercise], target);
  }
  return {
    id: planRoutineId(plan, day),
    name: `${plan.name} · ${day + 1}`,
    order: plan.days[day].steps.map((s) => s.exercise),
    settings,
    confirmBetween: plan.confirmBetween,
  };
}

/** Whether an exercise needs the whole body in the picture: its ankles (framing.ts NEEDS). */
export const fullBody = (ex: Exercise): boolean => NEEDS[ex].some(([g]) => g === 'ankles');

/** Where a plan needs the camera: the upper body at a desk, or the whole body in a room. */
export const planCamera = (plan: Plan): 'desk' | 'room' =>
  plan.days.some((d) => d.steps.some((s) => fullBody(s.exercise))) ? 'room' : 'desk';

/** Planned sets (or rounds) and reps of one step. */
export function stepTarget(s: PlanStep): { sets: number; reps: number | null } {
  if (s.exercise === 'pushups' || s.exercise === 'squats') {
    return { sets: s.sets.length, reps: s.sets.reduce((a, b) => a + b) };
  }
  return { sets: s.exercise === 'shadowbox' ? s.rounds : s.sets, reps: null };
}

/** What a day of a plan amounts to, run through the real programme builder. */
export function dayTotals(plan: Plan, day: number): { workS: number; restS: number; reps: number;
  squats: number } {
  const phases = buildProgram({ routine: planRoutine(plan, day) }, { countdownS: 0 });
  const sum = (kind: string) => phases.filter((p) => p.kind === kind)
    .reduce((s, p) => s + (p.durationS ?? 0), 0);
  const repsOf = (ex: Exercise) => plan.days[day].steps.filter((x) => x.exercise === ex)
    .reduce((s, x) => s + (stepTarget(x).reps ?? 0), 0);
  return { workS: sum('work'), restS: sum('rest'), reps: repsOf('pushups'),
    squats: repsOf('squats') };
}

export interface StepResult {
  exercise: Exercise;
  sets: number;
  plannedSets: number;
  reps: number | null;
  plannedReps: number | null;
  met: boolean;
}

export interface DayProgress {
  day: number;
  /** The latest journal record of this day, if any. */
  session: Session | null;
  steps: StepResult[];
  /** Every step reached its planned sets and reps. */
  met: boolean;
}

/** How a recorded training compares with its plan day, step by step. */
export function dayResult(plan: Plan, day: number, s: Session | null): DayProgress {
  const steps = plan.days[day].steps.map((step): StepResult => {
    const b = s?.blocks.find((x) => x.exercise === step.exercise);
    const t = stepTarget(step);
    const sets = b?.sets ?? 0;
    const reps = t.reps === null ? null : b?.reps ?? 0;
    return {
      exercise: step.exercise,
      sets,
      plannedSets: t.sets,
      reps,
      plannedReps: t.reps,
      met: sets >= t.sets && (t.reps === null || (reps ?? 0) >= t.reps),
    };
  });
  return { day, session: s, steps, met: !!s && steps.every((x) => x.met) };
}

/** Progress through a plan, from the journal: each day's best record, and the day to do next. */
export function planProgress(plan: Plan, sessions: Session[]): {
  days: DayProgress[];
  met: number;
  next: number | null;
} {
  const days = plan.days.map((_, day) => {
    const mine = sessions.filter((s) => s.routineId === planRoutineId(plan, day))
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
    const results = mine.map((s) => dayResult(plan, day, s));
    return results.find((r) => r.met) ?? results[0] ?? dayResult(plan, day, null);
  });
  const met = days.filter((d) => d.met).length;
  const next = days.find((d) => !d.met)?.day ?? null;
  return { days, met, next };
}

/** The plan of the latest training that followed one, if any. */
export function activePlan(sessions: Session[]): Plan | null {
  const latest = [...sessions].sort((a, b) => b.startedAt.localeCompare(a.startedAt))
    .find((s) => parsePlanRoutineId(s.routineId));
  return latest ? parsePlanRoutineId(latest.routineId)!.plan : null;
}
