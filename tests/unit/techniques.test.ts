import { describe, expect, it } from 'vitest';
import { ArmCircleAnalyzer } from '../../src/analysis/armCircles';
import { Coach } from '../../src/analysis/coach';
import { SCORE_MIN_FPS, SIGNAL_WARMUP, SignalMeter } from '../../src/analysis/quality';
import { ShadowboxAnalyzer, type ShadowboxEvent } from '../../src/analysis/shadowbox';
import {
  FOOT_GAP, FOOTWORK_WINDOW, FootworkReader, PLANT_STILL,
} from '../../src/analysis/footwork';
import { turnBetween } from '../../src/analysis/stance';
import { matchCombo, punchNumber, roleOf } from '../../src/analysis/techniques';
import {
  drillMoves, DRILLS, pose, type Drill, type Motion, type Move,
} from '../../src/demo/synth';
import { LM, type PoseFrame } from '../../src/vision/types';
import { coach, feed, frames, upperBody } from './helpers';

/** What each move of a drill is to the analyser: written by hand, the tests' truth. */
const IS: Record<Move, string> = {
  jab: 'lead:straight', cross: 'rear:straight', leadHook: 'lead:hook', rearHook: 'rear:hook',
  leadUppercut: 'lead:uppercut', rearUppercut: 'rear:uppercut', leadBodyHook: 'lead:bodyHook',
  rearBodyUppercut: 'rear:bodyUppercut', overhand: 'rear:overhand', slip: 'slip',
  slipRear: 'slip', weave: 'roll', weaveBack: 'roll', duck: 'duck', block: 'block', parry: 'parry',
  bodyJab: 'lead:bodyStraight', bodyCross: 'rear:bodyStraight',
  stepForward: 'stepForward', stepBack: 'stepBack', stepLeft: 'stepLeft', stepRight: 'stepRight',
  shuffle: 'shuffle', shuffleBack: 'shuffle', pendulum: 'pendulum', switchStance: 'switchStance',
  angleStep: 'angleStep', angleStepBack: 'angleStep', circling: 'circling',
  circlingBack: 'circling', leadPivot: 'leadPivot', rearPivot: 'rearPivot', checkPivot: 'checkHook',
};
const ALL = Object.keys(DRILLS) as Drill[];
const CLEAN = ALL.filter((d) => d !== 'sloppy');
/** Drills whose feet move: a camera at a desk never sees them. */
const FEET = ALL.filter((d) => DRILLS[d].feet);

/** Every technique the analyser read, in order: role:kind for a punch, the name of a defence or
 *  of a footwork move. */
const read = (ev: ShadowboxEvent[]) => ev.flatMap((e) => (e.type === 'punch'
  ? [`${e.role}:${e.kind}`] : e.type === 'defence' ? [e.defence as string]
    : e.type === 'footwork' ? [e.move as string] : []));
const run = (fs: Array<PoseFrame | null>) => {
  const a = new ShadowboxAnalyzer();
  return { a, ev: feed(a, fs) };
};
const truth = (d: Drill, ms: number) => drillMoves(d, 0, ms).map((m) => IS[m.move]);
/** The same movement with both hands hanging by the thighs. */
const handsDown = (fs: Array<PoseFrame | null>) => fs.map((f) => {
  const g = structuredClone(f!);
  for (const [s, e, w] of [[11, 13, 15], [12, 14, 16]]) {
    g.world[e] = { ...g.world[s], y: g.world[s].y + 0.28 };
    g.world[w] = { ...g.world[s], y: g.world[s].y + 0.55 };
  }
  return g;
});

describe('boxing techniques', () => {
  it.each(ALL)('%s: reads exactly the moves thrown, in order, and nothing else', (d) => {
    const ms = DRILLS[d].cycle * 4;
    expect(read(run(frames(d, ms)).ev)).toEqual(truth(d, ms));
  });

  it.each(ALL.filter((d) => !FEET.includes(d)))('%s: the same with the hips out of view, at a desk', (d) => {
    const ms = DRILLS[d].cycle * 2;
    expect(read(run(upperBody(frames(d, ms))).ev)).toEqual(truth(d, ms));
  });

  it.each(['idle', 'circlesForward', 'circlesBackward', 'circlesBent', 'circlesSide',
    'circlesAlternate', 'circlesFlat', 'pushups', 'squats',
    'squatsShallow'] as Motion[])('%s is no technique', (m) => {
    const { a, ev } = run(frames(m, 10000));
    expect(read(ev)).toEqual([]);
    expect(a.snapshot().graded).toBe(0);
  });

  it.each([...ALL, 'shadowbox'] as Motion[])('%s is no arm circle, and the coach opens shadowboxing only', (d) => {
    const c = new ArmCircleAnalyzer();
    feed(c, frames(d, 60000));
    expect(c.snapshot().forward + c.snapshot().backward).toBe(0);
    const { events } = coach([{ motion: d, ms: 8000 }]);
    expect(events.flatMap((e) => (e.type === 'start' ? [e.exercise] : []))).toEqual(['shadowbox']);
  });

  it('arms circling out of step before and after punches stay arm circles', () => {
    const { events } = coach([
      { motion: 'circlesAlternate', ms: 7000 }, { motion: 'idle', ms: 7000 },
      { motion: 'boxOrthodox', ms: 6000 }, { motion: 'idle', ms: 7000 },
      { motion: 'circlesAlternate', ms: 7000 }]);
    expect(events.flatMap((e) => (e.type === 'start' ? [e.exercise] : [])))
      .toEqual(['armCircles', 'shadowbox', 'armCircles']);
  });

  it.each(['slips', 'rolls', 'ducks'] as const)('%s with the hands down is no defence', (d) => {
    expect(read(run(handsDown(frames(d, 6000))).ev)).toEqual([]);
  });

  it('a step aside that stays there is no slip, and raising hanging hands is no punch', () => {
    const still = frames('slips', 600).slice(-1)[0]!;
    const step = frames('idle', 5000).map((f, i) => {
      const g = structuredClone(still);
      g.t = f!.t;
      if (i > 30) for (const l of g.image) l.x += 0.15;
      return g;
    });
    // Both feet arrive at once: a shuffle, not a slip.
    expect(read(run(step).ev)).toEqual(['shuffle']);
    const { events } = coach([{ motion: 'idle', ms: 2000 }, { motion: 'blocks', ms: 100 }]);
    expect(events.filter((e) => e.type === 'action')).toEqual([]);
  });

  it('a head never measured (no shoulder width) moves nothing', () => {
    const flat = frames('slips', 2400).map((f) => {
      const g = structuredClone(f!);
      g.image[12].x = g.image[11].x;
      return g;
    });
    expect(read(run(flat).ev)).toEqual([]);
  });

  it('a one-handed block is read too, hidden arms are not', () => {
    const one = frames('blocks', 1500).map((f) => {
      const g = structuredClone(f!);
      g.world[16] = { ...g.world[16], y: -0.6 };
      return g;
    });
    expect(run(one).ev).toContainEqual(expect.objectContaining({ defence: 'block', hand: 'left' }));
    const hidden = structuredClone(one);
    for (const f of hidden) for (const k of [13, 14, 15, 16]) f.world[k].visibility = 0.1;
    expect(read(run(hidden).ev)).toEqual([]);
  });
});

describe('combinations and stance', () => {
  it('names a run of punches by the longest combination it opens with', () => {
    expect(matchCombo([1, 2])).toBe('1-2');
    expect(matchCombo([1, 2, 3, 6])).toBe('1-2-3');
    expect(matchCombo([1, 1, 2])).toBe('1-1-2');
    expect(matchCombo([3, 1, 2])).toBeNull();
    expect(matchCombo([1])).toBeNull();
  });

  it('counts each combination of the drill once per repetition', () => {
    const none = { '1-2': 0, '1-2-3': 0, '1-1-2': 0, '1-2-3-2': 0, '1-6-3-2': 0, '1-2-pivot': 0,
      '1-back': 0 };
    expect(run(frames('combos', 18000)).a.snapshot().combos)
      .toEqual({ ...none, '1-2': 3, '1-2-3': 3, '1-1-2': 3 });
    expect(run(frames('combosMore', 12000)).a.snapshot().combos)
      .toEqual({ ...none, '1-2-3-2': 2, '1-6-3-2': 2 });
    expect(run(frames('combosFootwork', 16000)).a.snapshot().combos)
      .toEqual({ ...none, '1-2-pivot': 2, '1-back': 2 });
    expect(run(frames('stepCombos', 8000)).a.snapshot().combos,
      'a step in between the punches is no part of the combination').toEqual({ ...none, '1-2': 2 });
    expect(run(upperBody(frames('combosFootwork', 16000))).a.snapshot().combos,
      'without the feet the footwork that closes them is missing')
      .toMatchObject({ '1-2': 2, '1-2-pivot': 0, '1-back': 0 });
    expect(run(frames('overhand', 9000)).a.snapshot().combos).toEqual(none);
  });

  it('reads a pivot on the ball of the foot, whose heel and ankle swing, as a pivot', () => {
    const [from, to] = [0, 750].map((t) => pose('pivots', t)!.image);
    const torso = Math.abs(from[LM.lShoulder].y - from[LM.lHip].y);
    const moved = (k: number) => Math.hypot(to[k].x - from[k].x, to[k].y - from[k].y) / torso;
    expect(moved(LM.lHeel), 'the planted heel swings').toBeGreaterThan(PLANT_STILL);
    expect(read(run(frames('pivots', 900)).ev)).toEqual(['leadPivot']);
  });

  it('holds footwork over a short gap in the feet, and starts afresh after a long one', () => {
    const hide = (d: Drill, ms: number) => frames(d, DRILLS[d].cycle * 2).map((f) => {
      const local = f!.t % DRILLS[d].cycle;
      if (local < 250 || local >= 250 + ms) return f;
      const g = structuredClone(f!);
      g.image[LM.lAnkle] = { ...g.image[LM.lAnkle], visibility: 0.3 };
      return g;
    });
    for (const d of ['lateral', 'steps', 'pivots'] as Drill[]) {
      expect(read(run(hide(d, 30)).ev), d).toEqual(truth(d, DRILLS[d].cycle * 2));
    }
    expect(read(run(hide('lateral', FOOT_GAP + 100)).ev)).toEqual(['stepRight', 'stepRight']);
  });

  it('measures across the picture by its aspect: the same footwork wide, square and tall', () => {
    /** The picture of a camera of this aspect, with every sideways distance `share` as long. */
    const seen = (d: Drill, aspect: number, share: number) => {
      const a = new ShadowboxAnalyzer();
      a.aspect = aspect;
      return read(feed(a, frames(d, DRILLS[d].cycle * 2).map((f) => {
        const g = structuredClone(f!);
        for (const l of g.image) l.x = 0.5 + ((l.x - 0.5) * share) / aspect;
        return g;
      })));
    };
    for (const aspect of [16 / 9, 1, 9 / 16]) {
      // A side step of 0.6 x 30 cm, and pivots.
      expect(seen('lateral', aspect, 0.6)).toEqual(truth('lateral', DRILLS.lateral.cycle * 2));
      expect(seen('pivots', aspect, 1)).toEqual(truth('pivots', DRILLS.pivots.cycle * 2));
    }
  });

  it.each(['slips', 'rolls', 'ducks', 'parries'] as Drill[])(
    '%s: the same while the view of the hips flickers', (d) => {
      const ms = DRILLS[d].cycle * 2;
      const fs = frames(d, ms).map((f, i) => {
        const g = structuredClone(f!);
        if ((i >> 2) % 2) for (const k of [LM.lHip, LM.rHip]) g.world[k].visibility = 0.4;
        return g;
      });
      expect(read(run(fs).ev)).toEqual(truth(d, ms));
    });

  it('names the foot that set off first, or the one that swung, in either stance', () => {
    const first = (d: Drill) => run(frames(d, DRILLS[d].cycle)).ev
      .flatMap((e) => (e.type === 'footwork' ? [`${e.move}:${e.first}`] : []));
    expect(first('lateral')).toEqual(['stepLeft:left', 'stepRight:right']);
    expect(first('steps')).toEqual(['stepForward:left', 'stepBack:right']);
    expect(first('pivots')).toEqual(['leadPivot:right', 'leadPivot:right', 'rearPivot:left',
      'rearPivot:left']);
    expect(first('pivotsSouthpaw')).toEqual(['leadPivot:left', 'leadPivot:left',
      'rearPivot:right', 'rearPivot:right']);
  });

  it('names no footwork for feet that never settle, and drops the trip after its window', () => {
    // A foot that keeps fidgeting is no step: the trip is dropped once it outlasts its window.
    const still = frames('lateral', 400)[0]!;
    const foot: number[] = [LM.lAnkle, LM.lHeel, LM.lFootIndex];
    const reader = new FootworkReader();
    const out = [];
    for (let t = 0; t < FOOTWORK_WINDOW + 1500; t += 1000 / 30) {
      const dx = 0.06 * Math.sin((2 * Math.PI * t) / 400);
      const image = still.image.map((p, i) => (foot.includes(i) ? { ...p, x: p.x + dx } : p));
      out.push(...reader.update({ ...still, t, image }, 'orthodox'));
      if (t > 600 && t < FOOTWORK_WINDOW) expect(reader.movingSince).not.toBeNull();
    }
    expect(out).toEqual([]);
  });

  it('reads the stance from depth, and a square stance as unknown (left hand leads)', () => {
    expect(run(frames('boxOrthodox', 3000)).a.snapshot().stance).toBe('orthodox');
    expect(run(frames('boxSouthpaw', 3000)).a.snapshot().stance).toBe('southpaw');
    const square = run(frames('shadowbox', 3000)).a.snapshot();
    expect(square.stance).toBeNull();
    expect(square.byRole).toEqual({ lead: 2, rear: 2 });
    expect(roleOf('right', 'southpaw')).toBe('lead');
    expect(punchNumber('hook', 'rear')).toBe(4);
    expect(punchNumber('overhand', 'rear')).toBe(0);
    expect(turnBetween(179, -179)).toBe(2);
    expect(turnBetween(-20, 15)).toBe(35);
  });

  it('forgets a stance once the person stands square', () => {
    const a = new ShadowboxAnalyzer();
    feed(a, frames('boxSouthpaw', 3000));
    const ev = feed(a, frames('shadowbox', 9000).map((f) => ({ ...f!, t: f!.t + 3000 })));
    expect(ev).toContainEqual(expect.objectContaining({ type: 'stance', stance: null }));
  });

  it('the coach passes on stance, techniques and grades without counting them as punches', () => {
    const c = new Coach('shadowbox');
    c.begin(0);
    const ev = frames('combos', 6000).flatMap((f) => c.update(f, f!.t));
    const types = (t: string) => ev.filter((e) => e.type === t);
    expect(types('stance')).toHaveLength(1);
    expect(types('action').map((e) => 'technique' in e && e.technique)).toEqual(
      ['jab', 'cross', 'jab', 'cross', 'hook', 'jab', 'jab', 'cross']);
    expect(types('technique').map((e) => 'label' in e && e.label)).toEqual(
      ['1-2', '1-2-3', '1-1-2']);
    expect(types('grade')).toHaveLength(8);
    const end = c.stop(6000)[0];
    expect(end.type === 'end' && end.summary).toMatchObject({
      count: 8, detail: { straight: 7, hook: 1, lead: 5, rear: 3, graded: 8, '1-1-2': 1 } });
  });
});

describe('signal quality (R09)', () => {
  const meter = (fps: number, latency: number, n = 60) => {
    const m = new SignalMeter();
    for (let i = 0; i < n; i++) m.push((i * 1000) / fps, latency);
    return m;
  };

  it('allows a score from 24 fps and up to 100 ms of p95 latency, once it has seen enough', () => {
    expect(meter(30, 20).read()).toEqual({ fps: 30, latency: 20, scoreable: true });
    expect(meter(24, 100).read().scoreable).toBe(true);
    expect(meter(23, 20).read().scoreable).toBe(false);
    expect(meter(30, 101).read().scoreable).toBe(false);
    expect(meter(30, 20, SIGNAL_WARMUP - 1).read().scoreable).toBeNull();
    const m = meter(30, 20);
    for (let i = 0; i < 2; i++) m.push(2000 + i * 33, 500);
    expect(m.read().scoreable, 'two late frames of sixty are within the 95th percentile').toBe(true);
    for (let i = 2; i < 6; i++) m.push(2000 + i * 33, 500);
    expect(m.read()).toMatchObject({ latency: 500, scoreable: false });
    m.reset();
    expect(m.read().scoreable).toBeNull();
    const stuck = new SignalMeter();
    for (let i = 0; i < 20; i++) stuck.push(5, 0);
    expect(stuck.read()).toMatchObject({ fps: 0, scoreable: false });
  });

  it('gives no score at any frame rate where punch recall falls below 90 %', () => {
    const punch = (x: string) => x.includes(':');
    const recall = (fps: number) => {
      let thrown = 0;
      let hit = 0;
      for (const d of CLEAN) {
        const ms = DRILLS[d].cycle * 4;
        const want = truth(d, ms).filter(punch);
        const got = read(run(frames(d, ms, fps)).ev).filter(punch);
        thrown += want.length;
        for (const k of new Set(want)) {
          const n = (xs: string[]) => xs.filter((x) => x === k).length;
          hit += Math.min(n(want), n(got));
        }
      }
      return hit / thrown;
    };
    const rates = [15, 24, 30].map((fps) => ({ fps, recall: recall(fps) }));
    console.info(rates.map((r) => `${r.fps} fps: recall ${(100 * r.recall).toFixed(1)} %`).join(', '));
    for (const r of rates) {
      if (r.recall < 0.9) expect(meter(r.fps, 0).read().scoreable).toBe(false);
      if (r.fps >= SCORE_MIN_FPS) expect(r.recall).toBeGreaterThanOrEqual(0.9);
    }
  });

  it('counts but does not grade punches while the signal is too poor', () => {
    const a = new ShadowboxAnalyzer();
    a.scoring = false;
    feed(a, frames('boxOrthodox', 6000));
    expect(a.snapshot()).toMatchObject({ punches: 8, graded: 0, formPoints: 0, lastScore: null });
  });

  it('facing the lens, straight punches count without a grade or a bent-arm fault', () => {
    const s = run(frames('boxFrontal', 12000)).a.snapshot();
    expect(s.byKind).toMatchObject({ straight: 8, hook: 4, uppercut: 4 });
    expect(s.faults.bentPunch).toBe(0);
    expect(s.graded, 'only the uppercuts, which rise in the picture').toBe(4);
  });
});
