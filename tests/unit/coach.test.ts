import { describe, expect, it } from 'vitest';
import type { CoachEvent } from '../../src/analysis/coach';
import { DEMO, PROGRAMMES } from '../../src/demo/synth';
import {
  Coach, DETECT_HOLD, END_IDLE, PUSHUP_REST, REP_RECENT, SQUAT_HOLD,
} from '../../src/analysis/coach';
import { bendKnees, coach, frames, play, savedCounts, upperBody, type Scene } from './helpers';

const ends = (ev: CoachEvent[]) => ev.flatMap((e) => (e.type === 'end' ? [e.summary] : []));

describe('coach', () => {
  it('recognises each exercise of the demo and closes one session per exercise', () => {
    const { events } = coach(DEMO);
    const s = ends(events);
    expect(s.map((x) => x.exercise)).toEqual(['pushups', 'armCircles', 'shadowbox']);
    expect(s[0].count).toBe(6);
    expect(s[1].detail).toEqual({ forward: 8, backward: 8 });
    // Five whole combinations of four: the uppercut the segment cuts at 300 of its 400 ms has
    // already risen above the guard (UPPERCUT_TOP), so it counts.
    expect(s[2].count).toBe(20);
    expect(events.filter((e) => e.type === 'presence')).toHaveLength(1);
  });

  it('reports form faults inside the session that caused them', () => {
    const { events } = coach(PROGRAMMES.faults);
    const s = ends(events);
    expect(s[0].faults).toEqual({ hipsSag: 4 });
    expect(s[1].faults.guardDown).toBeGreaterThan(0);
  });

  it('recognises windmills and arms circling out of step as arm circles', () => {
    for (const motion of ['circlesSide', 'circlesAlternate'] as const) {
      const { events } = coach([{ motion: 'idle', ms: 1000 }, { motion, ms: 8000 }]);
      const starts = events.flatMap((e) => (e.type === 'start' ? [e.exercise] : []));
      expect(starts).toEqual(['armCircles']);
    }
  });

  it('sees a person at a desk and recognises their arm circles and punches', () => {
    for (const [motion, exercise] of [['circlesForward', 'armCircles'], ['shadowbox', 'shadowbox']] as const) {
      const c = new Coach();
      const fs = upperBody(frames(motion, 8000));
      const events = fs.flatMap((f, k) => c.update(f, (k * 1000) / 30));
      expect(events.find((e) => e.type === 'presence')).toMatchObject({ present: true });
      expect(events.flatMap((e) => (e.type === 'start' ? [e.exercise] : []))).toEqual([exercise]);
    }
  });

  it('closes one session and opens the next when the exercise changes without a pause', () => {
    const { events } = coach([
      { motion: 'circlesForward', ms: 6500 },
      { motion: 'shadowbox', ms: 6000 },
    ]);
    const kinds = events.flatMap((e) => (e.type === 'start' || e.type === 'end'
      ? [`${e.type}:${e.type === 'start' ? e.exercise : e.summary.exercise}`]
      : []));
    expect(kinds).toEqual(['start:armCircles', 'end:armCircles', 'start:shadowbox']);
    const end = ends(events)[0];
    expect(end.count).toBe(6);
    expect(end.durationMs).toBeLessThan(6500);
  });

  it('keeps a fixed session open until stopped', () => {
    const { c, events } = coach(PROGRAMMES.pushups, 'pushups');
    expect(events[0]).toEqual({ type: 'start', t: 0, exercise: 'pushups' });
    expect(c.begin(5)).toEqual([]);
    expect(c.exercise).toBe('pushups');
    expect(c.detectedExercise).toBe('pushups');
    const [end] = c.stop(21000);
    expect(end).toMatchObject({
      type: 'end',
      summary: { exercise: 'pushups', count: 10, durationMs: 21000 },
    });
    expect(c.stop(22000)).toEqual([]);
  });

  it('notices someone leaving the frame', () => {
    const { events } = coach([{ motion: 'idle', ms: 1000 }, { motion: 'absent', ms: 1000 }]);
    const seen = events.flatMap((e) => (e.type === 'presence' ? [e.present] : []));
    expect(seen).toEqual([true, false]);
  });

  describe('saves every action once', () => {
    const idle = (ms: number): Scene => ({ ms });
    const box = (ms: number): Scene => ({ ms, motion: 'shadowbox' });
    const circles: Scene = { ms: 8000, motion: 'circlesForward' };

    it('keeps a boxing round with one deep knee bend whole', () => {
      const dip: Scene = { ...box(2400), map: (f, t) =>
        bendKnees(f, 175 - 85 * Math.sin((Math.PI * t) / 2400)) };
      expect(savedCounts(play([idle(1000), box(12000), dip, box(12000), idle(14000)])))
        .toEqual(['shadowbox 36']);
    });

    it('counts circles, boxing and circles again without a pause once each', () => {
      const saved = savedCounts(play([idle(1000), circles, box(12000), circles, idle(14000)]));
      expect(saved.map((s) => s.split(' ')[0])).toEqual(['armCircles', 'shadowbox', 'armCircles']);
      expect(saved[0]).toBe('armCircles 8');
      expect(saved[2]).toBe('armCircles 8');
    });

    it('loses and repeats nothing when squats and boxing follow without a pause', () => {
      const squats: Scene = { ms: 12500, motion: 'squats' };
      expect(savedCounts(play([idle(1000), squats, box(12000), idle(14000)])))
        .toEqual(['squats 5', 'shadowbox 16']);
      expect(savedCounts(play([idle(1000), box(12000), squats, idle(14000)])))
        .toEqual(['shadowbox 16', 'squats 5']);
      expect(savedCounts(play([squats, box(12000), squats, box(12000), idle(14000)])))
        .toEqual(['squats 5', 'shadowbox 16', 'squats 5', 'shadowbox 16']);
    });

    it('continues the session when the same exercise comes back after a short pause', () => {
      expect(savedCounts(play([idle(1000), box(12000), idle(5000), box(12000), idle(14000)])))
        .toEqual(['shadowbox 32']);
    });

    it('never counts an action twice, however long the pause in the boxing', () => {
      // The pauses where the coach decides something: each of its own windows, alone and after
      // the hold that recognises an exercise, a frame step either side, and a coarse grid between.
      // Derived from the constants, so a changed window moves the sweep with it (#120).
      const windows = [DETECT_HOLD, END_IDLE, PUSHUP_REST, REP_RECENT, SQUAT_HOLD]
        .flatMap((w) => [w, w + DETECT_HOLD]);
      const pauses = [...new Set([
        ...windows.flatMap((w) => [w - 250, w, w + 250]),
        1000, 4000, 7000, 10000, 12000,
      ])].filter((p) => p >= 1000 && p <= 12000).sort((a, b) => a - b);
      for (const pause of pauses) {
        const saved = savedCounts(play([idle(1000), box(12000), idle(pause), box(12000),
          idle(14000)]));
        const total = saved.reduce((n, s) => n + Number(s.split(' ')[1]), 0);
        expect([pause, total]).toEqual([pause, 32]);
      }
      // Each pause plays about 40 s of frames through the gated coach (I007): some 3 s here,
      // far more on a busy runner with coverage on, beside the gate's own replays.
    }, 90_000);
  });
});
