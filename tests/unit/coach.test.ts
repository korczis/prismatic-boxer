import { describe, expect, it } from 'vitest';
import type { CoachEvent } from '../../src/analysis/coach';
import { DEMO, PROGRAMMES } from '../../src/demo/synth';
import { Coach } from '../../src/analysis/coach';
import { coach, frames, upperBody } from './helpers';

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
});
