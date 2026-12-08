import { describe, expect, it } from 'vitest';
import { Journal, sessionFromRun } from '../../src/store/journal';
import type { Session } from '../../src/store/types';
import { counted, countOf, UNIT_WORDS } from '../../src/ui/labels';
import { EXERCISES } from '../../src/vision/types';
import catalogue from '../../src/workout/plans.json';
import {
  activePlan, dayResult, dayTotals, LEVELS, loadPlans, parsePlanRoutineId, planById, planCamera,
  planProgress, planRoutine, planRoutineId, PLANS, stepTarget, validatePlans,
} from '../../src/workout/plans';
import { buildProgram } from '../../src/workout/program';
import { Runner } from '../../src/workout/runner';
import type { KeyValue } from '../../src/workout/draft';

function memory(): KeyValue & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

const clone = () => structuredClone(catalogue) as { plans: Array<Record<string, unknown>> };

describe('the plan catalogue', () => {
  it('is valid, and every plan names only recognised exercises', () => {
    expect(validatePlans(catalogue)).toEqual([]);
    // Something for everybody: more than one plan at every level.
    for (const l of LEVELS) expect(PLANS.filter((p) => p.level === l).length, l).toBeGreaterThan(1);
    for (const p of PLANS) {
      for (const d of p.days) for (const s of d.steps) expect(EXERCISES).toContain(s.exercise);
    }
  });

  it('gives every day of every plan its own focus', () => {
    for (const p of PLANS) {
      const focus = p.days.map((d) => d.focus);
      expect(new Set(focus).size, `${p.id}: no two days share a focus`).toBe(focus.length);
      for (const f of focus) expect(f).toMatch(/^\S.{10,}[.:!]$/);
    }
    const bad = clone();
    delete (bad.plans[0].days as Array<Record<string, unknown>>)[0].focus;
    (bad.plans[0].days as Array<Record<string, unknown>>)[1].focus = ' ';
    expect(validatePlans(bad)).toEqual(['plan zacatecnik day 1: no focus',
      'plan zacatecnik day 2: no focus']);
  });

  it('uses every exercise the app recognises', () => {
    const used = new Set(PLANS.flatMap((p) => p.days.flatMap((d) => d.steps
      .map((s) => s.exercise))));
    expect(EXERCISES.filter((e) => !used.has(e))).toEqual([]);
  });

  it('starts every day with a warm-up, as the glossary says', () => {
    for (const p of PLANS) {
      for (const d of p.days) {
        expect(['armCircles', 'jumpingJacks'], p.id).toContain(d.steps[0].exercise);
      }
    }
  });

  it('grows within a plan: no plan ends easier than it starts', () => {
    for (const p of PLANS) {
      const first = dayTotals(p, 0);
      const last = dayTotals(p, p.days.length - 1);
      expect(last.workS + last.reps + last.squats, p.id)
        .toBeGreaterThanOrEqual(first.workS + first.reps + first.squats);
    }
  });

  it('refuses a plan that names an unknown exercise, and says where', () => {
    const bad = clone();
    (bad.plans[0].days as Array<{ steps: Array<Record<string, unknown>> }>)[1].steps[0]
      .exercise = 'burpees';
    expect(validatePlans(bad)).toEqual(['plan zacatecnik day 2: unknown exercise burpees']);
    expect(() => loadPlans(bad)).toThrow(/unknown exercise burpees/);
  });

  it('refuses every other defect it can name', () => {
    expect(validatePlans(null)).toEqual(['no plans']);
    expect(validatePlans({ plans: [] })).toEqual(['no plans']);
    const bad = clone();
    const p = bad.plans[0];
    p.id = 'Bad Id';
    p.name = ' ';
    p.level = 'olympic';
    delete p.confirmBetween;
    const days = p.days as Array<{ steps: Array<Record<string, unknown>> }>;
    days[0].steps[0].sets = 0;
    days[0].steps[0].restS = -1;
    days[0].steps[1].sets = [];
    days[0].steps[1].restS = 99999;
    days[0].steps[2].rounds = 1.5;
    days[0].steps[2].roundS = '60';
    days[1].steps.push({ ...days[1].steps[0] });
    days[2].steps = [];
    bad.plans[1].id = bad.plans[2].id;
    bad.plans[3].days = [];
    const errors = validatePlans(bad);
    expect(errors).toEqual(expect.arrayContaining([
      'plan Bad Id: bad id',
      'plan Bad Id: no name',
      'plan Bad Id: unknown level',
      'plan Bad Id: confirmBetween missing',
      'plan Bad Id day 1: armCircles.sets is not valid',
      'plan Bad Id day 1: armCircles.restS is not valid',
      'plan Bad Id day 1: pushups.sets is not valid',
      'plan Bad Id day 1: pushups.restS is not valid',
      'plan Bad Id day 1: shadowbox.rounds is not valid',
      'plan Bad Id day 1: shadowbox.roundS is not valid',
      'plan Bad Id day 2: armCircles twice',
      'plan Bad Id day 3: no steps',
      'plan boxerska-kondice: duplicate id',
      'plan prestavka-u-stolu: no days',
    ]));
    expect(validatePlans({ plans: [{ id: 'x', name: 'x', summary: 'x', level: 'break',
      confirmBetween: true, days: [{}] }] })).toEqual(['plan x day 1: no focus',
      'plan x day 1: no steps']);
  });
});

describe('a plan day', () => {
  const beginner = planById('zacatecnik')!;
  const desk = planById('prestavka-u-stolu')!;

  it('runs as a routine with its own targets over the defaults', () => {
    const r = planRoutine(beginner, 1);
    expect(r.id).toBe('plan:zacatecnik:2');
    expect(r.order).toEqual(['armCircles', 'pushups', 'shadowbox']);
    expect(r.settings.pushups.sets).toEqual([6, 6, 5]);
    expect(r.settings.armCircles.forwardS).toBe(45);
    expect(r.confirmBetween).toBe(true);
    const phases = buildProgram({ routine: r });
    expect(phases.filter((p) => p.kind === 'ready')).toHaveLength(2);
    expect(planRoutine(desk, 0).confirmBetween).toBe(false);
  });

  it('derives where the camera goes, and what a day amounts to', () => {
    expect(planCamera(beginner)).toBe('room');
    expect(planCamera(desk)).toBe('desk');
    // Day 1 of the desk break: 45 s forward + 45 s backward, one 60 s round; no rest between
    // sets of one set, none after the last.
    expect(dayTotals(desk, 0)).toEqual({ workS: 150, restS: 0, reps: 0, squats: 0 });
    expect(dayTotals(beginner, 0)).toEqual({ workS: 2 * 60 + 2 * 60, restS: 30 + 60 + 45,
      reps: 10, squats: 0 });
    expect(stepTarget({ exercise: 'shadowbox', rounds: 3, roundS: 60, restS: 30 }))
      .toEqual({ sets: 3, reps: null });
  });

  it('names its plan and day in the routine id, and nothing else does', () => {
    expect(planRoutineId(desk, 1)).toBe('plan:prestavka-u-stolu:2');
    expect(parsePlanRoutineId('plan:prestavka-u-stolu:2')).toEqual({ plan: desk, day: 1 });
    for (const id of [undefined, 'default', 'plan:nope:1', 'plan:zacatecnik:9',
      'plan:zacatecnik:0', 'plan:zacatecnik:x']) {
      expect(parsePlanRoutineId(id)).toBeNull();
    }
  });
});

/** A finished run of a plan day, as the training view saves it. */
function run(plan = planById('prestavka-u-stolu')!, day = 0, at = 0, endEarly = false): Session {
  let now = Date.UTC(2026, 11, 7, 7, 0, 0) + at;
  const r = new Runner(buildProgram({ routine: planRoutine(plan, day) }, { countdownS: 0 }), {
    now: () => now,
    routineId: planRoutineId(plan, day),
  });
  now += endEarly ? 30_000 : 1000 * 1000;
  r.tick();
  r.finish();
  const s = sessionFromRun(r, { source: 'routine', now });
  return { ...s, hash: 'x' };
}

describe('progress through a plan, from the journal', () => {
  const desk = planById('prestavka-u-stolu')!;

  it('counts a day as met when every step reached its sets and reps', () => {
    const p0 = planProgress(desk, []);
    expect(p0).toMatchObject({ met: 0, next: 0 });
    const short = run(desk, 0, 0, true);
    const done = run(desk, 0, 5000);
    const p1 = planProgress(desk, [short]);
    expect(p1.days[0]).toMatchObject({ met: false, session: short });
    expect(p1.days[0].steps[0]).toMatchObject({ exercise: 'armCircles', sets: 0, plannedSets: 1 });
    expect(p1.next).toBe(0);
    // The best record of a day counts, whichever came last.
    const p2 = planProgress(desk, [done, short]);
    expect(p2.days[0].met).toBe(true);
    expect(p2.next).toBe(1);
    const p3 = planProgress(desk, [done, run(desk, 1, 9000)]);
    expect(p3).toMatchObject({ met: 2, next: null });
  });

  it('judges push-up reps against the target', () => {
    const beginner = planById('zacatecnik')!;
    const blocks = [
      { exercise: 'armCircles' as const, sets: 2, workMs: 1, restMs: 0, reps: null },
      { exercise: 'pushups' as const, sets: 2, workMs: null, restMs: 0, reps: 9 },
      { exercise: 'shadowbox' as const, sets: 2, workMs: 1, restMs: 0, reps: null },
    ];
    const s = { ...run(), routineId: planRoutineId(beginner, 0), blocks };
    const r = dayResult(beginner, 0, s);
    expect(r.met).toBe(false);
    expect(r.steps[1]).toMatchObject({ reps: 9, plannedReps: 10, met: false });
    blocks[1].reps = 10;
    expect(dayResult(beginner, 0, s).met).toBe(true);
  });

  it('knows the plan of the latest training that followed one', () => {
    expect(activePlan([])).toBeNull();
    const other = { ...run(), routineId: 'default', startedAt: '2026-12-09T07:00:00.000Z' };
    const a = { ...run(), startedAt: '2026-12-08T07:00:00.000Z' };
    const b = { ...run(planById('zacatecnik')!, 0), startedAt: '2026-12-07T07:00:00.000Z' };
    expect(activePlan([b, other, a])).toBe(desk);
  });

  it('is kept by the journal as any routine record is, in local storage only', () => {
    const storage = memory();
    const j = new Journal(storage);
    const s = run();
    const { hash: _h, ...record } = s;
    expect(j.save(record).status).toBe('saved');
    expect(planProgress(desk, j.list()).days[0].met).toBe(true);
    expect([...storage.data.keys()]).toEqual(['boxer.journal.v1']);
  });
});

describe('counted words of plans', () => {
  it('agree with the number', () => {
    expect([1, 2, 5].map((n) => counted('set', n))).toEqual(['1 série', '2 série', '5 sérií']);
    expect([1, 3, 8].map((n) => counted('round', n))).toEqual(['1 kolo', '3 kola', '8 kol']);
    expect(counted('trainingOf', 3)).toBe('3 tréninků');
    expect(counted('trainingOf', 1)).toBe('1 tréninku');
    expect(counted('fault', 2)).toBe('2 chyby');
    expect(countOf('pushups', 3)).toBe('3 kliky');
    expect(Object.values(UNIT_WORDS).every((w) => w.length === 3)).toBe(true);
  });
});
