import { describe, expect, it } from 'vitest';
import { demoOfExercise } from '../../src/analyser/run';
import { Coach, type SessionSummary } from '../../src/analysis/coach';
import { SignalMeter } from '../../src/analysis/quality';
import { programmeAt, PROGRAMMES, type Motion, type Segment } from '../../src/demo/synth';
import { demoTrace } from '../../src/replay/demo';
import { decodeFrame } from '../../src/replay/trace';
import { hashSession } from '../../src/store/journal';
import type { Session } from '../../src/store/types';
import { sessionFromSummary } from '../../src/ui/adapters';
import { EXERCISES, type Exercise } from '../../src/vision/types';
import { buildProgram } from '../../src/workout/program';
import { Runner } from '../../src/workout/runner';
import {
  autoSet, earlier, faultRate, isClean, lastSet, rowSeen, runSet, setId, SetTally, summarise,
  type SetResult, type SetSummary,
} from '../../src/workout/summary';
import { totalsOf } from '../../src/workout/totals';
import { DEFAULT_SETTINGS, type Block } from '../../src/workout/types';

const DAY = 86_400_000;
const START = Date.parse('2026-11-01T07:00:00Z');

/** A journal record of `block`, `day` days after START. */
function record(day: number, block: Partial<Block>, source: Session['source'] = 'camera'): Session {
  const blocks = [{ exercise: 'pushups' as Exercise, sets: 1, workMs: null, restMs: 0, reps: 10,
    ...block }];
  const at = new Date(START + day * DAY).toISOString();
  const s = { id: `s${day}-${source}`, startedAt: at, day: at.slice(0, 10), source, blocks,
    totals: totalsOf(blocks) };
  return { ...s, hash: hashSession(s) };
}

const set = (x: Partial<SetResult> = {}): SetResult => ({ exercise: 'pushups', demo: false,
  count: 10, reps: 10, workMs: null, faults: {}, watched: true, seen: true, ...x });

/**
 * Replays a recorded trace through the coach in automatic mode, as a camera would feed it, with
 * poses `lag` ms late, and gives the first set it closes with what the summary saw of it.
 */
function replaySet(programme: Segment[], lag = 0): { summary: SessionSummary; tally: SetTally } {
  const coach = new Coach();
  const meter = new SignalMeter();
  let tally = new SetTally();
  for (const raw of demoTrace(programme).frames) {
    const f = decodeFrame(raw);
    tally.frame(f, meter.push(raw[0], lag).scoreable === true);
    for (const e of coach.update(f, raw[0])) {
      if (e.type === 'end') return { summary: e.summary, tally };
      if (e.type === 'start') tally = new SetTally();
      tally.note(e);
    }
  }
  throw new Error('the replay closed no set');
}

/** The journal record the app writes of a replayed set, `day` days after START. */
function recorded(day: number, summary: SessionSummary): Session {
  const s = sessionFromSummary(summary, { source: 'camera', id: `r${day}`,
    startedAt: new Date(START + day * DAY) });
  return { ...s, hash: hashSession(s) };
}

const REST: Segment = { motion: 'idle', ms: 12000 };
const setOf = (...parts: Array<[Motion, number]>): Segment[] =>
  [{ motion: 'idle', ms: 1000 }, ...parts.map(([motion, ms]) => ({ motion, ms })), REST];

describe('ten replayed sessions (I013)', () => {
  // Push-ups day by day; every number below is written by hand from the programme: a push-up
  // takes 2 s, a sagging one is a rep with one fault, a shallow one is a fault and no rep.
  const SESSIONS: Array<{ programme: Segment[]; reps: number; faults: Record<string, number> }> = [
    { programme: setOf(['pushupsSag', 8000], ['pushupsShallow', 4000]), reps: 4,
      faults: { hipsSag: 4, shallow: 2 } },
    { programme: setOf(['pushups', 10000]), reps: 5, faults: {} },
    { programme: setOf(['pushupsShallow', 6000], ['pushups', 12000]), reps: 6,
      faults: { shallow: 3 } },
    { programme: setOf(['pushups', 12000], ['pushupsSag', 4000]), reps: 8, faults: { hipsSag: 2 } },
    { programme: setOf(['pushups', 14000]), reps: 7, faults: {} },
    { programme: setOf(['pushupsSag', 6000], ['pushupsShallow', 10000]), reps: 3,
      faults: { hipsSag: 3, shallow: 5 } },
    { programme: setOf(['pushups', 16000]), reps: 8, faults: {} },
    { programme: setOf(['pushups', 18000], ['pushupsSag', 2000]), reps: 10,
      faults: { hipsSag: 1 } },
    { programme: setOf(['pushupsSag', 10000]), reps: 5, faults: { hipsSag: 5 } },
    { programme: setOf(['pushups', 18000]), reps: 9, faults: {} },
  ];
  const FIX = ['hipsSag', null, 'shallow', 'hipsSag', null, 'shallow', null, 'hipsSag', 'hipsSag',
    null];
  // The last clean set is 5, then 7, 8 and 9 reps.
  const TARGET = [null, 6, 6, 6, 8, 8, 9, 9, 9, 10];

  const journal: Session[] = [];
  const out: Array<{ s: SetSummary; set: SetResult }> = SESSIONS.map(({ programme }, day) => {
    const { summary, tally } = replaySet(programme);
    const rec = recorded(day, summary);
    const result = autoSet(rec, summary.count, tally);
    const s = summarise([result], journal, Date.parse(rec.startedAt));
    journal.push(rec);
    return { s, set: result };
  });

  it('replays what the programmes hold', () => {
    expect(out).toHaveLength(10);
    expect(out.map(({ set: x }) => ({ reps: x.reps, faults: x.faults, seen: x.seen })))
      .toEqual(SESSIONS.map(({ reps, faults }) => ({ reps, faults, seen: true })));
  });

  it('gives exactly one fix: the most frequent fault, or that there is none', () => {
    expect(out.map(({ s }) => (s.fix.kind === 'fault' ? s.fix.fault : null))).toEqual(FIX);
    expect(out.filter(({ s }) => s.fix.kind === 'none')).toHaveLength(FIX.filter((f) => !f).length);
  });

  it('gives a trend equal to the difference computed from the programmes', () => {
    expect(out[0].s.trend).toEqual({ kind: 'none', why: 'first' });
    const per10 = SESSIONS.map(({ reps, faults }) =>
      Number(((10 * Object.values(faults).reduce((a, b) => a + b, 0)) / reps).toFixed(1)));
    expect(per10).toEqual([15, 0, 5, 2.5, 0, 26.7, 0, 1, 10, 0]);
    for (let i = 1; i < out.length; i++) {
      expect(out[i].s.trend).toEqual({ kind: 'change', per: 'reps', now: per10[i],
        before: per10[i - 1], diff: Number((per10[i] - per10[i - 1]).toFixed(1)) });
    }
  });

  it('gives the last clean set plus one as the next target', () => {
    expect(out.map(({ s }) => s.target?.count ?? null)).toEqual(TARGET);
    expect(out[3].s.target).toEqual({ count: 6, from: 5, day: '2026-11-02' });
    expect(out[4].s.target).toEqual({ count: 8, from: 7, day: null });
  });

  it('shows no trend and takes no target from a set with a poor signal', () => {
    const { summary, tally } = replaySet(SESSIONS[9].programme, 250);
    const rec = recorded(10, summary);
    const low = autoSet(rec, summary.count, tally);
    expect(low).toMatchObject({ count: 9, watched: true, seen: false });
    const s = summarise([low], journal, Date.parse(rec.startedAt));
    expect(s.trend).toEqual({ kind: 'none', why: 'low' });
    expect(s.fix).toEqual({ kind: 'camera' });
    expect(s.target, 'the clean set of the day before stands').toMatchObject({ count: 10,
      day: '2026-11-10' });
  });
});

describe('every exercise the coach counts', () => {
  for (const ex of EXERCISES) {
    it(`${ex}: a clean set raises the target by one`, () => {
      // As long as the demo plays it: whole reps, not one cut short into a shallow one.
      const [, { motion, ms }] = PROGRAMMES[demoOfExercise(ex)];
      const { summary, tally } = replaySet(setOf([motion, ms]));
      const rec = recorded(1, summary);
      const s = summarise([autoSet(rec, summary.count, tally)], [record(0, rec.blocks[0])],
        Date.parse(rec.startedAt));
      expect(s.set.exercise).toBe(ex);
      expect(s.fix).toEqual({ kind: 'none' });
      expect(s.trend).toMatchObject({ kind: 'change', diff: 0,
        per: s.set.reps === null ? 'minute' : 'reps' });
      expect(s.target!.count).toBe(summary.count + 1);
    });
  }
});

describe('the rules of a summary', () => {
  const since = START + 100 * DAY;

  it('breaks a tie by the last session, then by what was seen first', () => {
    const tied = set({ faults: { hipsSag: 2, shallow: 2 } });
    expect(summarise([tied], [], since).fix).toEqual({ kind: 'fault', fault: 'hipsSag', times: 2 });
    expect(summarise([tied], [record(1, { faults: { shallow: 1 } })], since).fix)
      .toEqual({ kind: 'fault', fault: 'shallow', times: 2 });
  });

  it('keeps the demo athlete and the person apart, both ways', () => {
    const detail = { reps: 30 };
    const sessions = [record(1, { reps: 30, detail }, 'demo'),
      record(2, { reps: 4, detail: { reps: 4 } })];
    const bad = { faults: { hipsSag: 1 } };
    const own = summarise([set({ demo: true }), set(bad)], sessions, since);
    expect(own.target).toMatchObject({ count: 5, day: '2026-11-03' });
    expect(own.last!.session.id).toBe('s2-camera');
    expect(summarise([set({ ...bad, demo: true })], sessions, since).target!.count).toBe(31);
    expect(summarise([set(bad)], [sessions[0]], since)).toMatchObject({ last: null, target: null,
      trend: { kind: 'none', why: 'first' } });
  });

  it('reads earlier sessions of the same exercise only, newest first', () => {
    const sessions = [record(1, {}), record(3, {}), record(2, { exercise: 'squats' }),
      record(101, {})];
    expect(earlier(sessions, 'pushups', false, since).map((r) => r.session.id))
      .toEqual(['s3-camera', 's1-camera']);
  });

  it('takes no target from a record that is not one clean set the camera saw', () => {
    const seen = { detail: { reps: 10 } };
    const bad = set({ faults: { shallow: 1 } });
    const target = (b: Partial<Block>) => summarise([bad], [record(1, b)], since).target;
    expect(target(seen)).toMatchObject({ count: 11 });
    expect(target({ ...seen, sets: 2 }), 'two sets: their counts are not kept').toBeNull();
    expect(target({ ...seen, restMs: 45000 }), 'a second set was begun').toBeNull();
    expect(target({ ...seen, faults: { shallow: 1 } })).toBeNull();
    expect(target({}), 'tapped by hand').toBeNull();
    expect(target({ detail: { reps: 8 } }), 'two reps added by hand').toBeNull();
    expect(target({ reps: 0, detail: { partials: 2 } })).toBeNull();
  });

  it('compares nothing with a session no camera judged, or in which nothing was done', () => {
    const why = (b: Partial<Block>) => summarise([set()], [record(1, b)], since).trend;
    expect(why({})).toEqual({ kind: 'none', why: 'last-unseen' });
    expect(why({ reps: 0, faults: { shallow: 3 } })).toEqual({ kind: 'none', why: 'last-unseen' });
    expect(summarise([set({ count: 0, reps: 0 })], [record(1, {})], since).trend)
      .toEqual({ kind: 'none', why: 'low' });
    const [r] = earlier([record(1, { faults: { shallow: 1 } })], 'pushups', false, since);
    expect(rowSeen(r), 'a record from before detail.reps was kept').toBe(true);
  });

  it('rates faults per ten reps or per minute', () => {
    expect(faultRate({ reps: 12, workMs: null, faults: { a: 2, b: 1 } })).toBe(2.5);
    expect(faultRate({ reps: null, workMs: 90000, faults: { a: 2 } })).toBe(1.3);
    expect(faultRate({ reps: null, workMs: null, faults: { a: 2 } })).toBeNull();
  });

  it('a set is clean only when it was seen, counted and without a fault', () => {
    expect(isClean(set())).toBe(true);
    expect(isClean(set({ seen: false }))).toBe(false);
    expect(isClean(set({ count: 0 }))).toBe(false);
    expect(isClean(set({ faults: { shallow: 1 } }))).toBe(false);
  });
});

describe('the sets of a run', () => {
  const S = 1000;
  const run = (exercise: Exercise) => {
    let t = START;
    const r = new Runner(buildProgram({ exercise, settings: DEFAULT_SETTINGS }, { countdownS: 5 }),
      { now: () => t });
    return { r, wait: (s: number) => { t += s * S; r.tick(); } };
  };
  const good = programmeAt([{ motion: 'pushups', ms: 2000 }], 0);

  it('ends a push-up set when it is confirmed, and an unfinished one never', () => {
    const { r, wait } = run('pushups');
    expect(lastSet(r.state)).toBeNull();
    wait(5);
    r.addRep(11);
    expect(lastSet(r.state)).toBeNull();
    wait(30);
    r.confirm();
    const done = lastSet(r.state)!;
    expect(done).toMatchObject({ reps: 11, workMs: 30000 });
    expect(setId(done.phase)).toBe('pushups:1');
    wait(45);
    r.addRep(3);
    r.finish();
    expect(lastSet(r.state)!.phase.set, 'the second set was cut short').toBe(1);

    const tally = new SetTally();
    expect(runSet(done, r.blocks()[0], tally, false)).toMatchObject({ watched: false, seen: false,
      reps: 11, count: 11, workMs: null });
    tally.frame(good, true);
    for (let i = 0; i < 10; i++) tally.note({ type: 'action' });
    expect(runSet(done, r.blocks()[0], tally, false).seen, 'one rep added by hand').toBe(false);
    tally.note({ type: 'action' });
    expect(runSet(done, r.blocks()[0], tally, true)).toMatchObject({ seen: true, demo: true });
  });

  it('makes one set of both arm-circle directions, counted by the camera', () => {
    const { r, wait } = run('armCircles');
    wait(5 + 90);
    expect(lastSet(r.state)).toBeNull();
    wait(90);
    const done = lastSet(r.state)!;
    const tally = new SetTally();
    tally.frame(good, true);
    tally.note({ type: 'action' });
    tally.note({ type: 'fault', fault: 'bentArms' });
    expect(runSet(done, r.blocks()[0], tally, false)).toEqual({ exercise: 'armCircles',
      demo: false, count: 1, reps: null, workMs: 180000, faults: { bentArms: 1 }, watched: true,
      seen: true });
  });

  it('a set is seen when half of its frames are good and it was watched from its start', () => {
    const half = new SetTally();
    half.frame(good, true);
    half.note({ type: 'action' });
    half.frame(null, true);
    expect(half.seen()).toBe(true);
    half.frame(good, false);
    expect(half.seen(), 'one good frame of three').toBe(false);
    expect(half.seen(true), 'up to the last action every frame was good').toBe(true);
    const reloaded = new SetTally(true);
    reloaded.frame(good, true);
    expect(reloaded.seen()).toBe(false);
  });
});
