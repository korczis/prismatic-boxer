import { gradeOf, sessionScore } from '../analysis/grading';
import { TECHNIQUES, type Technique } from '../analysis/techniques';
import type { Session } from '../store/types';
import { countOf } from '../ui/stats';
import type { Exercise } from '../vision/types';
import type { Block } from '../workout/types';
import type { JournalPoint } from './types';

/**
 * What the journal says about a row, one point per training, oldest first. The journal keeps per
 * block the sets, reps, recognition details (punch kinds, defences, combinations, the grade's
 * points) and faults; every series below is read from those and nothing else. A training of the
 * demo athlete is not the person's, so no series counts it (as the rank does not).
 */

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const own = (sessions: readonly Session[]) => sessions.filter((s) => s.source !== 'demo')
  .sort((a, b) => a.startedAt.localeCompare(b.startedAt));

/** One point per training where `value` is above zero. */
export function series(sessions: readonly Session[], value: (s: Session) => number):
  JournalPoint[] {
  return own(sessions).map((s) => ({ label: s.day, value: value(s), session: s.id }))
    .filter((p) => p.value > 0);
}

/** How many times a block's analyser reported a fault. */
export const faultCount = (s: Session, fault: string): number =>
  sum(s.blocks.map((b) => b.faults?.[fault] ?? 0));

/** The techniques a detail key of the journal may be: one by its id (a defence, a combination),
 *  or every punch of a kind, since a straight punch is stored without saying jab or cross. */
export const techniquesOf = (key: string): Technique[] =>
  TECHNIQUES.filter((t) => (t.kind ?? t.id) === key);

/** How many times the details name a technique, together with those its key does not tell it
 *  from. */
export const techniqueCount = (s: Session, t: Technique): number =>
  sum(s.blocks.map((b) => b.detail?.[t.kind ?? t.id] ?? 0));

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
  return own(sessions).map((s) => {
    total += sum(s.blocks.map((b) => b.detail?.graded ?? 0));
    return { label: s.day, value: total, session: s.id };
  }).filter((p) => p.value > 0);
}

/** A training's blocks as points: the count of each exercise it held. */
export const blockPoints = (s: Session, name: (b: Block) => string): JournalPoint[] =>
  s.blocks.map((b) => ({ label: name(b), value: b.reps ?? b.sets }));

const tenth = (v: number) => Math.round(v * 10) / 10;
const minutes = (ms: number) => tenth(ms / 60000);

/** What a training says about the words of training, by glossary entry: value and unit. */
export const TERM_SERIES: Record<string, { unit: string; value(s: Session): number }> = {
  rep: { unit: 'opakování', value: (s) => sum(s.blocks.map((b) => b.reps ?? 0)) },
  circle: { unit: 'kruhů', value: (s) => countOf(s, 'circles') },
  set: { unit: 'sérií', value: (s) => sum(s.blocks.filter((b) => b.exercise !== 'shadowbox')
    .map((b) => b.sets)) },
  round: { unit: 'kol', value: (s) => sum(s.blocks.filter((b) => b.exercise === 'shadowbox')
    .map((b) => b.sets)) },
  rest: { unit: 'minut pauzy', value: (s) => minutes(s.totals.restMs) },
  journal: { unit: 'minut práce', value: (s) => minutes(s.totals.workMs) },
  ppm: { unit: 'úderů za minutu', value: (s) => {
    const ms = sum(s.blocks.filter((b) => b.exercise === 'shadowbox').map((b) => b.workMs ?? 0));
    return ms ? Math.round(countOf(s, 'punches') / (ms / 60000)) : 0;
  } },
};
