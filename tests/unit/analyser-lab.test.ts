import { describe, expect, it } from 'vitest';
import { Coach, TUNING } from '../../src/analysis/coach';
import { labOption, type LabChartTheme } from '../../src/analyser/chart';
import {
  demoOfExercise, exerciseOfDemo, frameIndex, LAB_FPS, LAB_PROGRAMMES, runLab, segmentLabel,
} from '../../src/analyser/run';
import {
  brokenOrders, formatKnob, ORDERS, readTuning, TUNABLES, tuningParams, validateTunables, valueOf,
} from '../../src/analyser/tunables';
import { EXERCISES } from '../../src/vision/types';

const THEME: LabChartTheme = {
  ink: '#fff', muted: '#999', grid: '#333', accent: '#d9f63f', bad: '#ef4444',
  tone: { ok: '#0f0', warn: '#f90', bad: '#f00', info: '#0ff', muted: '#888' },
};

describe('the knobs', () => {
  it('match the analysers: one knob per tunable constant, each default on its own scale', () => {
    expect(validateTunables()).toEqual([]);
    expect(EXERCISES.flatMap((ex) => TUNABLES[ex].map((t) => t.name)).sort())
      .toEqual(Object.keys(TUNING).sort());
  });

  it('read a tuning from the address: snapped to the step, clamped, other knobs ignored', () => {
    const q = new URLSearchParams('SQUAT_DOWN=103&SQUAT_UP=999&SQUAT_SHALLOW=x&PUSHUP_DOWN=80');
    expect(readTuning('squats', q)).toEqual({ SQUAT_DOWN: 105, SQUAT_UP: 178 });
    expect(readTuning('squats', new URLSearchParams('SQUAT_DOWN='))).toEqual({});
    expect(readTuning('armCircles', new URLSearchParams('CIRCLE_RADIUS=0.33')))
      .toEqual({ CIRCLE_RADIUS: 0.35 });
  });

  it('write only the knobs moved off their default into the address', () => {
    expect(tuningParams('squats', { SQUAT_DOWN: 90, SQUAT_UP: TUNING.SQUAT_UP })).toEqual({
      SQUAT_UP: null, SQUAT_SHALLOW: null, SQUAT_DOWN: '90',
    });
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(tuningParams('pushups', { PUSHUP_LINE: 150 }))) {
      if (v !== null) q.set(k, v);
    }
    expect(readTuning('pushups', q)).toEqual({ PUSHUP_LINE: 150 });
  });

  it('say which orders a tuning breaks', () => {
    expect(brokenOrders({})).toEqual([]);
    expect(brokenOrders({ SQUAT_DOWN: 140 })).toEqual([ORDERS[1]]);
    expect(brokenOrders({ RETRACTED: 0.8, EXTENDED: 0.7 })).toEqual([ORDERS[2]]);
    expect(valueOf({}, 'EXTENDED')).toBe(TUNING.EXTENDED);
  });

  it('write a value as the guides do', () => {
    expect(formatKnob('SQUAT_DOWN', 90)).toBe('90°');
    expect(formatKnob('RETRACTED', 0.55)).toBe('55 %');
    expect(formatKnob('JACK_FEET_OPEN', 2.5)).toBe('2,5× šířka boků');
  });
});

describe('a coach tuned for a laboratory', () => {
  it('hands each analyser its own thresholds and keeps the rest', () => {
    const c = new Coach(null, { SQUAT_DOWN: 90, EXTENDED: 0.9 });
    expect(c.squats.tuning).toEqual({ ...{ SQUAT_UP: TUNING.SQUAT_UP,
      SQUAT_SHALLOW: TUNING.SQUAT_SHALLOW }, SQUAT_DOWN: 90 });
    expect(c.shadowbox.tuning.EXTENDED).toBe(0.9);
    expect(c.pushups.tuning.PUSHUP_UP).toBe(TUNING.PUSHUP_UP);
    expect(new Coach().armCircles.tuning.CIRCLING_SPEED).toBe(TUNING.CIRCLING_SPEED);
  });
});

describe('a laboratory run', () => {
  it('counts each exercise done well and flags each fault the demo shows', () => {
    const squats = runLab('squats');
    expect(squats.count).toBe(4);
    expect(squats.faults).toEqual({ shallowSquat: 3 });
    const pushups = runLab('pushups');
    expect(pushups.count).toBe(7);
    expect(pushups.faults).toEqual({ shallow: 3, hipsSag: 3 });
    expect(runLab('armCircles').faults.bentArms).toBeGreaterThan(0);
    expect(runLab('shadowbox').faults.guardDown).toBeGreaterThan(0);
    const lunges = runLab('lunges');
    expect(lunges.faults).toMatchObject({ lungeShallow: 2, kneeForward: 2, kneeValgus: 2,
      torsoLean: 2 });
    expect(lunges.count).toBe(10);
    const jacks = runLab('jumpingJacks');
    expect(jacks.count).toBe(8);
    expect(jacks.faults).toEqual({ armsLow: 4, feetNarrow: 4 });
    const knees = runLab('highKnees');
    expect(knees.count).toBe(24);
    expect(knees.faults).toEqual({ kneesLow: 8, leanBack: 8 });
    expect(runLab('plank').faults).toEqual({ plankSag: 2, plankPike: 2 });
  });

  it('recounts with the tuning: a lower depth turns squats shallow, a higher one counts more', () => {
    const deep = runLab('squats', { SQUAT_DOWN: 70 });
    expect(deep.count).toBe(0);
    expect(deep.faults.shallowSquat).toBe(7);
    expect(runLab('pushups', { PUSHUP_DOWN: 120 }).count).toBe(10);
    expect(runLab('lunges', { LUNGE_SPLIT: 2.5 }).count).toBe(0);
    expect(runLab('jumpingJacks', { JACK_ARMS_UP: 100 }).count).toBeGreaterThan(8);
    expect(runLab('highKnees', { HIGH_KNEE_UP: 60 }).count).toBe(32);
    expect(runLab('plank', { PLANK_LINE: 130 }).count).toBeGreaterThan(runLab('plank').count);
  });

  it('is the same run every time', () => {
    const a = runLab('shadowbox');
    const b = runLab('shadowbox');
    expect(b.events).toEqual(a.events);
    expect(b.frames.map((f) => f.value)).toEqual(a.frames.map((f) => f.value));
  });

  for (const ex of EXERCISES) {
    it(`${ex}: every frame carries the overlay's marks and its gauge`, () => {
      const r = runLab(ex);
      expect(r.frames.length).toBe(Math.ceil((r.duration * LAB_FPS) / 1000));
      expect(r.gauge?.kind).toBe('gauge');
      expect(r.frames.filter((f) => f.value !== null).length).toBeGreaterThan(r.frames.length / 2);
      expect(r.parts.at(-1)!.to).toBe(r.duration);
      expect(r.parts.map((p) => p.label)).toEqual(LAB_PROGRAMMES[ex].map((s) => segmentLabel(ex, s)));
      expect(r.parts[0].label).toBe('Klid');
    });
  }

  it('draws the tuned threshold on its gauge', () => {
    const r = runLab('squats', { SQUAT_DOWN: 110 });
    expect(r.gauge!.ticks).toContainEqual({ at: 110, name: 'SQUAT_DOWN' });
  });

  it('finds the frame of a moment, clamped to the run', () => {
    const r = runLab('squats');
    expect(frameIndex(r, -5)).toBe(0);
    expect(frameIndex(r, 1e9)).toBe(r.frames.length - 1);
    expect(r.frames[frameIndex(r, 3000)].t).toBeCloseTo(3000, -2);
  });
});

describe('the laboratory chart', () => {
  const r = runLab('pushups');
  const o = labOption(r, THEME, 2500) as {
    series: Array<{ id: string; data: unknown[]; markArea?: { data: unknown[] };
      markLine?: { data: Array<{ name: string; yAxis?: number; xAxis?: number }> } }>;
    tooltip: { valueFormatter(v: number | null): string };
  };

  it('plots the signal with the programme parts and the thresholds behind it', () => {
    const signal = o.series.find((s) => s.id === 'signal')!;
    expect(signal.data).toHaveLength(r.frames.length);
    expect(signal.markArea!.data).toHaveLength(r.parts.length);
    const names = signal.markLine!.data.map((d) => d.name);
    expect(names).toEqual(expect.arrayContaining(['PUSHUP_DOWN', 'PUSHUP_SHALLOW', 'PUSHUP_UP']));
    expect(signal.markLine!.data.find((d) => d.name === 'teď')!.xAxis).toBe(2.5);
  });

  it('marks every count and every fault on the curve', () => {
    const counts = o.series.find((s) => s.id === 'counts')!.data as Array<[number, number]>;
    const faults = o.series.find((s) => s.id === 'faults')!.data;
    expect(counts).toHaveLength(r.events.filter((e) => e.kind === 'count').length);
    expect(faults).toHaveLength(r.events.filter((e) => e.kind === 'fault').length);
    expect(counts.every(([, v]) => typeof v === 'number')).toBe(true);
  });

  it('reads a value in the gauge unit', () => {
    expect(o.tooltip.valueFormatter(null)).toBe('—');
    expect(o.tooltip.valueFormatter(123.45)).toBe('123.5 °');
  });
});

describe('the demo of an exercise', () => {
  it('is the programme that plays its motion, and leads back to it', () => {
    for (const ex of EXERCISES) expect(exerciseOfDemo(demoOfExercise(ex)), ex).toBe(ex);
    expect(demoOfExercise('jumpingJacks')).toBe('jacks');
    expect(exerciseOfDemo('footwork')).toBe('shadowbox');
  });
});
