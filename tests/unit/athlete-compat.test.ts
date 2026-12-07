// Scenario E and the migration's proof: the demo athlete (src/demo/synth.ts), now a facade over
// the Synthetic Athlete Engine, produces the poses the hand-written athlete
// produced (tests/unit/legacy-synth.ts, frozen), for every motion, drill and programme.
//
// Equivalence is numerical, not bitwise: the engine evaluates a periodic motion at its time
// inside the cycle (t mod period) where the old code fed the raw time to sin and cos, which
// differs in the last bits. The tolerance is TOL metres (and units of the picture).
import { describe, expect, it } from 'vitest';
import {
  CAMERA_DISTANCE, DEMO, drillMoves, drillNode, DRILLS, pose, programmeAt, programmeLength,
  programmeOf, PROGRAMMES, travelAt, truthCount, type Drill, type Motion,
} from '../../src/demo/synth';
import * as legacy from './legacy-synth';
import type { PoseFrame } from '../../src/vision/types';

const TOL = 1e-9;

const MOTIONS: Motion[] = [
  'absent', 'idle', 'pushups', 'pushupsSag', 'pushupsShallow', 'squats', 'squatsShallow',
  'circlesForward',
  'circlesBackward', 'circlesBent', 'circlesSide', 'circlesAlternate', 'shadowbox',
  'shadowboxGuardDown', 'lunges', 'lungesShallow', 'lungesKneeForward', 'lungesValgus',
  'lungesLean', 'jacks', 'jacksLowArms', 'jacksNarrow', 'plank', 'plankHigh', 'plankSag',
  'plankPike', ...(Object.keys(DRILLS) as Motion[]),
];

/** The largest difference between two frames, over every coordinate and visibility. */
function gap(a: PoseFrame | null, b: PoseFrame | null): number {
  if (a === null || b === null) return a === b ? 0 : Infinity;
  if (a.t !== b.t) return Infinity;
  let worst = 0;
  for (const k of ['world', 'image'] as const) {
    a[k].forEach((l, i) => {
      const m = b[k][i];
      for (const f of ['x', 'y', 'z', 'visibility'] as const) {
        worst = Math.max(worst, Math.abs((l[f] ?? 0) - (m[f] ?? 0)));
      }
    });
  }
  return worst;
}

describe('the demo athlete through the engine (compatibility with the old athlete)', () => {
  it('turns every move a drill can name into the engine\'s motion, and refuses an overlap', () => {
    const moves = ['jab', 'cross', 'leadHook', 'rearHook', 'leadUppercut', 'rearUppercut',
      'leadBodyHook', 'rearBodyUppercut', 'overhand', 'slip', 'slipRear', 'weave', 'weaveBack',
      'duck', 'block', 'parry', 'bodyJab', 'bodyCross', 'stepForward', 'stepBack', 'stepLeft',
      'stepRight', 'shuffle', 'shuffleBack', 'pendulum', 'switchStance', 'angleStep',
      'angleStepBack', 'circling', 'circlingBack', 'leadPivot', 'rearPivot', 'checkPivot'] as const;
    const node = drillNode({ stance: 'orthodox', cycle: 40000,
      moves: moves.map((move, i) => ({ at: i * 1000, move, dur: 300 })) });
    const ids = node.op === 'sequence' ? node.children.filter((c) => c.op === 'motion'
      && c.id !== 'boxing/guard').map((c) => c.op === 'motion' && `${c.id}:${c.params?.hand
      ?? c.params?.toward ?? c.params?.to ?? c.params?.foot ?? ''}`) : [];
    expect(ids).toEqual(['boxing/jab:', 'boxing/cross:', 'boxing/hook:lead',
      'boxing/hook:rear', 'boxing/uppercut:lead', 'boxing/uppercut:rear', 'boxing/bodyHook:lead',
      'boxing/bodyUppercut:rear', 'boxing/overhand:rear', 'boxing/slip:lead', 'boxing/slip:rear',
      'boxing/weave:rear', 'boxing/weave:lead', 'boxing/duck:', 'boxing/block:',
      'boxing/parry:lead', 'boxing/bodyJab:', 'boxing/bodyCross:', 'footwork/step:forward',
      'footwork/step:back', 'footwork/step:left', 'footwork/step:right', 'footwork/shuffle:forward',
      'footwork/shuffle:back', 'footwork/pendulum:', 'footwork/switchStance:',
      'footwork/angleStep:in', 'footwork/angleStep:out', 'footwork/circle:left',
      'footwork/circle:right', 'footwork/pivot:lead', 'footwork/pivot:rear',
      'footwork/pivot:lead']);
    expect(() => drillNode({ stance: 'orthodox', cycle: 1000, moves: [
      { at: 0, move: 'jab', dur: 300 }, { at: 200, move: 'cross', dur: 300 }] }))
      .toThrow(/overlaps/);
  });

  it('lets a punch and a step overlap, whichever starts first, but no third move', () => {
    const drill = (...moves: Array<[number, 'jab' | 'cross' | 'stepForward']>) => drillNode({
      stance: 'orthodox', cycle: 1000, feet: true,
      moves: moves.map(([at, move]) => ({ at, move, dur: 300 })) });
    const ops = (n: ReturnType<typeof drillNode>) => (n.op === 'sequence'
      ? n.children.map((c) => c.op) : []);
    expect(ops(drill([0, 'stepForward'], [100, 'jab']))).toEqual(['parallel', 'motion']);
    expect(ops(drill([100, 'jab'], [100, 'stepForward']))).toEqual(['motion', 'parallel',
      'motion']);
    expect(() => drill([0, 'jab'], [100, 'stepForward'], [350, 'cross'])).toThrow(/overlaps/);
  });

  it.each(Object.keys(DRILLS) as Drill[])('%s: travels the room as before', (d) => {
    for (let t = 0; t < 12000; t += 37) {
      const [a, b] = [travelAt(d, t), legacy.travelAt(d, t)];
      expect(Math.max(Math.abs(a.x - b.x), Math.abs(a.z - b.z))).toBeLessThan(TOL);
    }
    expect(drillMoves(d, 500, 9000)).toEqual(legacy.drillMoves(d, 500, 9000));
  });

  it('plays the programme a name asks for, as before', () => {
    for (const name of ['footwork', 'demo', 'pivots', 'steps', 'nothing of the kind']) {
      expect(programmeOf(name)).toEqual(legacy.programmeOf(name));
    }
    expect(travelAt('idle', 5000)).toEqual({ x: 0, z: 0 });
    expect(CAMERA_DISTANCE).toBe(legacy.CAMERA_DISTANCE);
  });

  it.each(MOTIONS)('%s: every pose of 12 s at 30 fps, as before', (m) => {
    let worst = 0;
    for (let i = 0; i < 360; i++) {
      const t = (i * 1000) / 30;
      worst = Math.max(worst, gap(pose(m, t, t + 17), legacy.pose(m, t, t + 17)));
    }
    expect(worst).toBeLessThan(TOL);
  });

  it.each(Object.keys(PROGRAMMES))('programme %s: one whole loop and a second, as before', (p) => {
    const prog = PROGRAMMES[p];
    const len = programmeLength(prog);
    let worst = 0;
    for (let t = 0; t < len * 1.25; t += 1000 / 15) {
      worst = Math.max(worst, gap(programmeAt(prog, t), legacy.programmeAt(prog, t)));
    }
    expect(worst).toBeLessThan(TOL);
  });

  it('counts the truth of every labelled motion as before', () => {
    const labelled = MOTIONS.filter((m) => !(m in DRILLS));
    for (const m of labelled) {
      for (const ms of [0, 999, 1000, 2000, 2150, 2400, 2500, 2999, 3000, 4800, 6500, 7000,
        8500, 12000, 14000]) {
        expect(truthCount(m, ms)).toEqual(legacy.truthCount(m, ms));
      }
    }
    expect(() => truthCount('boxOrthodox', 3000)).toThrow(/no labelled truth/);
    expect(DEMO).toEqual(legacy.DEMO);
    expect(PROGRAMMES).toEqual(legacy.PROGRAMMES);
    expect(DRILLS).toEqual(legacy.DRILLS);
  });

  it('squeezes the depth of a flat circle in the observer, not in the motion', () => {
    // The one intended change: the old athlete flattened only the wrist's path and let the
    // elbow bow sideways to keep the bones whole, which no camera reports; the observer now
    // squeezes every joint's depth alike and leaves x and y true. Shoulders and wrists, which
    // the circle analyser reads, stay where they were in the picture; elbows no longer bow.
    let worst = 0;
    for (let t = 0; t < 2000; t += 50) {
      const a = pose('circlesFlat', t)!;
      const b = legacy.pose('circlesFlat', t)!;
      for (const i of [11, 12, 15, 16]) {
        worst = Math.max(worst, Math.abs(a.image[i].x - b.image[i].x),
          Math.abs(a.image[i].y - b.image[i].y));
      }
      expect(Math.abs(a.world[0].z)).toBeCloseTo(0.08 * 0.3, 2);
    }
    expect(worst).toBeLessThan(0.01);
  });
});
