import { describe, expect, it } from 'vitest';
import { onForearm, arm } from '../../src/analysis/body';
import { Coach, type CoachEvent, type SessionSummary } from '../../src/analysis/coach';
import { QualityGate } from '../../src/analysis/gate';
import { quantile, TimedEma } from '../../src/analysis/geometry';
import { JACK_MAX_MS, JumpingJackAnalyzer } from '../../src/analysis/jumpingJacks';
import { LUNGE_MAX_MS, LungeAnalyzer } from '../../src/analysis/lunges';
import { PlankAnalyzer } from '../../src/analysis/plank';
import { SquatAnalyzer } from '../../src/analysis/squats';
import { JACK_MS, LUNGE_MS, pose, SQUAT_MS, type Motion } from '../../src/demo/synth';
import { LM, type PoseFrame } from '../../src/vision/types';

// The thresholds of the new exercises were set on the demo athlete. These tests feed them what
// the demo never does: walking, other stances, lying down, kneeling, dropouts, noise and slow
// cameras (from the independent review of pull request 35).

/** A stretch of movement: the picture at `local` ms into it, stamped with the time t. */
interface Part { ms: number; at: (local: number, t: number) => PoseFrame }

const go = (motion: Motion, ms: number): Part => ({ ms, at: (l, t) => pose(motion, l, t)! });
const freeze = (motion: Motion, phase: number, ms: number): Part =>
  ({ ms, at: (_l, t) => pose(motion, phase, t)! });
const alter = (p: Part, g: (f: PoseFrame, local: number) => void): Part => ({
  ms: p.ms,
  at: (l, t) => {
    const f = p.at(l, t);
    g(f, l);
    return f;
  },
});
const stand = go('idle', 1500);
const rest = go('idle', 14000);

/** Runs an automatic coach over the parts; what it would have saved. */
/** What automatic mode recognises at `fps`, without the gate's rate limits: these tests are of
 *  the recognition itself; tests/unit/gate.test.ts holds the limits. */
function sessions(parts: Part[], fps = 30): SessionSummary[] {
  const c = new Coach(null, {}, new QualityGate(false));
  const events: CoachEvent[] = [];
  const total = parts.reduce((s, x) => s + x.ms, 0);
  for (let t = 0; t < total; t += 1000 / fps) {
    let start = 0;
    let k = 0;
    while (t >= start + parts[k].ms) start += parts[k++].ms;
    events.push(...c.update(parts[k].at(t - start, t), t));
  }
  events.push(...c.stop(total));
  return events.flatMap((e) => (e.type === 'end' ? [e.summary] : []));
}
const short = (ss: SessionSummary[]) => ss.map((s) => `${s.exercise} ${s.count}`);

/** Seeded Gaussian noise of `sigma` metres. */
function gauss(sigma: number, seed = 1) {
  let x = seed;
  const u = () => (x = (x * 16807) % 2147483647) / 2147483647;
  return () => sigma * Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u());
}
const noisy = (p: Part, sigma: number, seed = 1): Part => {
  const g = gauss(sigma, seed);
  return alter(p, (f) => {
    for (const l of f.world) Object.assign(l, { x: l.x + g(), y: l.y + g(), z: l.z + g() });
  });
};

/** The same movement with the feet `w` hip widths apart. */
const stance = (p: Part, w: number): Part => alter(p, (f) => {
  const d = 0.1 * w - 0.1;
  for (const [knee, ankle, side] of [[LM.lKnee, LM.lAnkle, 1], [LM.rKnee, LM.rAnkle, -1]]) {
    f.world[ankle].x += side * d;
    f.world[knee].x += (side * d) / 2;
    f.image[ankle].x += side * d * 0.45;
  }
});

// Hip and knee flexion (degrees) over a gait cycle, as gait laboratories report them.
const HIP = [[0, 30], [0.1, 26], [0.3, 8], [0.5, -10], [0.6, -4], [0.73, 18], [0.85, 31], [1, 30]];
const KNEE = [[0, 4], [0.15, 18], [0.4, 5], [0.5, 12], [0.6, 38], [0.73, 62], [0.87, 28],
  [0.97, 3], [1, 4]];
const curve = (xs: number[][], p: number) => {
  const i = Math.max(1, xs.findIndex(([x]) => p <= x));
  const [[x0, y0], [x1, y1]] = [xs[i - 1], xs[i]];
  return y0 + ((y1 - y0) * (p - x0)) / (x1 - x0);
};
/** Level walking; yaw 0 is seen from the side, 90 walks towards the camera. */
const walk = (ms: number, yaw = 0, cycle = 1100): Part => ({
  ms,
  at: (l, t) => {
    const f = pose('idle', l, t)!;
    const rad = Math.PI / 180;
    const pts = new Map<number, number[]>();
    for (const i of [0, 11, 12, 13, 14, 15, 16, 23, 24]) {
      pts.set(i, [f.world[i].z, f.world[i].y, f.world[i].x]);
    }
    for (const [hip, knee, ankle, off] of [[23, 25, 27, 0], [24, 26, 28, 0.5]]) {
      const p = (l / cycle + off) % 1;
      const th = curve(HIP, p) * rad;
      const sh = th - curve(KNEE, p) * rad;
      const [x, y, z] = pts.get(hip)!;
      const k = [x - 0.45 * Math.sin(th), y + 0.45 * Math.cos(th), z];
      pts.set(knee, k);
      pts.set(ankle, [k[0] - 0.43 * Math.sin(sh), k[1] + 0.43 * Math.cos(sh), z]);
    }
    const [c, s] = [Math.cos(yaw * rad), Math.sin(yaw * rad)];
    for (const [i, [x, y, z]] of pts) {
      const X = x * c + z * s;
      Object.assign(f.world[i], { x: X, y, z: z * c - x * s });
      Object.assign(f.image[i], { x: 0.5 + X * 0.45, y: 0.52 + y * 0.45 });
    }
    return f;
  },
});

/** A body lying or kneeling side on: x and y of each left joint, the right one behind it. */
const still = (ms: number, joints: Record<number, [number, number]>): Part =>
  alter(freeze('plank', 2500, ms), (f) => {
    for (const [k, [x, y]] of Object.entries(joints)) {
      for (const [id, z] of [[Number(k), -0.12], [Number(k) + 1, 0.12]]) {
        Object.assign(f.world[id], { x, y, z });
        Object.assign(f.image[id], { x: 0.5 + x * 0.45, y: 0.6 + y * 0.45 });
      }
    }
  });
const flat = (ms: number) => still(ms, { 11: [-0.55, 0], 13: [-0.27, 0.02], 15: [0, 0.02],
  23: [0, 0], 25: [0.45, 0], 27: [0.88, 0] });
const fours = (ms: number) => still(ms, { 11: [-0.5, -0.45], 13: [-0.5, -0.2], 15: [-0.5, 0.05],
  23: [0, -0.4], 25: [0, 0.05], 27: [0.43, 0.05] });
const kneePlank = (ms: number) => still(ms, { 11: [-0.5, -0.23], 13: [-0.5, 0.05],
  15: [-0.77, 0.05], 23: [-0.02, -0.09], 25: [0.41, 0.04], 27: [0.84, 0.05] });
/** Bent over with the arms hanging: the torso lies, the legs stand. */
const bentOver = (ms: number) => still(ms, { 11: [-0.5, -0.9], 13: [-0.5, -0.62],
  15: [-0.5, -0.35], 23: [0, -0.88], 25: [0, -0.43], 27: [0, 0] });

const top = (ms: number) => freeze('pushups', 0, ms);

describe('push-ups and planks', () => {
  it('keep a rest at the top inside the set, and count no push-up twice', () => {
    for (const ms of [2000, 3000, 4000, 5000]) {
      const s = sessions([stand, go('pushups', 10000), top(ms), go('pushups', 6000), rest]);
      expect(short(s), `${ms} ms`).toEqual(['pushups 8']);
    }
    expect(short(sessions([stand, go('pushups', 10000), top(5000), go('pushups', 10000),
      top(5000), go('pushups', 10000), rest]))).toEqual(['pushups 15']);
  });

  it('count a plank between push-ups from its own start, and each push-up once', () => {
    for (const fps of [10, 30]) {
      const s = sessions([stand, go('pushups', 10000), top(12000), go('pushups', 6000), top(500),
        rest], fps);
      expect(s.map((x) => x.exercise), `${fps} fps`).toEqual(['pushups', 'plank', 'pushups']);
      expect([s[0].count, s[2].count]).toEqual([5, 3]);
      expect(s[1].count).toBeGreaterThanOrEqual(11);
      expect(s[1].count).toBeLessThanOrEqual(13);
    }
    const s = sessions([stand, go('pushups', 10000), go('plank', 8000), rest]);
    expect(s.map((x) => x.exercise)).toEqual(['pushups', 'plank']);
    expect(s[0].count).toBe(5);
    expect(s[1].count).toBeLessThanOrEqual(8);
  });

  it('call the set-up before push-ups nothing', () => {
    for (const ms of [500, 1000, 2000]) {
      expect(short(sessions([stand, top(ms), go('pushups', 10000), rest])), `${ms} ms`)
        .toEqual(['pushups 5']);
    }
  });

  it('take a change between straight arms and forearms for the same plank', () => {
    const s = sessions([stand, top(5000), go('plank', 5000), top(5000), go('plank', 5000), rest]);
    expect(s.map((x) => x.exercise)).toEqual(['plank']);
    expect(s[0].faults).toEqual({});
    expect(s[0].count).toBeGreaterThanOrEqual(19);
    expect(onForearm(arm(pose('plank', 0)!, 'left'))).toBe(true);
    expect(onForearm(arm(pose('pushups', 1000)!, 'left'))).toBe(false);
  });

  it('hold a noisy plank as one plank', () => {
    for (const motion of ['plank', 'plankHigh'] as const) {
      for (const sigma of [0.01, 0.015, 0.02]) {
        for (const fps of [10, 30]) {
          const s = sessions([stand, noisy(go(motion, 30000), sigma), rest], fps);
          const what = `${motion} ${sigma} m ${fps} fps`;
          expect(s.map((x) => x.exercise), what).toEqual(['plank']);
          expect(s[0].count, what).toBeGreaterThanOrEqual(27);
          expect(s[0].detail.bestS, what).toBeGreaterThanOrEqual(27);
          expect(s[0].faults, what).toEqual({});
        }
      }
    }
  });

  it('save nothing for lying flat, kneeling, a knee plank or bending over', () => {
    for (const p of [flat(30000), fours(15000), kneePlank(15000), bentOver(10000)]) {
      expect(sessions([stand, p, rest])).toEqual([]);
      expect(sessions([stand, noisy(p, 0.015), rest])).toEqual([]);
      const a = new PlankAnalyzer();
      for (let t = 0; t < p.ms; t += 33) expect(a.update(p.at(t, t))).toEqual([]);
      expect(a.snapshot().heldMs).toBe(0);
    }
  });

  it('name no fault on the way into a plank and out of it', () => {
    const s = sessions([stand, fours(1500), go('plank', 10000), fours(1500), rest]);
    expect(s).toHaveLength(1);
    expect(s[0]).toMatchObject({ exercise: 'plank', faults: {} });
    // The knees leave the floor a moment before the smoothed reading says so.
    expect(s[0].count).toBeGreaterThanOrEqual(9);
  });

  it('keep the longest hold of each plank its own', () => {
    const s = sessions([stand, go('plank', 10000), go('idle', 9000), go('plank', 8000), rest]);
    expect(s.map((x) => x.exercise)).toEqual(['plank', 'plank']);
    for (const [k, held] of [10, 8].entries()) {
      expect(Math.abs(s[k].count - held), `plank ${k}`).toBeLessThanOrEqual(1);
      expect(s[k].detail).toEqual({ heldS: s[k].count, bestS: s[k].count });
    }
  });

  it('time a plank on a slow camera, and a set\'s hold from the set', () => {
    const a = new PlankAnalyzer();
    for (let t = 0; t <= 30000; t += 300) a.update(pose('plank', t, t));
    expect(a.snapshot().heldMs).toBe(30000);
    a.restart();
    expect(a.snapshot().runMs).toBe(0);
  });
});

describe('lunges', () => {
  it('are not seen in a walk, from any side', () => {
    for (const yaw of [0, 45, 90]) {
      for (const cycle of [1100, 1400]) {
        for (const fps of [15, 30]) {
          const s = sessions([stand, walk(6000, yaw, cycle), rest], fps);
          expect(s, `yaw ${yaw}, ${cycle} ms, ${fps} fps`).toEqual([]);
        }
      }
    }
    expect(sessions([stand, noisy(walk(6000), 0.015), rest])).toEqual([]);
    const s = sessions([stand, go('lunges', 9600), walk(3000), rest]);
    expect(short(s)).toEqual(['lunges 4']);
    expect(s[0].faults).toEqual({});
    expect(short(sessions([stand, go('squats', 10000), walk(3000), rest]))).toEqual(['squats 4']);
  });

  it('survive a leg lost for a picture, and never turn into squats when it stays lost', () => {
    const blink = alter(go('lunges', 19200), (f, l) => {
      if (Math.round(l / 33.33) % 30 === 10) f.world[LM.rAnkle].visibility = 0.45;
    });
    expect(short(sessions([stand, blink, rest]))).toEqual(['lunges 8']);
    const hidden = alter(go('lunges', 19200), (f) => {
      for (const k of [LM.rKnee, LM.rAnkle]) f.world[k].visibility = 0.45;
    });
    expect(sessions([stand, hidden, rest])).toEqual([]);
  });

  it('name no form fault on clean lunges with noise, and still name a real one', () => {
    for (const sigma of [0.01, 0.015]) {
      for (const seed of [1, 7, 42]) {
        const a = new LungeAnalyzer();
        const p = noisy(go('lunges', 24000), sigma, seed);
        for (let t = 0; t < 24500; t += 1000 / 30) a.update(p.at(t, t));
        const s = a.snapshot();
        expect(s.reps, `${sigma} m, seed ${seed}`).toBe(10);
        expect(s.faults, `${sigma} m, seed ${seed}`)
          .toEqual({ lungeShallow: 0, kneeForward: 0, kneeValgus: 0, torsoLean: 0 });
      }
    }
    const b = new LungeAnalyzer();
    const bad = noisy(go('lungesKneeForward', 12000), 0.01);
    for (let t = 0; t < 12500; t += 1000 / 30) b.update(bad.at(t, t));
    expect(b.snapshot().faults.kneeForward).toBe(5);
  });

  it('judge a caving knee only facing the camera', () => {
    const a = new LungeAnalyzer();
    for (let t = 0; t < 4900; t += 33) {
      const f = pose('lungesValgus', t, t)!;
      // The same athlete from the side: a quarter turn back.
      for (const l of f.world) Object.assign(l, { x: l.z, z: -l.x });
      a.update(f);
    }
    expect(a.snapshot()).toMatchObject({ reps: 2, faults: { kneeValgus: 0 } });
  });

  it('do not count kneeling, or a bottom and a standing with a minute unseen between', () => {
    const kneel: Part[] = [go('lunges', 1200), freeze('lunges', 1200, 10000),
      { ms: 1200, at: (l, t) => pose('lunges', 1200 + l, t)! }];
    expect(sessions([stand, ...kneel, rest])).toEqual([]);
    expect(LUNGE_MAX_MS).toBeLessThan(10000);
    const a = new LungeAnalyzer();
    for (let t = 0; t < 1200; t += 33) a.update(pose('lunges', t, t));
    for (let t = 61200; t < 62200; t += 33) expect(a.update(pose('idle', t, t))).toEqual([]);
    expect(a.snapshot().reps).toBe(0);
  });

  it('and jacks count every rep at slow and fast cameras', () => {
    const cases = [['lunges', LungeAnalyzer, LUNGE_MS, 8], ['jacks', JumpingJackAnalyzer, JACK_MS,
      20]] as const;
    for (const [motion, Analyzer, period, n] of cases) {
      for (const speed of motion === 'lunges' ? [0.7, 1, 1.5] : [0.7, 1]) {
        for (const fps of [8, 10, 15, 30, 60]) {
          for (let offset = 0; offset < 4; offset++) {
            const a = new Analyzer();
            const work = (period * n) / speed;
            for (let t = (offset * 250) / fps; t < 700 + work + 600; t += 1000 / fps) {
              const l = t - 700;
              a.update(pose(motion, l < 0 || l >= work ? 0 : l * speed, t));
            }
            expect(a.snapshot(), `${motion} x${speed} ${fps} fps +${offset}`)
              .toMatchObject({ reps: n, partials: 0 });
          }
        }
      }
    }
  });
});

describe('jumping jacks', () => {
  it('are not seen in boxing or arm circles, whatever the stance', () => {
    const cases = [['shadowbox', 'shadowbox'], ['boxOrthodox', 'shadowbox'],
      ['blocks', 'shadowbox'], ['circlesForward', 'armCircles'], ['circlesSide', 'armCircles']] as
      const;
    for (const [motion, ex] of cases) {
      const natural = short(sessions([stand, go(motion, 12000), rest]));
      for (const w of [1.45, 1.6, 1.8, 2.2]) {
        const s = sessions([stand, stance(go(motion, 12000), w), rest]);
        expect(new Set(s.map((x) => x.exercise)), `${motion}, stance ${w}`).toEqual(new Set([ex]));
        expect(short(s), `${motion}, stance ${w}`).toEqual(natural);
      }
    }
    // The feet drifting about the closed stance while the arms circle.
    const drift = alter(stance(go('circlesForward', 12000), 1.5), (f, l) => {
      const d = 0.01 * Math.sin(l / 700);
      f.world[LM.lAnkle].x += d;
      f.world[LM.rAnkle].x -= d;
    });
    expect(sessions([stand, drift, rest]).map((s) => s.exercise)).toEqual(['armCircles']);
  });

  it('open and close within JACK_MAX_MS, or are no jack', () => {
    const a = new JumpingJackAnalyzer();
    const open = JACK_MAX_MS + 500;
    const at = (t: number) => (t < 500 ? t : t < 500 + open ? 500 : t - open);
    for (let t = 0; t < 1000 + open; t += 33) a.update(pose('jacks', at(t), t));
    expect(a.snapshot()).toMatchObject({ reps: 0, partials: 0 });
  });

  it('done only by half open no session', () => {
    for (const motion of ['jacksLowArms', 'jacksNarrow', 'lungesShallow'] as const) {
      expect(sessions([stand, go(motion, 9600), rest]).map((s) => s.exercise), motion).toEqual([]);
    }
  });

  it('keep a set with a pause shorter than END_IDLE one set, each rep once', () => {
    expect(short(sessions([stand, go('squats', 10000), go('idle', 5000), go('squats', 10000),
      rest]))).toEqual(['squats 8']);
  });
});

describe('the squat analyser', () => {
  it('counts no bend in a split stance', () => {
    const a = new SquatAnalyzer();
    for (let t = 0; t < 9600; t += 33) expect(a.update(pose('lunges', t, t))).toEqual([]);
  });

  it('and the lunge analyser share no rep, alone or one after the other', () => {
    for (const fps of [10, 30]) {
      const squats = go('squats', 5 * SQUAT_MS);
      const lunges = go('lunges', 4 * LUNGE_MS);
      const saved = (...parts: Part[]) => short(sessions([stand, ...parts, rest], fps));
      expect(saved(squats)).toEqual(['squats 5']);
      expect(saved(stance(squats, 2.2))).toEqual(['squats 5']);
      expect(saved(lunges)).toEqual(['lunges 4']);
      expect(saved(lunges, stand, squats)).toEqual(['lunges 4', 'squats 5']);
      expect(saved(squats, stand, lunges)).toEqual(['squats 5', 'lunges 4']);
    }
  });
});

describe('smoothing', () => {
  it('forgets over time, not over pictures', () => {
    const after = (fps: number) => {
      const e = new TimedEma(0.5);
      e.next(0, 0);
      for (let k = 1; k <= fps / 10; k++) e.next(100, (k * 1000) / fps);
      return e.value!;
    };
    expect(after(30)).toBeCloseTo(after(10), 6);
    const e = new TimedEma(0.5);
    expect(e.value).toBeNull();
    expect(quantile([3, 1, 2], 0.5)).toBe(2);
  });
});
