import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { pose, truthCount } from '../../src/demo/synth';
import { createTsKernel } from '../../src/kernel/index';
import { cameraTrace, runReplay } from '../../src/landing/evidence';
import { demoTrace, RECORDINGS } from '../../src/replay/demo';
import {
  baselineOf, formatMetric, RECALL_SLACK, regressions, replay, score, wilson, Z95,
  type Baseline,
} from '../../src/replay/score';
import {
  decodeFrame, encodeFrame, readTrace, serialise, TRACE_FORMAT, TRACE_JOINTS, type Trace,
} from '../../src/replay/trace';
import { LM } from '../../src/vision/types';
// @ts-expect-error -- plain ESM helper of the README generator, no type declarations
import { demoReplayRegion } from '../../scripts/readme/pages.mjs';

const DIR = new URL('../fixtures/traces/', import.meta.url);
const read = (f: string) => readFileSync(new URL(f, DIR), 'utf8');
const TRACES = readdirSync(DIR).filter((f) => f.endsWith('.trace.json')).sort();
const BASELINE = JSON.parse(read('baseline.json')) as Record<string, Baseline>;

describe('trace format', () => {
  it('keeps the joints the analysers read, to the millimetre', () => {
    expect(TRACE_JOINTS).toEqual(Object.values(LM));
    const f = pose('pushups', 700)!;
    const back = decodeFrame(encodeFrame(f, 700))!;
    expect(back.t).toBe(700);
    for (const j of TRACE_JOINTS) {
      expect(Math.abs(back.world[j].x - f.world[j].x)).toBeLessThanOrEqual(0.0005);
      expect(Math.abs(back.image[j].y - f.image[j].y)).toBeLessThanOrEqual(0.00005);
      expect(back.world[j].visibility).toBeCloseTo(f.world[j].visibility ?? 1, 2);
    }
    expect(back.world[LM.nose + 1], 'a landmark the trace does not keep is unseen')
      .toEqual({ x: 0, y: 0, z: 0, visibility: 0 });
    const unknown = structuredClone(f);
    delete unknown.world[LM.lWrist].visibility;
    unknown.image[LM.rWrist].visibility = Number.NaN;
    const kept = decodeFrame(encodeFrame(unknown, 700))!;
    expect([kept.world[LM.lWrist].visibility, kept.image[LM.rWrist].visibility],
      'an unknown confidence is recorded as unseen (#19)').toEqual([0, 0]);
    expect(encodeFrame(null, 33.4)).toEqual([33]);
    expect(decodeFrame([33])).toBeNull();
    expect(() => decodeFrame([1, 2, 3])).toThrow(/1 or 120 values, not 3/);
  });

  it('refuses a trace of another format or another set of joints', () => {
    const t = demoTrace([{ motion: 'idle', ms: 100 }]);
    expect(readTrace(t)).toBe(t);
    expect(() => readTrace({ ...t, format: 'x' })).toThrow(`not a ${TRACE_FORMAT} trace`);
    expect(() => readTrace(null)).toThrow(/not a/);
    expect(() => readTrace({ ...t, joints: [0, 11] })).toThrow(/keeps joints 0,11/);
  });

  it('replays a trace recorded before the feet were kept, with the feet unseen', () => {
    const t = demoTrace([{ motion: 'idle', ms: 100 }, { motion: 'absent', ms: 100 }]);
    const kept = TRACE_JOINTS.indexOf(LM.rAnkle) + 1;
    const per = (t.frames[0].length - 1) / TRACE_JOINTS.length;
    const old = { ...t, joints: t.joints.slice(0, kept),
      frames: t.frames.map((r) => r.slice(0, 1 + kept * per)) };
    const back = readTrace(old);
    expect(back.joints).toEqual(TRACE_JOINTS);
    expect(back.frames.at(-1), 'nobody in view stays nobody').toEqual(t.frames.at(-1));
    const f = decodeFrame(back.frames[0])!;
    expect(f.world[LM.rAnkle]).toEqual(decodeFrame(t.frames[0])!.world[LM.rAnkle]);
    expect([LM.lHeel, LM.rHeel, LM.lFootIndex, LM.rFootIndex].map((j) => f.image[j].visibility))
      .toEqual([0, 0, 0, 0]);
  });

  it('serialises one frame per line and parses back to the same trace', () => {
    const t = demoTrace([{ motion: 'idle', ms: 100 }, { motion: 'absent', ms: 100 }]);
    const text = serialise(t);
    expect(text.split('\n').filter((l) => l.startsWith('    ['))).toHaveLength(t.frames.length);
    expect(JSON.parse(text)).toEqual(t);
    expect(t.frames.at(-1)).toHaveLength(1);
  });
});

describe('labelled truth of the demo athlete', () => {
  it('counts completed reps and circles and thrown punches, and nothing at rest', () => {
    expect(truthCount('idle', 5000)).toEqual({ exercise: null, count: 0 });
    expect(truthCount('absent', 5000)).toEqual({ exercise: null, count: 0 });
    expect(truthCount('pushups', 12000)).toEqual({ exercise: 'pushups', count: 6 });
    expect(truthCount('pushups', 11999).count).toBe(5);
    expect(truthCount('circlesBackward', 8500)).toEqual({ exercise: 'armCircles', count: 8 });
    expect(truthCount('shadowbox', 3000)).toEqual({ exercise: 'shadowbox', count: 4 });
    expect(truthCount('shadowbox', 14000).count, 'the last uppercut is out by 13 900 ms').toBe(20);
    expect(() => truthCount('slips', 1000)).toThrow(/no labelled truth for the drill slips/);
  });
});

describe('replay harness (R02)', () => {
  it('formats undefined nullable metrics as n/a instead of throwing', () => {
    expect(formatMetric(null)).toBe('n/a');
    expect(formatMetric(0)).toBe('0.0000');
    expect(formatMetric(0.9474)).toBe('0.9474');
  });

  it('the committed recordings are what the demo athlete records today', () => {
    expect(read('demo.trace.json'), 'run node scripts/replay.mjs --record')
      .toBe(serialise(demoTrace()));
    for (const [name, programme] of Object.entries(RECORDINGS)) {
      expect(read(`${name}.trace.json`), 'run node scripts/replay.mjs --record')
        .toBe(serialise(demoTrace(programme, undefined, name)));
    }
  });

  it('scores the squats trace: every full squat, no shallow one, no squat in a plank (I022)', () => {
    const r = score(readTrace(JSON.parse(read('squats.trace.json'))));
    expect(r.byExercise.squats).toEqual({ labelled: 6, counted: 6, matched: 6,
      truePositives: 6, falsePositives: 0, falseNegatives: 0,
      precision: 1, recall: 1, recallInterval: [0.6097, 1], f1: 1 });
    expect(r.byExercise.pushups).toMatchObject({ precision: 1, recall: 1 });
    expect(r.falseStarts).toBe(0);
    expect(r.falseStartsPerNegativeMinute).toBe(0);
    expect(r.sessions.map((s) => s.exercise)).toEqual(['squats', 'pushups']);
  });

  for (const file of TRACES) {
    const trace = readTrace(JSON.parse(read(file)));

    it(`${file}: three consecutive replays give identical sessions`, () => {
      const runs = [replay(trace), replay(trace), replay(trace)];
      expect(runs[1]).toEqual(runs[0]);
      expect(runs[2]).toEqual(runs[0]);
    });

    it(`${file}: holds the baseline through the camera's filter, as the app reads it (#53)`, () => {
      const r = score(trace, replay(trace, createTsKernel()));
      expect(regressions(r, BASELINE[trace.name])).toEqual([]);
    });

    it(`${file}: holds the committed baseline`, () => {
      const r = score(trace);
      expect(BASELINE[trace.name], 'run node scripts/replay.mjs --baseline').toBeDefined();
      expect(regressions(r, BASELINE[trace.name])).toEqual([]);
    });
  }

  it('CI, the landing page and the README read the same recording (I019)', () => {
    // The landing builds the recording itself, so no visitor downloads it: byte for byte CI's.
    expect(serialise(cameraTrace(0))).toBe(read('demo.trace.json'));
    // The README replays the committed file; its line is what the landing page shows.
    const readme = readFileSync(new URL('../../README.md', import.meta.url), 'utf8');
    expect(readme).toContain(demoReplayRegion(runReplay(0)));
    expect(demoReplayRegion(runReplay(0))).toContain('6 `pushups`');
  });

  it('scores the demo athlete: every rep, circle and punch, and no false start', () => {
    const r = score(readTrace(JSON.parse(read('demo.trace.json'))));
    expect(r.byExercise).toEqual({
      armCircles: { labelled: 16, counted: 16, matched: 16, truePositives: 16,
        falsePositives: 0, falseNegatives: 0, precision: 1, recall: 1,
        recallInterval: [0.8064, 1], f1: 1 },
      pushups: { labelled: 6, counted: 6, matched: 6, truePositives: 6,
        falsePositives: 0, falseNegatives: 0, precision: 1, recall: 1,
        recallInterval: [0.6097, 1], f1: 1 },
      shadowbox: { labelled: 20, counted: 20, matched: 20, truePositives: 20,
        falsePositives: 0, falseNegatives: 0, precision: 1, recall: 1,
        recallInterval: [0.8389, 1], f1: 1 },
      squats: { labelled: 0, counted: 0, matched: 0, truePositives: 0,
        falsePositives: 0, falseNegatives: 0,
        precision: null, recall: null, recallInterval: null, f1: null },
      lunges: { labelled: 0, counted: 0, matched: 0, truePositives: 0,
        falsePositives: 0, falseNegatives: 0,
        precision: null, recall: null, recallInterval: null, f1: null },
      jumpingJacks: { labelled: 0, counted: 0, matched: 0, truePositives: 0,
        falsePositives: 0, falseNegatives: 0,
        precision: null, recall: null, recallInterval: null, f1: null },
      plank: { labelled: 0, counted: 0, matched: 0, truePositives: 0,
        falsePositives: 0, falseNegatives: 0,
        precision: null, recall: null, recallInterval: null, f1: null },
    });
    expect(r.falseStarts).toBe(0);
    expect(r.negativeMinutes).toBe(0.43);
    expect(r.falseStartsPerNegativeMinute).toBe(0);
    expect(r.sessions.map((s) => s.exercise)).toEqual(['pushups', 'armCircles', 'shadowbox']);
  });

  it('a session where the labels say nothing happens is a false start', () => {
    const t: Trace = demoTrace([{ motion: 'idle', ms: 1000 }, { motion: 'pushups', ms: 8000 }]);
    const relabelled = { ...t, labels: [{ exercise: null, from: 0, to: 9000, count: 0 }] };
    const r = score(relabelled);
    expect(r.falseStarts).toBe(1);
    expect(r.byExercise.pushups).toMatchObject({ labelled: 0, counted: 4, matched: 0,
      truePositives: 0, falsePositives: 4, falseNegatives: 0,
      precision: 0, recall: null, recallInterval: null, f1: 0 });
    expect(r.falseStartsPerNegativeMinute).toBeCloseTo(6.67, 2);
  });

  it('a session over two labelled stretches is matched once, never more than it counted', () => {
    const trace = demoTrace([{ motion: 'circlesForward', ms: 8500 },
      { motion: 'circlesBackward', ms: 8500 }]);
    const circles = (...sessions: Array<[from: number, to: number, count: number]>) =>
      score(trace, sessions.map(([from, to, count]) =>
        ({ exercise: 'armCircles' as const, from, to, count }))).byExercise.armCircles;
    expect(circles([1000, 16000, 12])).toMatchObject({ labelled: 16, counted: 12, matched: 12,
      precision: 1, recall: 0.75 });
    expect(circles([0, 4000, 4], [4000, 17000, 12]).matched).toBe(16);
    expect(circles([0, 8000, 12]).matched).toBe(8);
  });

  it('a session that ends before the trace does is still scored', () => {
    const t = demoTrace([{ motion: 'pushups', ms: 6000 }, { motion: 'idle', ms: 9000 }]);
    const s = replay(t);
    expect(s).toHaveLength(1);
    expect(s[0]).toMatchObject({ exercise: 'pushups', count: 3 });
    expect(s[0].to).toBeLessThan(15000);
  });

  it('fails a recall drop of more than two points and any rise in false starts', () => {
    const r = score(demoTrace([{ motion: 'pushups', ms: 6000 }]));
    const held = baselineOf(r);
    const recall = r.byExercise.pushups.recall;
    expect(recall).not.toBeNull();
    const measuredRecall = recall!;
    expect(regressions(r, held)).toEqual([]);
    expect(regressions(r, { ...held,
      recall: { ...held.recall, pushups: measuredRecall + RECALL_SLACK } }))
      .toEqual([]);
    expect(regressions(r, { ...held,
      recall: { ...held.recall, pushups: measuredRecall + RECALL_SLACK + 0.01 } }))
      .toEqual([expect.stringMatching(/demo: pushups recall 1 is more than 0.02 below/)]);
    expect(regressions(r, { ...held, falseStarts: -1 }))
      .toEqual(['demo: 0 false starts, the baseline allows -1']);
  });

  it('marks empty class metrics as undefined instead of perfect', () => {
    const r = score(demoTrace([{ motion: 'idle', ms: 1000 }]));
    expect(r.byExercise.pushups).toMatchObject({
      labelled: 0, counted: 0, precision: null, recall: null, f1: null,
    });
    expect(r.falseStartsPerNegativeMinute).toBe(0);
    expect(baselineOf(r).recall.pushups).toBeNull();
  });

  it('reports a labelled exercise with no predictions as missed, not undefined', () => {
    const idle = demoTrace([{ motion: 'idle', ms: 6000 }]);
    const missed = {
      ...idle,
      labels: [{ exercise: 'pushups' as const, from: 0, to: 6000, count: 3 }],
    };
    expect(score(missed).byExercise.pushups).toMatchObject({
      labelled: 3, counted: 0, truePositives: 0, falsePositives: 0, falseNegatives: 3,
      precision: null, recall: 0, recallInterval: [0, 0.5615], f1: 0,
    });
  });
});

describe('replay metric definitions and their edge cases', () => {
  it('the Wilson interval reproduces Newcombe (1998, Table II, method 3) to four places', () => {
    expect(Z95).toBeCloseTo(1.96, 2);
    expect(wilson(81, 263)).toEqual([0.2553, 0.3662]);
    expect(wilson(15, 148)).toEqual([0.0624, 0.1605]);
    expect(wilson(0, 20)).toEqual([0, 0.1611]);
    expect(wilson(1, 29)).toEqual([0.0061, 0.1718]);
  });

  it('the Wilson interval is undefined without trials and stays inside [0, 1] at the edges', () => {
    expect(wilson(0, 0)).toBeNull();
    expect(wilson(4, 4)).toEqual([0.5101, 1]);
    expect(wilson(0, 3)).toEqual([0, 0.5615]);
  });

  it('a trace without labelled idle has no false-start rate, not a rate of 0', () => {
    const r = score(demoTrace([{ motion: 'pushups', ms: 6000 }]));
    expect(r.negativeMinutes).toBe(0);
    expect(r.falseStartsPerNegativeMinute).toBeNull();
  });

  it('F1 is the harmonic mean of precision and recall when both are defined', () => {
    const plank = score(readTrace(JSON.parse(read('body.trace.json')))).byExercise.plank;
    expect(plank).toMatchObject({ labelled: 10, counted: 9, truePositives: 9,
      falsePositives: 0, falseNegatives: 1, precision: 1, recall: 0.9,
      recallInterval: [0.5958, 0.9821], f1: 0.9474 });
    const p = plank.precision!;
    const rc = plank.recall!;
    expect(plank.f1).toBeCloseTo((2 * p * rc) / (p + rc), 4);
  });

  it('a recall that became undefined against a defined baseline fails the replay', () => {
    const r = score(demoTrace([{ motion: 'idle', ms: 1000 }]));
    const held = baselineOf(r);
    expect(regressions(r, held)).toEqual([]);
    expect(regressions(r, { ...held, recall: { ...held.recall, pushups: 1 } })).toEqual([
      'demo: pushups recall is undefined (nothing labelled), the baseline holds 1; '
        + 're-record the baseline after reviewing the trace',
    ]);
  });

  it('a class the baseline holds as undefined is not gated until a reviewed baseline', () => {
    const r = score(demoTrace([{ motion: 'pushups', ms: 6000 }]));
    const held = baselineOf(r);
    expect(regressions(r, { ...held, recall: { ...held.recall, pushups: null } })).toEqual([]);
  });
});

describe('replay harness: lunges, jumping jacks and plank', () => {
  it('scores the body trace: every lunge and jack, nine of ten plank seconds, no false start', () => {
    const r = score(readTrace(JSON.parse(read('body.trace.json'))));
    expect(r.byExercise.lunges).toMatchObject({ labelled: 4, counted: 4, recall: 1 });
    expect(r.byExercise.jumpingJacks).toMatchObject({ labelled: 8, counted: 8, recall: 1 });
    // The first picture of a hold credits no time: 9.97 s held is nine whole seconds.
    expect(r.byExercise.plank).toMatchObject({ labelled: 10, counted: 9, precision: 1 });
    expect(r.falseStarts).toBe(0);
    expect(r.sessions.map((s) => s.exercise)).toEqual(['lunges', 'jumpingJacks', 'plank']);
  });
});
