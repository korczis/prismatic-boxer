import { termOf } from '../analysis/glossary';
import { gradeOf, sessionScore } from '../analysis/grading';
import type { Session } from '../store/types';
import { countOf } from '../ui/stats';
import type { Exercise } from '../vision/types';
import type { Block } from '../workout/types';
import type { JournalPoint } from './types';

/**
 * What the journal says about a row, one point per training, oldest first. The journal keeps per
 * block the sets, reps, recognition details (punch kinds, defences, combinations, the grade's
 * points) and faults; every series below is read from those and nothing else.
 */

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const byTime = (sessions: readonly Session[]) =>
  [...sessions].sort((a, b) => a.startedAt.localeCompare(b.startedAt));

/** One point per training where `value` is above zero. */
export function series(sessions: readonly Session[], value: (s: Session) => number):
  JournalPoint[] {
  return byTime(sessions).map((s) => ({ label: s.day, value: value(s), session: s.id }))
    .filter((p) => p.value > 0);
}

/** How many times a block's analyser reported a fault. */
export const faultCount = (s: Session, fault: string): number =>
  sum(s.blocks.map((b) => b.faults?.[fault] ?? 0));

/** How many times the recognition details name a technique (a punch kind, a defence, a combo). */
export const techniqueCount = (s: Session, id: string): number =>
  sum(s.blocks.flatMap((b) => Object.entries(b.detail ?? {})
    .filter(([k]) => termOf(k)?.id === id).map(([, v]) => v)));

/** An exercise's count in a training: reps, or circles and punches from the details. */
export function exerciseCount(s: Session, ex: Exercise): number {
  if (ex === 'shadowbox') return countOf(s, 'punches');
  if (ex === 'armCircles') return countOf(s, 'circles');
  return sum(s.blocks.filter((b) => b.exercise === ex).map((b) => b.reps ?? 0));
}

/** The mean technique score of a training's graded punches, or 0 without any. */
export function trainingScore(s: Session): number {
  const graded = sum(s.blocks.map((b) => b.detail?.graded ?? 0));
  const points = sum(s.blocks.map((b) => b.detail?.formPoints ?? 0));
  return sessionScore({ graded, formPoints: points }) ?? 0;
}

/** The grade of a training (1 best), or null without graded punches. */
export const trainingGrade = (s: Session): number | null =>
  (trainingScore(s) > 0 ? gradeOf(trainingScore(s)).grade : null);

/** Graded punches over the journal so far, after each training. */
export function gradedRunning(sessions: readonly Session[]): JournalPoint[] {
  let total = 0;
  return byTime(sessions).map((s) => {
    total += sum(s.blocks.map((b) => b.detail?.graded ?? 0));
    return { label: s.day, value: total, session: s.id };
  }).filter((p) => p.value > 0);
}

/** A training's blocks as points: the count of each exercise it held. */
export const blockPoints = (s: Session, name: (b: Block) => string): JournalPoint[] =>
  s.blocks.map((b) => ({ label: name(b), value: b.reps ?? b.sets, session: s.id }));
