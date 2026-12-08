import { describe, expect, it } from 'vitest';
import { DEFAULT_PUSHUP_DEFINITION, validatePushupDefinition, withPushupDefinition } from '../../src/demo/pushup-definition';
import { pose, programmeAt, PROGRAMMES, PUSHUP_MS, PUSHUP_SHALLOW_BOTTOM_HEIGHT_M } from '../../src/demo/synth';
import { demoTrace } from '../../src/replay/demo';
import { decodeFrame } from '../../src/replay/trace';
import { score } from '../../src/replay/score';
import { LM } from '../../src/vision/types';

const cycle = (id: string, cycleMs: number, bottomHeightM = DEFAULT_PUSHUP_DEFINITION.bottomHeightM) =>
  validatePushupDefinition({ id, cycleMs, bottomHeightM });

describe('the synthetic push-up definition', () => {
  it('keeps the existing default cycle and bottom pose in a stable JSON definition', () => {
    expect(DEFAULT_PUSHUP_DEFINITION).toEqual({
      id: 'pushups.standard', cycleMs: 2000, bottomHeightM: 0.2,
    });
    expect(PUSHUP_MS).toBe(DEFAULT_PUSHUP_DEFINITION.cycleMs);
    expect(PROGRAMMES.pushups.some((s) => s.definitionId === DEFAULT_PUSHUP_DEFINITION.id)).toBe(true);
  });

  it('rejects unknown ids and invalid timing or unsupported depth with field-specific errors', () => {
    expect(() => validatePushupDefinition({ ...DEFAULT_PUSHUP_DEFINITION, id: 'plain-pushups' }))
      .toThrow(/push-up definition plain-pushups: invalid id/);
    expect(() => validatePushupDefinition({ ...DEFAULT_PUSHUP_DEFINITION, cycleMs: 0 }))
      .toThrow(/pushups\.standard: cycleMs/);
    expect(() => validatePushupDefinition({ ...DEFAULT_PUSHUP_DEFINITION, cycleMs: '1600' }))
      .toThrow(/pushups\.standard: cycleMs/);
    expect(() => validatePushupDefinition({ ...DEFAULT_PUSHUP_DEFINITION, bottomHeightM: NaN }))
      .toThrow(/pushups\.standard: bottomHeightM/);
    expect(() => validatePushupDefinition({ ...DEFAULT_PUSHUP_DEFINITION, bottomHeightM: 0.6 }))
      .toThrow(/pushups\.standard: bottomHeightM/);
    expect(() => programmeAt(PROGRAMMES.pushups, 1500, {}))
      .toThrow(/Unknown push-up definition id "pushups\.standard"/);
    const invalidMotion = [{ motion: 'idle' as const, ms: 1000,
      definitionId: DEFAULT_PUSHUP_DEFINITION.id }];
    expect(() => programmeAt(invalidMotion, 0))
      .toThrow(/Motion idle cannot use push-up definition id/);
    expect(() => demoTrace(invalidMotion))
      .toThrow(/Motion idle cannot use push-up definition id/);
  });

  it('changes phase at a fixed time when only tempo changes, and still counts four whole cycles', () => {
    const fast = cycle('pushups.fast', 1600);
    const definitions = withPushupDefinition(fast);
    const slowAt400 = pose('pushups', 400, 0)!;
    const fastAt400 = pose('pushups', 400, 0, fast)!;
    expect(fastAt400.world[LM.lShoulder].y).not.toBe(slowAt400.world[LM.lShoulder].y);

    const programme = [
      { motion: 'idle' as const, ms: 1000 },
      { motion: 'pushups' as const, ms: 4 * fast.cycleMs, definitionId: fast.id },
      { motion: 'circlesForward' as const, ms: 2000 },
      { motion: 'idle' as const, ms: 8000 },
    ];
    const report = score(demoTrace(programme, 30, fast.id, definitions));
    expect(report.byExercise.pushups.labelled).toBe(4);
    expect(report.byExercise.pushups.counted).toBe(4);
    expect(report.byExercise.armCircles.labelled).toBe(2);
    expect(report.byExercise.armCircles.counted).toBeGreaterThan(0);
    expect(report.falseStarts).toBe(0);
  });

  it('changes bottom depth without changing the cycle and preserves the shallow negative', () => {
    const deep = cycle('pushups.deep', DEFAULT_PUSHUP_DEFINITION.cycleMs, 0.14);
    const normalBottom = pose('pushups', DEFAULT_PUSHUP_DEFINITION.cycleMs / 2,
      DEFAULT_PUSHUP_DEFINITION.cycleMs / 2)!;
    const deepBottom = pose('pushups', deep.cycleMs / 2, deep.cycleMs / 2, deep)!;
    expect(deep.cycleMs).toBe(DEFAULT_PUSHUP_DEFINITION.cycleMs);
    expect(deepBottom.image[LM.nose].y).toBeGreaterThan(normalBottom.image[LM.nose].y);
    expect(PUSHUP_SHALLOW_BOTTOM_HEIGHT_M).toBe(0.45);
    const shallow = pose('pushupsShallow', 1000, 1000, deep)!;
    const defaultShallow = pose('pushupsShallow', 1000, 1000)!;
    expect(shallow.world[LM.lElbow].y).toBe(defaultShallow.world[LM.lElbow].y);
  });

  it('is pure across repeats and reordered times, and composes idle, push-ups and circles', () => {
    const fast = cycle('pushups.fast', 1600);
    const definitions = withPushupDefinition(fast);
    const times = [0, 400, 800, 1200];
    const forward = times.map((t) => pose('pushups', t, t, fast));
    for (const t of [...times].reverse()) {
      expect(pose('pushups', t, t, fast)).toEqual(forward[times.indexOf(t)]);
    }
    expect(pose('pushups', 800, 800, fast)).toEqual(pose('pushups', 800, 800, fast));

    const programme = [
      { motion: 'idle' as const, ms: 1000 },
      { motion: 'pushups' as const, ms: 4 * fast.cycleMs, definitionId: fast.id },
      { motion: 'circlesForward' as const, ms: 2000 },
    ];
    const atStart = programmeAt(programme, 1000, definitions)!;
    const atBottom = programmeAt(programme, 1800, definitions)!;
    const atNext = programmeAt(programme, 1000 + 4 * fast.cycleMs, definitions)!;
    expect(atStart.t).toBe(1000);
    expect(atBottom.t).toBe(1800);
    expect(atNext.t).toBe(7400);
    expect(atNext).toEqual(pose('circlesForward', 0, 7400));

    const trace = demoTrace(programme, 30, 'composition', definitions);
    const timesInTrace = trace.frames.map((row) => row[0]);
    expect(timesInTrace.every((t, i) => i === 0 || t > timesInTrace[i - 1])).toBe(true);
    const encodedBottom = trace.frames.find((row) => row[0] === 1800)!;
    const headless = decodeFrame(encodedBottom)!;
    const browserSource = programmeAt(programme, 1800, definitions)!;
    expect(headless.world[LM.nose].x).toBeCloseTo(browserSource.world[LM.nose].x, 3);
    expect(headless.image[LM.nose].y).toBeCloseTo(browserSource.image[LM.nose].y, 4);
  });
});
