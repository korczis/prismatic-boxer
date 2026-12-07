import { describe, expect, it } from 'vitest';
import type { CoachEvent } from '../../src/analysis/coach';
import { kneeAngle, SQUAT_DOWN, SQUAT_UP, SquatAnalyzer } from '../../src/analysis/squats';
import { pose, PROGRAMMES, SQUAT_MS, truthCount } from '../../src/demo/synth';
import { Journal } from '../../src/store/journal';
import { buildProgram } from '../../src/workout/program';
import { DEFAULT_SETTINGS } from '../../src/workout/types';
import { countsReps, EXERCISES, LM } from '../../src/vision/types';
import { coach, feed, frames, upperBody } from './helpers';

const ends = (events: CoachEvent[]) =>
  events.flatMap((e) => (e.type === 'end' ? [e.summary] : []));

describe('squats', () => {
  it('counts every full squat of the demo athlete, with its depth and duration', () => {
    const a = new SquatAnalyzer();
    const ev = feed(a, frames('squats', 5 * SQUAT_MS + 200));
    const s = a.snapshot();
    expect(s.reps).toBe(5);
    expect(s.reps).toBe(truthCount('squats', 5 * SQUAT_MS + 200).count);
    expect(s.partials).toBe(0);
    expect(ev.filter((e) => e.type === 'fault')).toEqual([]);
    const reps = ev.flatMap((e) => (e.type === 'rep' ? [e] : []));
    expect(reps.every((r) => r.depth <= SQUAT_DOWN)).toBe(true);
    // From leaving the top to standing again: the knees spend most of a rep bent.
    expect(s.lastRepMs).toBeGreaterThan(SQUAT_MS / 2);
    expect(s.lastRepMs).toBeLessThan(SQUAT_MS);
    expect(s.kneeAngle).not.toBeNull();
  });

  it('flags shallow squats and does not count them', () => {
    const a = new SquatAnalyzer();
    feed(a, frames('squatsShallow', 5 * SQUAT_MS + 200));
    expect(a.snapshot().reps).toBe(0);
    expect(a.snapshot().partials).toBe(5);
    expect(a.snapshot().faults.shallowSquat).toBe(5);
    expect(truthCount('squatsShallow', 10000).count).toBe(0);
  });

  it('stands at the top of a squat and bends at the bottom', () => {
    expect(kneeAngle(pose('squats', 0)!)).toBeGreaterThanOrEqual(SQUAT_UP);
    expect(kneeAngle(pose('squats', SQUAT_MS / 2)!)).toBeLessThanOrEqual(SQUAT_DOWN);
  });

  it('keeps the feet on the floor in the picture while the hips drop', () => {
    const y = (t: number, j: number) => pose('squats', t)!.image[j].y;
    for (const ankle of [LM.lAnkle, LM.rAnkle]) {
      expect(Math.abs(y(SQUAT_MS / 2, ankle) - y(0, ankle))).toBeLessThan(0.005);
    }
    expect(y(SQUAT_MS / 2, LM.lHip) - y(0, LM.lHip)).toBeGreaterThan(0.08);
  });

  it('counts nothing when the legs are not seen, nor in a plank', () => {
    expect(kneeAngle(upperBody([pose('squats', 0)])[0]!)).toBeNull();
    const desk = new SquatAnalyzer();
    feed(desk, upperBody(frames('squats', 10000)));
    expect(desk.snapshot()).toMatchObject({ reps: 0, phase: 'unknown', kneeAngle: null });
    const plank = new SquatAnalyzer();
    feed(plank, frames('pushups', 10000));
    expect(plank.snapshot().reps).toBe(0);
    expect(feed(new SquatAnalyzer(), [null])).toEqual([]);
  });

  it('is not counted by the other analysers, and counts none of their motions', () => {
    for (const motion of ['pushups', 'circlesForward', 'shadowbox', 'idle'] as const) {
      const a = new SquatAnalyzer();
      feed(a, frames(motion, 10000));
      expect(a.snapshot().reps).toBe(0);
    }
  });

  it('is recognised by the coach and closed as one session', () => {
    const { events } = coach(PROGRAMMES.squats);
    expect(events.flatMap((e) => (e.type === 'start' ? [e.exercise] : []))).toEqual(['squats']);
    const { events: closed } = coach([...PROGRAMMES.squats, { motion: 'idle', ms: 12000 }]);
    const [s] = ends(closed);
    expect(s.exercise).toBe('squats');
    expect(s.count).toBe(8);
  });

  it('reports shallow squats inside their session', () => {
    const { events } = coach([
      { motion: 'idle', ms: 1000 },
      { motion: 'squats', ms: 3 * SQUAT_MS },
      { motion: 'squatsShallow', ms: 2 * SQUAT_MS },
      { motion: 'idle', ms: 12000 },
    ]);
    const [s] = ends(events);
    expect(s.exercise).toBe('squats');
    expect(s.count).toBe(3);
    expect(s.faults.shallowSquat).toBeGreaterThan(0);
  });

  it('keeps a fixed squats session open and counts it', () => {
    const { c } = coach(PROGRAMMES.squats, 'squats');
    expect(c.exercise).toBe('squats');
    const [end] = c.stop(21000);
    expect(end).toMatchObject({ type: 'end', summary: { exercise: 'squats', count: 8 } });
  });

  it('is a rep exercise with its own sets in a routine', () => {
    expect(EXERCISES).toContain('squats');
    expect(EXERCISES.filter(countsReps)).toEqual(['pushups', 'squats']);
    const phases = buildProgram({ exercise: 'squats', settings: DEFAULT_SETTINGS });
    const work = phases.filter((p) => p.kind === 'work');
    expect(work.map((p) => p.targetReps)).toEqual(DEFAULT_SETTINGS.squats.sets);
  });

  it('fills the squats settings of a journal saved before squats existed', () => {
    const store = new Map<string, string>();
    const kv = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    };
    const { squats: _, ...old } = DEFAULT_SETTINGS;
    store.set('boxer.journal.v1', JSON.stringify({ version: 1, sessions: [], settings: old }));
    const j = new Journal(kv);
    expect(j.settings.squats).toEqual(DEFAULT_SETTINGS.squats);
  });
});
