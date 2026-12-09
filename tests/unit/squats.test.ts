import { describe, expect, it } from 'vitest';
import type { CoachEvent } from '../../src/analysis/coach';
import { QualityGate } from '../../src/analysis/gate';
import { kneeAngle, SQUAT_DOWN, SQUAT_UP, SquatAnalyzer } from '../../src/analysis/squats';
import { pose, PROGRAMMES, SQUAT_MS, truthCount } from '../../src/demo/synth';
import { Journal } from '../../src/store/journal';
import { buildProgram } from '../../src/workout/program';
import { DEFAULT_SETTINGS } from '../../src/workout/types';
import { countsReps, EXERCISES, LM, type PoseFrame } from '../../src/vision/types';
import {
  bendKnees, coach, feed, frames, play, savedCounts, upperBody, type Scene,
} from './helpers';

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

describe('a squat is both legs, the hips going down, and more than one of them', () => {
  const idle = (ms: number): Scene => ({ ms });
  const END = idle(14000);
  /** Squats to 85 degrees, 1.2 s down and 1.2 s up, every `period` ms. */
  const reps = (n: number, period: number, hold = 0): Scene => ({
    ms: n * period,
    map: (f, t) => {
      const c = t % period;
      const k = c < 1200 ? c / 1200 : c < 1200 + hold ? 1 : Math.max(0, (2400 + hold - c) / 1200);
      return bendKnees(f, 175 - 90 * k);
    },
  });
  const down: Scene = { ms: 1000, map: (f, t) => bendKnees(f, 175 - 0.09 * t) };
  const up: Scene = { ms: 1000, map: (f, t) => bendKnees(f, 85 + 0.09 * t) };
  const sit = (ms: number): Scene => ({ ms, map: (f) => bendKnees(f, 85) });
  const hidden = (ids: number[], visibility = 0.1) => (f: PoseFrame): PoseFrame => {
    const g = structuredClone(f);
    for (const k of ids) g.world[k].visibility = g.image[k].visibility = visibility;
    return g;
  };
  const LEGS = [LM.lKnee, LM.rKnee, LM.lAnkle, LM.rAnkle];
  const actions = (scenes: Scene[]) => play(scenes, 'squats').filter((e) => e.type === 'action');

  // Seven sessions through the gated coach (I007): over 20 s on a laptop with coverage on.
  it('saves one session of ten at every pace up to a rep every 9.5 seconds',
    { timeout: 90_000 }, () => {
    for (const period of [2500, 3500, 4400, 5000, 7000, 9000, 9500]) {
      expect([period, savedCounts(play([idle(2000), reps(10, period), END]))])
        .toEqual([period, ['squats 10']]);
    }
    expect(savedCounts(play([idle(2000), reps(10, 5000, 2000), END]))).toEqual(['squats 10']);
  });

  it('counts every squat at 30, 10 and 5 fps, also with one leg badly seen', () => {
    for (const fps of [30, 10, 5]) {
      for (const map of [undefined, hidden([LM.lKnee, LM.lAnkle]), hidden([LM.rKnee])]) {
        const set: Scene[] = [idle(1000), { ms: 8 * SQUAT_MS, motion: 'squats', map }, END];
        // The analyser alone: at 5 fps the quality gate pauses squats, for faster ones are lost.
        const any = () => new QualityGate(false);
        expect(savedCounts(play(set, null, fps, any()))).toEqual(['squats 8']);
        expect(savedCounts(play(set, 'squats', fps, any()))).toEqual(['squats 8']);
      }
    }
  });

  it('keeps a rep whose legs are lost for a moment at the bottom', () => {
    const blink: Scene = { ms: 400, map: (f) => hidden(LEGS)(bendKnees(f, 85)) };
    expect(actions([idle(1000), down, blink, up, END])).toHaveLength(1);
  });

  it('adds no squat for what happens between, before or after push-ups', () => {
    const set: Scene[] = [down, { ms: 10000, motion: 'pushups' }, sit(500), up, idle(3000)];
    expect(savedCounts(play([idle(2000), ...set, ...set, END])))
      .toEqual(['pushups 5', 'pushups 5']);
    expect(actions([idle(2000), ...set, ...set, END])).toEqual([]);
  });

  it('adds no squat for a sit on a chair, or for a bottom nobody saw the end of', () => {
    for (const bottom of [sit(30000), { ms: 20000, motion: 'absent' } as Scene,
      { ms: 20000, map: hidden(LEGS) } as Scene]) {
      const scenes = [idle(2000), down, bottom, up, END];
      expect(savedCounts(play(scenes))).toEqual([]);
      expect(actions(scenes)).toEqual([]);
    }
  });

  it('does not open a session for one bend to the floor, nor add it to a later set', () => {
    expect(savedCounts(play([idle(2000), reps(1, 2400), END]))).toEqual([]);
    expect(savedCounts(play([idle(2000), reps(1, 2400), idle(15000), reps(5, 2500), END])))
      .toEqual(['squats 5']);
    // The same while boxing, where no pause starts the count anew.
    const box: Scene = { ms: 15000, motion: 'shadowbox' };
    expect(savedCounts(play([box, reps(1, 2400), box, reps(5, 2500), END])).at(-1))
      .toBe('squats 5');
  });

  it('needs two squats again after a set that another exercise ended', () => {
    const scenes = (ms: number): Scene[] => [idle(1000), reps(3, 2500), { ms, motion: 'pushups' },
      reps(1, 2400), END];
    expect(savedCounts(play(scenes(6000))).filter((s) => s.startsWith('squats')))
      .toEqual(['squats 3']);
    // Lying down for one unfinished push-up ends no set: the next squat continues it.
    expect(savedCounts(play(scenes(2000)))).toEqual(['squats 4']);
  });

  it('counts the first squat of a set done with the guard up', () => {
    const guard: Scene = { ms: 5 * 2500, motion: 'blocks',
      map: (f, t) => bendKnees(f, 175 - 90 * Math.sin((Math.PI * (t % 2500)) / 2500)) };
    expect(savedCounts(play([guard, END]))).toContain('squats 5');
  });

  it('counts no knee that bends without the other, nor legs stretched on a chair', () => {
    const run: Scene = { ms: 10000, map: (f, t) => {
      const s = Math.sin((2 * Math.PI * t) / 700);
      return bendKnees(f, 172 - 100 * Math.max(0, s), 172 - 100 * Math.max(0, -s));
    } };
    const chair: Scene = { ms: 16000, map: (f, t) =>
      bendKnees(f, 130 - 40 * Math.cos((2 * Math.PI * t) / 4000), undefined, 0.4) };
    const quad: Scene = { ms: 6000, map: (f, t) =>
      bendKnees(f, 175 - 120 * Math.min(1, t / 1000, (6000 - t) / 1000), 175) };
    const lunge: Scene = { ms: 10000, map: (f, t) =>
      hidden([LM.lKnee], Math.floor(t / 700) % 2 ? 0.9 : 0.96)(bendKnees(f, 95, 170, 0.2)) };
    for (const scene of [run, chair, quad, lunge]) {
      expect(savedCounts(play([idle(1000), scene, scene, END]))).toEqual([]);
      expect(actions([idle(1000), scene, scene, END])).toEqual([]);
    }
    // With the standing leg out of sight, the hips that stay up still tell.
    const oneSeen: Scene = { ...quad, map: (f, t) =>
      hidden([LM.rKnee, LM.rAnkle])(quad.map!(f, t)) };
    expect(actions([idle(1000), oneSeen, END])).toEqual([]);
  });

  it('keeps a set with rests between its reps in one session', () => {
    const set = [2000, 5000, 1000, 7000, 3000].flatMap((rest) => [reps(2, 2400), idle(rest)]);
    expect(savedCounts(play([idle(1000), ...set, END]))).toEqual(['squats 10']);
  });

  it('adds no squat and no fault for walking before and after a set', () => {
    const walk: Scene = { ms: 8000, map: (f, t) => {
      const s = Math.sin((2 * Math.PI * t) / 1100);
      return bendKnees(f, 172 - 57 * Math.max(0, s), 172 - 57 * Math.max(0, -s));
    } };
    for (const far of [0.95, 0.4]) {
      const seen: Scene = { ...walk, map: (f, t) =>
        hidden([LM.rKnee, LM.rAnkle], far)(walk.map!(f, t)) };
      const ends = play([idle(1000), seen, reps(5, 2500), seen, END])
        .flatMap((e) => (e.type === 'end' ? [e.summary] : []));
      expect(ends).toHaveLength(1);
      expect(ends[0]).toMatchObject({ exercise: 'squats', count: 5, faults: {} });
    }
  });

  it('lets a far leg of low confidence neither add squats nor stop real ones', () => {
    // The pose model guesses the far knee: straight, or bending on its own.
    for (const far of [0.2, 0.45, 0.55, 0.65]) {
      const guess = hidden([LM.rHip, LM.rKnee, LM.rAnkle], far);
      const wild = (t: number) => 130 + 45 * Math.sin(t / 250);
      for (const right of [() => 175, wild]) {
        const squat: Scene = { ms: 20000, map: (f, t) => {
          const left = 130 + 45 * Math.cos((2 * Math.PI * t) / 2500);
          const drop = 0.15 - 0.15 * Math.cos((2 * Math.PI * t) / 2500);
          return guess(bendKnees(f, left, right(t), drop));
        } };
        expect([far, savedCounts(play([idle(1000), squat, END]))]).toEqual([far, ['squats 8']]);
        const still: Scene = { ms: 20000, map: (f, t) => guess(bendKnees(f, 175, right(t), 0)) };
        expect(play([idle(1000), still, END]).filter((e) => e.type === 'end')).toEqual([]);
      }
    }
  });
});
