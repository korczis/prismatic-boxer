import { describe, expect, it } from 'vitest';
import { CIRCLE_MS, COMBO_MS, pose, SQUAT_MS, truthEvents } from '../../src/demo/synth';
import {
  cellOf, CRITERIA, crossings, cycles, exactAngle, exactPeak, GAUGES, gaugeId, measureExercise, minFps,
  pair, play, TEMPO, TIER_OF, truthOf, UNVERIFIED, type Cell, type Gauge,
} from '../../src/replay/accuracy';
import { LM, type PoseFrame } from '../../src/vision/types';

// I007: the accuracy of each measured quantity against the synthetic athlete's own truth.

describe('the synthetic truth', () => {
  it('times every rep at the end of its cycle and every punch half way along its path', () => {
    expect(truthEvents('squats', 3 * SQUAT_MS).map((e) => e.t)).toEqual([2500, 5000, 7500]);
    expect(truthEvents('circlesForward', 2500).map((e) => e.t)).toEqual([CIRCLE_MS, 2 * CIRCLE_MS]);
    const punches = truthEvents('shadowbox', COMBO_MS);
    expect(punches.map((e) => [e.t, e.side])).toEqual([[150, 0], [650, 1], [1325, 0], [1900, 1]]);
    expect(truthEvents('idle', 5000)).toEqual([]);
  });

  it('reads joint angles in three dimensions and peaks from positions', () => {
    const f = pose('idle', 0, 0)!;
    expect(exactAngle(f, LM.lHip, LM.lKnee, LM.lAnkle)).toBeGreaterThan(170);
    // A wrist moving 1 m/s along x: its peak speed is 1 m/s, whatever the step.
    const moving = (t: number): PoseFrame => ({ ...f, t,
      world: f.world.map((l, i) => (i === LM.lWrist ? { ...l, x: t / 1000 } : l)) });
    expect(exactPeak(moving, 0, 0, 100, 1)).toBeCloseTo(1, 6);
    expect(exactPeak(moving, 0, 0, 100, 2)).toBeCloseTo(1, 6);
  });

  it('finds the instant a squat is done, to a microsecond, the same at any scan step', () => {
    const at = (t: number) => pose('squats', t, t, undefined, true);
    const fine = crossings(at, CRITERIA.squats!, 0, 3 * SQUAT_MS, 1);
    expect(fine).toHaveLength(3);
    const coarse = crossings(at, CRITERIA.squats!, 0, 3 * SQUAT_MS, 4);
    fine.forEach((t, i) => expect(Math.abs(t - coarse[i])).toBeLessThan(0.01));
    // The athlete's own few millimetres of noise move the instant: the truth leaves them out.
    const noisy = crossings((t) => pose('squats', t, t), CRITERIA.squats!, 0, 3 * SQUAT_MS, 1);
    expect(Math.max(...noisy.map((t, i) => Math.abs(t - fine[i])))).toBeGreaterThan(0.01);
  });

  it('times a rep from the last instant at the top, as every analyser does', () => {
    const at = (t: number) => pose('squats', t, t, undefined, true);
    const reps = cycles(at, CRITERIA.squats!, 0, 3 * SQUAT_MS, 1);
    expect(reps.map((r) => r.t)).toEqual(crossings(at, CRITERIA.squats!, 0, 3 * SQUAT_MS, 1));
    for (const r of reps) {
      // Still at the top at the instant it left, no longer a microsecond later.
      expect(CRITERIA.squats!.high(at(r.left)!)).toBe(true);
      expect(CRITERIA.squats!.high(at(r.left + 0.01)!)).toBe(false);
      expect(r.t - r.left).toBeGreaterThan(0);
      expect(r.t - r.left).toBeLessThan(SQUAT_MS);
    }
    const truth = truthOf('squats', 'normal');
    // The truth of the whole run: every rep shorter than its cycle, which includes the stand.
    for (const d of truth['rep.durationMs']) {
      expect(d.value).toBeGreaterThan(0);
      expect(d.value).toBeLessThan(SQUAT_MS);
    }
  });

  it('counts from the labels and holds the plank for its whole label', () => {
    expect(truthOf('squats', 'normal').count).toEqual([{ t: 21000, value: 8 }]);
    expect(truthOf('plank', 'normal').heldMs![0].value).toBe(20000);
  });
});

describe('errors and limits', () => {
  it('pairs each true reading with the nearest one of its hand, or gives up on a lost cell', () => {
    const truth = [{ t: 100, value: 10, side: 0 as const }, { t: 600, value: 20, side: 0 as const }];
    expect(pair(truth, [{ t: 130, value: 11, side: 0 }, { t: 590, value: 18, side: 0 }], false))
      .toEqual([{ error: 1, late: 30 }, { error: -2, late: -10 }]);
    expect(pair(truth, [{ t: 130, value: 11, side: 1 }], false)).toBeNull();
    expect(pair(truth, [{ t: 130, value: 11, side: 0 }], true)).toEqual([{ error: 0.1, late: 30 }]);
    expect(pair([{ t: 0, value: 8 }], [{ t: 0, value: 7 }], false, true))
      .toEqual([{ error: -1, late: 0 }]);
    expect(pair([], [], false)).toEqual([]);
    expect(pair([{ t: 0, value: 8 }], [], false, true)).toBeNull();
  });

  it('reports the worst cell with Bland–Altman limits, and no maximum for a lost cell', () => {
    const c = cellOf([[{ error: 1, late: 10 }, { error: 3, late: 30 }], [{ error: -1, late: 0 }]]);
    expect(c).toMatchObject({ lagMs: 10, bias: 2, max: 3, runs: 2 });
    expect(c.loa95[0]).toBeLessThan(2);
    expect(c.loa95[1]).toBeGreaterThan(2);
    expect(cellOf([[{ error: 1, late: 0 }], null]).max).toBeNull();
  });

  it('takes the lowest rate within budget at it and every rate above', () => {
    const at = (max: number | null) => ({ max }) as Cell;
    const byFps = { 5: at(9), 8: at(1), 10: at(4), 12: at(1), 15: at(1), 20: at(1), 24: at(1),
      30: at(1), 45: at(1), 60: at(1) };
    expect(minFps(byFps, 2)).toBe(12);
    expect(minFps({ ...byFps, 60: at(null) }, 2)).toBeNull();
    expect(minFps({ ...byFps, 60: at(3) }, 2)).toBeNull();
  });
});

describe('the gauges', () => {
  it('each has a tier, a unique id, and no unverified estimate among them', () => {
    const ids = GAUGES.map(gaugeId);
    expect(new Set(ids).size).toBe(ids.length);
    for (const g of GAUGES) expect(TIER_OF[g.quantity]).toBeTruthy();
    for (const q of TEMPO) expect(TIER_OF[q]).toBe('biomech');
    expect(TIER_OF.extremeAngle).toBe('cues');
    for (const g of GAUGES) expect(g.budget).toMatch(/^BUDGET_/);
    for (const id of Object.keys(UNVERIFIED)) expect(ids).not.toContain(id);
  });

  it('plays a run through the camera path and reads every gauge of its exercise', () => {
    const { readings } = play('shadowbox', { pace: 'normal', fps: 30, phase: 0, cm: 0,
      ideal: false });
    for (const name of ['count', 'punch.time', 'punch.peakSpeed']) {
      expect(readings[name]?.length, name).toBeGreaterThan(0);
    }
    const circles = play('armCircles', { pace: 'normal', fps: 30, phase: 0, cm: 1, ideal: false });
    expect(circles.readings['circle.speed'].length).toBeGreaterThan(10);
    const plank = play('plank', { pace: 'slow', fps: 15, phase: 0.5, cm: 0, ideal: true });
    expect(plank.readings.heldMs[0].value).toBeGreaterThan(0);
    const squats = play('squats', { pace: 'fast', fps: 30, phase: 0, cm: 0, ideal: false });
    expect(squats.readings['rep.depth'].length).toBeGreaterThan(5);
  });

  it('reads the truth of every gauge of every exercise from the athlete itself', () => {
    // A coarse scan (100 poses a second) is enough to see each gauge has its truth.
    for (const g of GAUGES) {
      const truth = truthOf(g.exercise, 'normal', 100);
      expect(truth[g.name]?.length, gaugeId(g)).toBeGreaterThan(0);
      for (const r of truth[g.name]) expect(Number.isFinite(r.value), gaugeId(g)).toBe(true);
    }
  }, 60_000);
});

describe('an exercise measured end to end', () => {
  const budget = (x: Gauge) => (x.quantity === 'count' ? { value: 0, mode: 'absolute' as const }
    : { value: 1e6, mode: 'absolute' as const });

  it('gives every gauge a cell at every rate and the lowest rate within its budget', {
    timeout: 60_000,
  }, () => {
    const all = measureExercise('jumpingJacks', budget);
    expect(all.map((a) => a.gauge.name)).toEqual(['count', 'rep.time', 'rep.durationMs']);
    const count = all.find((a) => a.gauge.name === 'count')!;
    expect(count.minFps).not.toBeNull();
    expect(count.byFps[60].runs).toBe(24);
    const time = all.find((a) => a.gauge.name === 'rep.time')!;
    expect(time.truthSpread).toBeLessThan(1e-6);
    expect(time.byFps[30].lagMs).toBeGreaterThan(0);
  });

  it('refuses a truth that has not converged for its budget', { timeout: 60_000 }, () => {
    expect(() => measureExercise('jumpingJacks', () => ({ value: 0, mode: 'absolute' })))
      .toThrow(/the truth at 500 and 1000 fps differ/);
  });
});
