import { rankOf, type RankState } from '../analysis/grading';
import { PUNCH_KINDS } from '../analysis/techniques';
import type { Session } from '../store/types';
import { EXERCISES, type Exercise, type RepExercise } from '../vision/types';
import { addDays, dayOf, weekStart } from './format';

export interface WeekStats {
  trainings: number;
  days: number;
  workMs: number;
  /** Push-ups. */
  reps: number;
  squats: number;
  punches: number;
  circles: number;
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/** Reps of one exercise in a session: a record's totals add every exercise's reps together. */
export const repsOf = (s: Session, ex: RepExercise): number =>
  sum(s.blocks.filter((b) => b.exercise === ex).map((b) => b.reps ?? 0));

/** Punches and circles live in block details; reps in the block itself. */
export function countOf(s: Session, key: 'punches' | 'circles'): number {
  const ex: Exercise = key === 'punches' ? 'shadowbox' : 'armCircles';
  return sum(s.blocks.filter((b) => b.exercise === ex).map((b) => {
    const d = b.detail ?? {};
    return key === 'punches'
      ? sum(PUNCH_KINDS.map((k) => d[k] ?? 0))
      : (d.forward ?? 0) + (d.backward ?? 0);
  }));
}

export function weekStats(sessions: Session[], today: Date): WeekStats {
  const from = dayOf(weekStart(today));
  const to = dayOf(addDays(weekStart(today), 6));
  const week = sessions.filter((s) => s.day >= from && s.day <= to);
  return {
    trainings: week.length,
    days: new Set(week.map((s) => s.day)).size,
    workMs: sum(week.map((s) => s.totals.workMs)),
    reps: sum(week.map((s) => repsOf(s, 'pushups'))),
    squats: sum(week.map((s) => repsOf(s, 'squats'))),
    punches: sum(week.map((s) => countOf(s, 'punches'))),
    circles: sum(week.map((s) => countOf(s, 'circles'))),
  };
}

/** Monday..Sunday of today's week, each with whether it was trained. */
export function weekDays(sessions: Session[], today: Date): Array<{ day: string; trained: boolean;
  today: boolean }> {
  const trained = new Set(sessions.map((s) => s.day));
  const start = weekStart(today);
  const t = dayOf(today);
  return Array.from({ length: 7 }, (_, i) => {
    const day = dayOf(addDays(start, i));
    return { day, trained: trained.has(day), today: day === t };
  });
}

/** The weeks the history's calendar and weekly chart cover; their titles are written from it. */
export const HISTORY_WEEKS = 6;

/** Training minutes per day for the last `weeks` weeks, Monday-aligned, ending this Sunday. */
export function dailyMinutes(sessions: Session[], today: Date,
  weeks = HISTORY_WEEKS): Array<[string, number]> {
  const start = addDays(weekStart(today), -7 * (weeks - 1));
  const by = new Map<string, number>();
  for (const s of sessions) by.set(s.day, (by.get(s.day) ?? 0) + s.totals.workMs / 60000);
  return Array.from({ length: weeks * 7 }, (_, i) => {
    const day = dayOf(addDays(start, i));
    return [day, Math.round((by.get(day) ?? 0) * 10) / 10];
  });
}

/** Sessions per exercise per week (Monday labels) for the last `weeks` weeks. */
export function weeklyByExercise(sessions: Session[], today: Date, weeks = HISTORY_WEEKS) {
  const starts = Array.from({ length: weeks }, (_, i) =>
    addDays(weekStart(today), -7 * (weeks - 1 - i)));
  const keys = starts.map(dayOf);
  const ends = starts.map((d) => dayOf(addDays(d, 6)));
  const series = Object.fromEntries(EXERCISES.map((ex) => [ex, Array(weeks).fill(0)])) as
    Record<Exercise, number[]>;
  for (const s of sessions) {
    const w = keys.findIndex((k, i) => s.day >= k && s.day <= ends[i]);
    if (w < 0) continue;
    for (const b of s.blocks) series[b.exercise][w] += 1;
  }
  return { weeks: keys, series };
}

/** The rank the journal earns, oldest block first. The demo athlete's punches earn nobody a rank. */
export function journalRank(sessions: Session[]): RankState {
  const history = sessions.filter((s) => s.source !== 'demo').sort((a, b) => a.startedAt.localeCompare(b.startedAt))
    .flatMap((s) => s.blocks.filter((b) => b.exercise === 'shadowbox' && b.detail?.graded)
      .map((b) => ({ graded: b.detail!.graded, formPoints: b.detail!.formPoints ?? 0 })));
  return rankOf(history);
}
