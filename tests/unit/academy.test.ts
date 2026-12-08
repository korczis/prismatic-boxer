import { describe, expect, it } from 'vitest';
import {
  ACADEMY_KEY, courseKinds, curriculum, depthOf, nextLesson, progress, readTicks, setTick,
} from '../../src/academy/curriculum';
import { TECHNIQUES } from '../../src/analysis/techniques';
import { techniqueKindOf } from '../../src/entities/kinds/refs';
import { buildWorld } from '../../src/entities/registry';
import type { Session } from '../../src/store/types';

const world = buildWorld({ sessions: [] });

/** A storage of one key, as the academy reads and writes it. */
const store = (v?: string) => {
  const m = new Map<string, string>(v === undefined ? [] : [[ACADEMY_KEY, v]]);
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, x: string) => {
    m.set(k, x);
  }, raw: () => m.get(ACADEMY_KEY) };
};

const combo = TECHNIQUES.find((t) => (t.seq?.length ?? 0) > 1)!;
const punch = TECHNIQUES.find((t) => t.kind && !t.seq)!;

describe('the curriculum', () => {
  it('teaches the exercises first, then every technique kind, each a course', () => {
    const kinds = courseKinds(world);
    expect(kinds[0]).toBe('exercise');
    expect(new Set(kinds.slice(1))).toEqual(new Set(TECHNIQUES.map(techniqueKindOf)));
    const courses = curriculum(world, [], new Set());
    expect(courses.map((c) => c.id)).toEqual(kinds);
    for (const c of courses) {
      expect(c.lessons.map((l) => l.id).sort()).toEqual(world.rows(c.id).map((e) => e.id).sort());
    }
  });

  it('puts a combination after the techniques it is made of', () => {
    expect(depthOf(punch)).toBe(0);
    expect(depthOf(combo)).toBeGreaterThan(0);
    const lessons = curriculum(world, [], new Set()).flatMap((c) => c.lessons);
    const at = (id: string) => lessons.findIndex((l) => l.id === id);
    const l = lessons[at(combo.id)];
    expect(l.after.length).toBeGreaterThan(0);
    for (const r of l.after) expect(at(r.id)).toBeLessThan(at(combo.id));
    for (const c of curriculum(world, [], new Set())) {
      expect(c.lessons.map((x) => x.depth)).toEqual([...c.lessons.map((x) => x.depth)].sort());
    }
  });

  it('gives every lesson a page to read, a place to practise and, where one plays, a demo', () => {
    const lessons = curriculum(world, [], new Set()).flatMap((c) => c.lessons);
    for (const l of lessons) {
      expect(l.understand).toMatch(/^#\/k\//);
      expect(l.practise).toMatch(/^#\/trenink\?/);
      expect(l.done).toBeNull();
    }
    expect(lessons.find((l) => l.id === 'pushups')!.practise)
      .toBe('#/trenink?mode=single&ex=pushups');
    expect(lessons.some((l) => l.watch)).toBe(true);
  });

  it('reads done from the journal first, then from the ticks', () => {
    const s = { blocks: [{ exercise: 'pushups', reps: 12 },
      { exercise: 'shadowbox', detail: { [punch.kind ?? punch.id]: 3 } }] } as unknown as Session;
    const lessons = curriculum(world, [s], new Set([`exercise/squats`, `exercise/pushups`]))
      .flatMap((c) => c.lessons);
    const by = (id: string) => lessons.find((l) => l.id === id)!;
    expect(by('pushups')).toMatchObject({ done: 'journal', trainings: 1 });
    expect(by('squats')).toMatchObject({ done: 'ticked', trainings: 0 });
    expect(by(punch.id)).toMatchObject({ done: 'journal', trainings: 1 });
    expect(by('lunges').done).toBeNull();
  });

  it('counts progress and names the next lesson whose prerequisites are done', () => {
    expect(progress([])).toEqual({ done: 0, all: 0, pct: 0 });
    const none = curriculum(world, [], new Set());
    const first = nextLesson(none)!;
    expect(first.after).toEqual([]);
    const every = new Set(none.flatMap((c) => c.lessons).map((l) => `${l.kind}/${l.id}`));
    const all = curriculum(world, [], every);
    expect(nextLesson(all)).toBeNull();
    const p = progress(all.flatMap((c) => c.lessons));
    expect(p).toEqual({ done: p.all, all: p.all, pct: 100 });
    // Everything but a combination's parts: the combination waits for them.
    const parts = new Set(none.flatMap((c) => c.lessons).find((l) => l.id === combo.id)!.after
      .map((r) => `${r.kind}/${r.id}`));
    const blocked = curriculum(world, [], new Set([...every].filter((k) => !parts.has(k)
      && k !== `${techniqueKindOf(combo)}/${combo.id}`)));
    expect(parts.has(`${nextLesson(blocked)!.kind}/${nextLesson(blocked)!.id}`)).toBe(true);
  });
});

describe('the ticks', () => {
  it('are kept on the device as a sorted list, and anything unreadable is none', () => {
    const s = store();
    expect(readTicks(s).size).toBe(0);
    setTick({ kind: 'exercise', id: 'squats' }, true, s);
    setTick({ kind: 'exercise', id: 'lunges' }, true, s);
    expect(s.raw()).toBe('["exercise/lunges","exercise/squats"]');
    expect(setTick({ kind: 'exercise', id: 'lunges' }, false, s))
      .toEqual(new Set(['exercise/squats']));
    expect(readTicks(store('{nope')).size).toBe(0);
    expect(readTicks(store('{"a":1}')).size).toBe(0);
    expect([...readTicks(store('["a",2]'))]).toEqual(['a']);
  });
});
