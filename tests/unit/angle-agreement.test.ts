import { describe, expect, it } from 'vitest';
import { angleDeg } from '../../src/analysis/geometry';
import { kneeAngle, LEG_VISIBILITY } from '../../src/analysis/squats';
import { cellOf, pair } from '../../src/replay/accuracy';
import { LM, type PoseFrame } from '../../src/vision/types';

// A unit shank pointing down and a unit thigh at a known included angle.
// Rotating about the shank changes the projection but preserves the spatial angle.
function leg(degrees: number, yaw: number, visibility: number): PoseFrame {
  const rad = Math.PI / 180;
  const x = Math.sin(degrees * rad);
  const world = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0, visibility: 0 }));
  world[LM.lKnee] = { x: 0, y: 0, z: 0, visibility };
  world[LM.lAnkle] = { x: 0, y: 1, z: 0, visibility: 1 };
  world[LM.lHip] = {
    x: x * Math.cos(yaw * rad), y: Math.cos(degrees * rad),
    z: x * Math.sin(yaw * rad), visibility: 1,
  };
  return { t: 0, image: world.map(p => ({ ...p, z: 0 })), world };
}

describe('angle agreement by view and observation availability', () => {
  it('separates projected error from the rotation-invariant world angle', () => {
    for (const included of [60, 90, 120, 150]) {
      for (const yaw of [0, 30, 60]) {
        const f = leg(included, yaw, 1);
        expect(kneeAngle(f)).toBeCloseTo(included);
        const { image: p } = f;
        const projected = angleDeg(p[LM.lHip], p[LM.lKnee], p[LM.lAnkle]);
        if (yaw === 0 || included === 90) expect(projected).toBeCloseTo(included);
        else expect(Math.abs(projected - included)).toBeGreaterThan(1);
      }
    }
  });

  it('catches opposite projection errors that cancel in signed bias', () => {
    const truth = [60, 120].map((value, t) => ({ t, value }));
    const readings = truth.map(({ t, value }) => {
      const p = leg(value, 60, 1).image;
      return { t, value: angleDeg(p[LM.lHip], p[LM.lKnee], p[LM.lAnkle]) };
    });
    const paired = pair(truth, readings, false)!;
    expect(paired[0].error).toBeLessThan(0);
    expect(paired[1].error).toBeGreaterThan(0);
    const stats = cellOf([paired]);
    expect(stats.bias).toBeCloseTo(0);
    expect(stats.rmse).toBeCloseTo(19.107, 1);
  });

  it('reports the denominator even when the retained angles agree perfectly', () => {
    const truth = [60, 90, 120, 150].map((value, t) => ({ t, value }));
    const report = (keep: number) => {
      const readings = truth.flatMap(({ t, value }) => {
        const seen = t < keep ? LEG_VISIBILITY : LEG_VISIBILITY - 0.01;
        const measured = kneeAngle(leg(value, 0, seen));
        return measured === null ? [] : [{ t, value: measured }];
      });
      const stats = cellOf([pair(truth, readings, false)]);
      return { valid: readings.length, attempted: truth.length, max: stats.max };
    };
    expect(report(4).max).toBeCloseTo(0);
    expect(report(2)).toMatchObject({ valid: 2, attempted: 4 });
    expect(report(2).max).toBeCloseTo(0);
    expect(report(1)).toEqual({ valid: 1, attempted: 4, max: null });
    expect(report(0)).toEqual({ valid: 0, attempted: 4, max: null });
  });
});
