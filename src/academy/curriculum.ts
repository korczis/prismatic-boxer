import { TECHNIQUES, type Technique } from '../analysis/techniques';
import { stepTechnique } from '../guides/techniques';
import { exerciseCount, techniqueCount } from '../entities/journal';
import { techniqueKindOf } from '../entities/kinds/refs';
import type { World } from '../entities/registry';
import { entityHref } from '../entities/route';
import type { Entity, Link, Ref } from '../entities/types';
import type { Session } from '../store/types';
import { href } from '../ui/router';
import type { Exercise } from '../vision/types';

/**
 * The academy: a course per kind the person can learn by moving (the exercises, then every
 * technique kind), its lessons the kind's rows. Nothing is typed here: the courses are the
 * registry's kinds, a combination's lessons come after the techniques it is made of (TECHNIQUES
 * `seq`), and a lesson is done when the journal holds a training of it, or when the person ticked
 * it on this device (a stance is never stored, so only a tick finishes it).
 */

/** Where the ticks are kept: this device only, a list of `kind/id`. */
export const ACADEMY_KEY = 'boxer.academy.v1';

export type Done = 'journal' | 'ticked' | null;

export interface Lesson extends Ref {
  title: string;
  summary: string;
  entity: Entity;
  /** The lessons to take first: the techniques a combination is made of. */
  after: Ref[];
  /** How deep in the chain of prerequisites: 0 for a lesson that needs none. */
  depth: number;
  /** Read it, see it done by the demo athlete, try it in front of the camera. */
  understand: string;
  watch: Link | null;
  practise: string;
  /** How many trainings of the journal hold it. */
  trainings: number;
  done: Done;
}

export interface Course {
  id: string;
  title: string;
  intro: string;
  lessons: Lesson[];
}

const keyOf = (r: Ref): string => `${r.kind}/${r.id}`;

/** The techniques a combination is made of: its punches and the footwork that closes it. */
const partsOf = (t: Technique): Technique[] => [...new Set((t.seq ?? []).map(stepTechnique))];

const depths = new Map<string, number>();
/** How many prerequisites deep a technique is: a punch 0, a combination of punches 1, … */
export function depthOf(t: Technique): number {
  let d = depths.get(t.id);
  if (d === undefined) {
    d = Math.max(-1, ...partsOf(t).filter((p) => p.id !== t.id).map(depthOf)) + 1;
    depths.set(t.id, d);
  }
  return d;
}

/** The kinds the academy teaches, in the registry's order: the exercises and the techniques. */
export function courseKinds(w: World): string[] {
  const techniques = new Set(TECHNIQUES.map(techniqueKindOf));
  return w.kinds.filter((k) => k.id === 'exercise' || techniques.has(k.id)).map((k) => k.id);
}

/** How many trainings of the journal hold a row: an exercise's reps, a technique's punches. */
function trainingsOf(e: Entity, sessions: readonly Session[]): number {
  if (e.kind === 'exercise') {
    return sessions.filter((s) => exerciseCount(s, e.id as Exercise) > 0).length;
  }
  const t = TECHNIQUES.find((x) => x.id === e.id);
  return t ? sessions.filter((s) => techniqueCount(s, t) > 0).length : 0;
}

/** Where to try a row in front of the camera: an exercise on its own, a technique in auto. */
const practiseOf = (e: Entity): string => (e.kind === 'exercise'
  ? href('/trenink', { mode: 'single', ex: e.id })
  : href('/trenink', { mode: 'auto' }));

function lessonOf(e: Entity, sessions: readonly Session[], ticks: ReadonlySet<string>): Lesson {
  const t = e.kind === 'exercise' ? undefined : TECHNIQUES.find((x) => x.id === e.id);
  const trainings = trainingsOf(e, sessions);
  return {
    kind: e.kind,
    id: e.id,
    title: e.title,
    summary: e.summary,
    entity: e,
    after: t ? partsOf(t).filter((p) => p.id !== t.id)
      .map((p) => ({ kind: techniqueKindOf(p), id: p.id })) : [],
    depth: t ? depthOf(t) : 0,
    understand: entityHref(e),
    watch: e.demo ?? null,
    practise: practiseOf(e),
    trainings,
    done: trainings > 0 ? 'journal' : ticks.has(keyOf(e)) ? 'ticked' : null,
  };
}

/** Every course, its lessons ordered by depth and then by their table's order. */
export function curriculum(w: World, sessions: readonly Session[],
  ticks: ReadonlySet<string>): Course[] {
  return courseKinds(w).map((id) => {
    const k = w.kind(id)!;
    const lessons = w.rows(id).map((e) => lessonOf(e, sessions, ticks))
      .map((l, i) => [l, i] as const)
      .sort(([a, i], [b, j]) => a.depth - b.depth || i - j)
      .map(([l]) => l);
    return { id, title: k.title, intro: k.intro, lessons };
  }).filter((c) => c.lessons.length);
}

/** Done and all, over some lessons. */
export function progress(lessons: readonly Lesson[]): { done: number; all: number; pct: number } {
  const done = lessons.filter((l) => l.done).length;
  return { done, all: lessons.length, pct: lessons.length ? Math.round(100 * done / lessons.length)
    : 0 };
}

/** The next lesson to take: the first not done whose prerequisites are all done. */
export function nextLesson(courses: readonly Course[]): Lesson | null {
  const all = courses.flatMap((c) => c.lessons);
  const done = new Set(all.filter((l) => l.done).map(keyOf));
  return all.find((l) => !l.done && l.after.every((r) => done.has(keyOf(r)))) ?? null;
}

/** The ticks kept on this device; anything unreadable is none. */
export function readTicks(s: Pick<Storage, 'getItem'> = localStorage): Set<string> {
  try {
    const v: unknown = JSON.parse(s.getItem(ACADEMY_KEY) ?? '[]');
    return new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}

/** Ticks a lesson or takes the tick back, and keeps the list. */
export function setTick(r: Ref, on: boolean,
  s: Pick<Storage, 'getItem' | 'setItem'> = localStorage): Set<string> {
  const ticks = readTicks(s);
  if (on) ticks.add(keyOf(r));
  else ticks.delete(keyOf(r));
  s.setItem(ACADEMY_KEY, JSON.stringify([...ticks].sort()));
  return ticks;
}
