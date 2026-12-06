import { afterEach, describe, expect, it, vi } from 'vitest';
import { Journal, sessionFromRun, defaultRoutine } from '../../src/store/journal';
import {
  clearDraft, isRunState, loadDraft, saveDraft, type KeyValue,
} from '../../src/workout/draft';
import { buildProgram } from '../../src/workout/program';
import { Runner, cueOf, restoreState, sessionClock } from '../../src/workout/runner';
import { totalsOf } from '../../src/workout/totals';
import { DEFAULT_SETTINGS, type Phase } from '../../src/workout/types';

function memory(): KeyValue & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

/** A clock the test moves by hand, in seconds from a fixed wall-clock origin. */
function clock(origin = Date.UTC(2026, 11, 7, 8, 0, 0)) {
  let t = origin;
  return {
    now: () => t,
    at: (s: number) => (t = origin + s * 1000),
  };
}

const routine = defaultRoutine(DEFAULT_SETTINGS);
const rounds = () =>
  buildProgram({ exercise: 'shadowbox', settings: DEFAULT_SETTINGS }, { countdownS: 0 });

describe('buildProgram', () => {
  it('expands the default routine with a countdown and a gloves-on wait between exercises', () => {
    const p = buildProgram({ routine });
    const shape = p.map((x) => `${x.kind}:${x.exercise}:${x.set}:${x.durationS ?? '-'}`);
    expect(shape).toEqual([
      'countdown:armCircles:0:5',
      'work:armCircles:1:90', 'work:armCircles:1:90', 'rest:armCircles:1:60',
      'work:armCircles:2:90', 'work:armCircles:2:90', 'rest:armCircles:2:60',
      'work:armCircles:3:90', 'work:armCircles:3:90',
      'ready:pushups:0:-',
      'work:pushups:1:-', 'rest:pushups:1:45', 'work:pushups:2:-',
      'ready:shadowbox:0:-',
      'work:shadowbox:1:120', 'rest:shadowbox:1:60',
      'work:shadowbox:2:120', 'rest:shadowbox:2:60',
      'work:shadowbox:3:120',
    ]);
    expect(p.map((x) => x.index)).toEqual(p.map((_, i) => i));
    expect(p[1].direction).toBe('forward');
    expect(p[2].direction).toBe('backward');
    expect(p[10]).toMatchObject({ targetReps: 12, measured: false });
    expect(p[12]).toMatchObject({ targetReps: 8 });
  });

  it('builds one exercise without a countdown and without waits', () => {
    const p = rounds();
    expect(p.map((x) => x.kind)).toEqual(['work', 'rest', 'work', 'rest', 'work']);
    const r = buildProgram({ routine: { ...routine, confirmBetween: false, order: [] } });
    expect(r).toEqual([]);
    const flat = buildProgram({ routine: { ...routine, confirmBetween: false } });
    expect(flat.some((x) => x.kind === 'ready')).toBe(false);
  });
});

describe('Runner: the whole routine, accounted', () => {
  it('records 900 s of work, 285 s of rest, 20 reps, 8 sets and one journal entry', () => {
    const c = clock();
    const r = new Runner(buildProgram({ routine }), { now: c.now, routineId: routine.id });
    expect(r.current().phase.kind).toBe('countdown');
    expect(r.tick()).toBeNull();
    expect(c.at(5) && r.tick()).toBe('start');
    expect(c.at(5 + 90) && r.tick()).toBe('turn');
    expect(c.at(5 + 180) && r.tick()).toBe('rest');
    // The tab was hidden for the rest of the arm circles: one cue for where it lands.
    expect(c.at(5 + 660) && r.tick()).toBe('ready');
    // Three minutes to put the gloves away and get down: never work, never rest.
    c.at(5 + 660 + 180);
    expect(r.confirm()).toBe('start');
    for (let i = 0; i < 12; i++) r.addRep();
    c.at(885);
    expect(r.confirm()).toBe('rest');
    expect(c.at(885 + 45) && r.tick()).toBe('start');
    r.addRep(8);
    c.at(960);
    expect(r.confirm()).toBe('ready');
    c.at(1160);
    expect(r.confirm()).toBe('start');
    expect(c.at(1160 + 120) && r.tick()).toBe('rest');
    expect(c.at(1160 + 480) && r.tick()).toBe('done');
    expect(r.tick()).toBeNull();
    expect(r.done).toBe(true);

    const blocks = r.blocks();
    expect(blocks).toEqual([
      { exercise: 'armCircles', sets: 3, workMs: 540000, restMs: 120000, reps: null },
      { exercise: 'pushups', sets: 2, workMs: null, restMs: 45000, reps: 20 },
      { exercise: 'shadowbox', sets: 3, workMs: 360000, restMs: 120000, reps: null },
    ]);
    expect(r.totals()).toEqual({
      workMs: 900000, restMs: 285000, reps: 20, sets: 8, workIncomplete: true,
    });

    const j = new Journal(memory());
    const s = sessionFromRun(r, { source: 'routine' });
    expect(s.routineId).toBe('default');
    expect(j.save(s).status).toBe('saved');
    expect(j.list()).toHaveLength(1);
    expect(j.weekProgress({ daysPerWeek: 3 }, new Date(c.now())).done).toBe(1);
  });

  it('stopping shadowbox 17 s into round 2 keeps 137 s of work and 60 s of rest', () => {
    const c = clock();
    const p = rounds();
    const r = new Runner(p, { now: c.now });
    c.at(120 + 60 + 17);
    const blocks = r.finish();
    // Round 2 only started: one round completed.
    expect(blocks).toEqual([
      { exercise: 'shadowbox', sets: 1, workMs: 137000, restMs: 60000, reps: null },
    ]);
    expect(r.totals()).toMatchObject({ workMs: 137000, restMs: 60000 });
    expect(r.state.status).toBe('finished');
    expect(r.finish(c.at(999))).toEqual(blocks);
  });

  it('counts only completed sets: a round that just began, half an arm-circle set, no', () => {
    const c = clock();
    // Round 2 started a second ago: one round done.
    const box = new Runner(rounds(), { now: c.now });
    c.at(120 + 60 + 1);
    expect(box.finish()[0].sets).toBe(1);
    // Arm circles: forward done, backward half done: the set is not complete.
    const circles = buildProgram({ exercise: 'armCircles', settings: DEFAULT_SETTINGS },
      { countdownS: 0 });
    const arms = new Runner(circles, { now: c.now });
    c.at(120 + 60 + 1 + 90 + 45);
    expect(arms.finish()[0]).toMatchObject({ sets: 0, workMs: 135000 });
    // Push-ups: a confirmed set counts, an unconfirmed one with reps does not.
    const ups = new Runner(buildProgram({ exercise: 'pushups', settings: DEFAULT_SETTINGS },
      { countdownS: 0 }), { now: c.now });
    ups.addRep(12);
    ups.confirm();
    c.at(120 + 60 + 1 + 90 + 45 + 45);
    ups.tick();
    ups.addRep(3);
    expect(ups.finish()[0]).toMatchObject({ sets: 1, reps: 15 });
  });

  it('a pause after a boundary nobody ticked keeps the work of both phases', () => {
    const c = clock();
    const one = { ...DEFAULT_SETTINGS, armCircles: { sets: 1, forwardS: 60, backwardS: 60,
      restS: 0 } };
    const r = new Runner(buildProgram({ exercise: 'armCircles', settings: one },
      { countdownS: 0 }), { now: c.now });
    // The tab was hidden: no tick since the start; forward ended at 60 s, backward ran 40 s.
    r.pause(c.at(100));
    expect(r.current().phase.direction).toBe('backward');
    expect(r.finish(c.at(500))).toEqual([
      { exercise: 'armCircles', sets: 0, workMs: 100000, restMs: 0, reps: null },
    ]);
    // A pause that lands after the very last phase simply finds the run finished.
    const s = new Runner(rounds().slice(0, 1), { now: c.now });
    s.pause(c.at(500 + 121));
    expect(s.done).toBe(true);
  });

  it('a wall clock set backwards mid-run neither freezes nor rewinds the timer', () => {
    let wall = Date.UTC(2026, 11, 7, 8);
    let mono = 1000;
    const now = sessionClock(() => wall, () => mono);
    const r = new Runner(rounds(), { now });
    mono += 60_000;
    wall -= 3_600_000; // the phone's clock corrected by an hour
    mono += 61_000;
    expect(r.tick()).toBe('rest');
    expect(r.current().elapsedMs).toBe(1000);
    expect(now()).toBe(Date.UTC(2026, 11, 7, 8) + 121_000);
  });

  it('a draft left for hours comes back paused where it was left; a reload continues', () => {
    const c = clock();
    const r = new Runner(rounds(), { now: c.now });
    r.tick(c.at(30));
    const left = r.state;
    expect(left.lastSeenAt).toBe(c.now());
    // Reopened ten hours later: thirty seconds of work, not ten hours.
    const back = restoreState(left, c.at(10 * 3600));
    expect(back.status).toBe('paused');
    const again = new Runner(back.phases, { state: back, now: c.now });
    expect(again.totals()).toMatchObject({ workMs: 30000 });
    again.resume();
    c.at(10 * 3600 + 10);
    expect(again.totals()).toMatchObject({ workMs: 40000 });
    // A reload a moment later keeps running; finished and unseen drafts are left as they are.
    expect(restoreState(left, c.at(60)).status).toBe('running');
    const unseen = { ...left, lastSeenAt: undefined };
    expect(restoreState(unseen, c.at(10 * 3600))).toBe(unseen);
    const paused = { ...left, status: 'paused' as const, pausedAt: c.now() };
    expect(restoreState(paused, c.at(20 * 3600))).toBe(paused);
  });

  it('stopping during a rest drops that rest: it came after the last round', () => {
    const c = clock();
    const p = rounds();
    const r = new Runner(p, { now: c.now });
    c.at(150);
    expect(r.finish()).toEqual([
      { exercise: 'shadowbox', sets: 1, workMs: 120000, restMs: 0, reps: null },
    ]);
  });

  it('one tick across a work-rest boundary after a 75 s gap gives one cue', () => {
    const c = clock();
    const p = rounds();
    const r = new Runner(p, { now: c.now });
    expect(c.at(100) && r.tick()).toBeNull();
    expect(c.at(175) && r.tick()).toBe('rest');
    expect(r.tick()).toBeNull();
    expect(r.current()).toMatchObject({ elapsedMs: 55000, remainingMs: 5000 });
    // The wall clock jumps back: no negative time, no time invented.
    c.at(100);
    expect(r.current().elapsedMs).toBe(0);
    expect(r.tick()).toBeNull();
    expect(r.totals()).toMatchObject({ workMs: 120000, restMs: 0 });
    expect(r.current().remainingMs).toBe(60000);
  });

  it('paused time is never work, and a phase never counts past its length', () => {
    const c = clock();
    const p = rounds();
    const r = new Runner(p, { now: c.now });
    c.at(30);
    r.pause();
    r.pause();
    expect(r.state.status).toBe('paused');
    expect(c.at(600) && r.tick()).toBeNull();
    expect(r.current().elapsedMs).toBe(30000);
    r.resume();
    r.resume();
    expect(r.current().remainingMs).toBe(90000);
    c.at(600 + 90);
    expect(r.tick()).toBe('rest');
    // Paused again with a clock that went backwards: resuming adds no negative pause.
    r.pause(c.at(700));
    r.resume(c.at(650));
    expect(r.current(c.at(700)).elapsedMs).toBe(10000);
    r.pause(c.at(710));
    expect(r.finish(c.at(5000))).toEqual([
      { exercise: 'shadowbox', sets: 1, workMs: 120000, restMs: 0, reps: null },
    ]);
  });
});

describe('Runner: restore and double confirmation', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('a paused push-up set stays paused after a reload; a double confirm counts once', () => {
    const c = clock();
    const store = memory();
    const r = new Runner(buildProgram({ routine }), { now: c.now, runId: 'run-1' });
    c.at(665);
    r.tick();
    c.at(700);
    r.confirm();
    expect(r.current().phase).toMatchObject({ exercise: 'pushups', kind: 'work', set: 1 });
    r.addRep(6);
    r.pause(c.at(720));
    saveDraft(r.state, store);

    const back = new Runner([], { now: c.now, state: loadDraft(store)! });
    c.at(1300);
    expect(back.state.status).toBe('paused');
    expect(back.current()).toMatchObject({ elapsedMs: 20000, remainingMs: null });
    expect(back.state.reps).toEqual({ 10: 6 });
    back.addRep(6);
    const set = back.current().phase.index;
    expect(back.confirm(c.now(), set)).toBe('rest');
    expect(back.confirm(c.now(), set)).toBeNull();
    expect(back.confirm()).toBeNull();
    expect(back.state.log.filter((l) => l.index === set)).toEqual([
      { index: set, startedAt: c.now() - 600000, endedAt: c.now(), elapsedMs: 20000, reps: 12 },
    ]);

    // Second set done, then a reload during the gloves-on wait.
    c.at(1345);
    back.tick();
    back.addRep(8);
    back.confirm(c.at(1380));
    expect(back.current().phase.kind).toBe('ready');
    saveDraft(back.state, store);
    const again = new Runner([], { now: c.now, state: loadDraft(store)! });
    const ready = again.current().phase.index;
    expect(again.confirm(c.at(1500), ready)).toBe('start');
    expect(again.confirm(c.at(1501), ready)).toBeNull();
    expect(again.current().phase).toMatchObject({ exercise: 'shadowbox', set: 1 });
    expect(again.blocks()[1]).toEqual({
      exercise: 'pushups', sets: 2, workMs: null, restMs: 45000, reps: 20,
    });
    again.setReps(10, 11);
    expect(again.totals().reps).toBe(19);
    clearDraft(store);
    expect(loadDraft(store)).toBeNull();
  });

  it('keeps recognition notes, leaves without a record, and reads the default storage', () => {
    const store = memory();
    vi.stubGlobal('localStorage', store);
    const c = clock();
    const p = buildProgram({ exercise: 'pushups', settings: DEFAULT_SETTINGS }, { countdownS: 0 });
    const r = new Runner(p, { now: c.now });
    r.annotate('pushups', { detail: { partials: 1 }, faults: { hipsSag: 2 } });
    r.addRep(3);
    // Three reps counted, but the set is not confirmed yet: no completed set.
    expect(r.blocks()).toEqual([{
      exercise: 'pushups', sets: 0, workMs: null, restMs: 0, reps: 3,
      detail: { partials: 1 }, faults: { hipsSag: 2 },
    }]);
    saveDraft(r.state);
    expect(loadDraft()?.runId).toBe(r.state.runId);
    clearDraft();
    expect(store.data.size).toBe(0);
    r.abandon();
    expect(r.done).toBe(true);
    r.addRep();
    expect(r.confirm()).toBeNull();
    expect(r.tick()).toBeNull();
    expect(r.current().remainingMs).toBeNull();
    expect(new Runner([]).done).toBe(true);
    expect(new Runner(p).state.runId).toMatch(/[0-9a-f-]{36}/);
  });

  it('names a run without crypto.randomUUID', () => {
    vi.stubGlobal('crypto', undefined);
    expect(new Runner([]).state.runId).toMatch(/^run-/);
  });

  it('refuses drafts it does not understand', () => {
    const store = memory();
    const good = new Runner(buildProgram({ routine })).state;
    const variants: unknown[] = [
      null, 'x', { ...good, version: 2 }, { ...good, runId: '' }, { ...good, phases: [] },
      { ...good, phases: [null] }, { ...good, phases: [{ ...good.phases[0], index: 3 }] },
      { ...good, phases: [{ ...good.phases[0], durationS: -1 }] },
      { ...good, index: 99 }, { ...good, pausedAt: 'no' }, { ...good, status: 'lost' },
      { ...good, reps: null },
    ];
    for (const v of variants) expect(isRunState(v)).toBe(false);
    expect(isRunState(good)).toBe(true);
    store.setItem('boxer.draft.v1', '{not json');
    expect(loadDraft(store)).toBeNull();
    store.setItem('boxer.draft.v1', JSON.stringify({ version: 1 }));
    expect(loadDraft(store)).toBeNull();
  });
});

describe('totals and cues', () => {
  it('derives totals and marks untimed work', () => {
    expect(totalsOf([])).toEqual({ workMs: 0, restMs: 0, reps: 0, sets: 0, workIncomplete: false });
    expect(totalsOf([
      { exercise: 'pushups', sets: 0, workMs: null, restMs: 0, reps: null },
    ]).workIncomplete).toBe(false);
    const ph = (kind: Phase['kind'], direction?: Phase['direction']): Phase =>
      ({ index: 0, exercise: 'armCircles', kind, durationS: 1, set: 1, measured: true, direction });
    expect(['countdown', 'work', 'rest', 'ready'].map((k) => cueOf(ph(k as Phase['kind']))))
      .toEqual(['countdown', 'start', 'rest', 'ready']);
    expect(cueOf(ph('work', 'backward'))).toBe('turn');
  });
});
