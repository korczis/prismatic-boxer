import { describe, expect, it } from 'vitest';
import { ShadowboxAnalyzer } from '../../src/analysis/shadowbox';
import { Coach } from '../../src/analysis/coach';
import { pose, type Motion } from '../../src/demo/synth';
import { createTsKernel } from '../../src/kernel/index';
import { runLab, shake } from '../../src/landing/lab';
import {
  isPunch, kindOf, LENS_ROWS, lensScore, lensSum, noisy, sideOn, walk, type Noise, type Path,
} from '../../src/replay/lens';
import { LM, type PoseFrame } from '../../src/vision/types';

// The camera's whole path (#53): the model's poses, the One Euro filter, the analyser. The other
// recognition tests feed clean poses and cannot see what the filter costs.

const CLEAN: Noise = { cm: 0, lasts: 0 };
const score = (name: string, fps: number, noise: Noise, path: Path = 'app') => {
  const row = LENS_ROWS.find((r) => r.name === name)!;
  return lensSum(row.motions.map((m) => lensScore(row, m, fps, noisy(noise, 1), path)));
};
const recall = (...a: Parameters<typeof score>) => {
  const s = score(...a);
  return s.read / s.punches;
};

describe('punches through the camera path', () => {
  it('the filter alone hides punches thrown at the lens, the app reads them all', () => {
    for (const fps of [15, 30]) {
      expect(recall('facing the lens', fps, CLEAN, 'filtered')).toBeLessThanOrEqual(0.5);
      expect(recall('facing the lens', fps, CLEAN)).toBe(1);
    }
  });

  it.each(['orthodox', 'southpaw', 'body shots', 'combinations'])(
    '%s: every punch at 15 and 30 fps, and nearly every one with noise', (name) => {
      expect([15, 30].map((fps) => recall(name, fps, CLEAN))).toEqual([1, 1]);
      for (const lasts of [0, 150]) {
        expect(recall(name, 30, { cm: 1, lasts })).toBeGreaterThanOrEqual(0.9);
      }
    },
  );

  it('facing the lens, most punches survive a centimetre of noise at 30 fps', () => {
    for (const lasts of [0, 150]) {
      expect(recall('facing the lens', 30, { cm: 1, lasts })).toBeGreaterThanOrEqual(0.7);
    }
  });

  it('reads the same hand twice in a row: a jab into a hook, and two uppercuts', () => {
    expect(recall('same hand twice', 30, CLEAN)).toBe(1);
  });

  it.each(LENS_ROWS.map((r) => r.name))('%s: no punch that nobody threw', (name) => {
    for (const fps of [15, 30]) expect(score(name, fps, CLEAN).falsePunches).toBe(0);
  });

  it.each(['guard at rest', 'arm circles', 'squats', 'push-ups', 'walking', 'walking, side on',
    'jogging', 'jogging, side on'])('%s: none with a centimetre of noise either', (name) => {
    for (const lasts of [0, 150]) {
      expect(score(name, 30, { cm: 1, lasts }).falsePunches).toBe(0);
    }
  });

  it.each(LENS_ROWS)('$name: none with 4 cm of jitter at 15, 30 and 60 fps', (row) => {
    for (const fps of [15, 30, 60]) {
      const s = lensSum(row.motions.map((m) =>
        lensScore(row, m, fps, (f) => shake(f, f.t, 4), 'app')));
      expect(s.falsePunches).toBe(0);
    }
  });

  it('jitter alone throws nothing: jogging arms, and a fist coming home from a body shot', () => {
    const jog = LENS_ROWS.find((r) => r.name === 'jogging')!;
    for (const fps of [15, 30]) {
      expect(lensScore(jog, 'jog', fps, (f) => shake(f, f.t, 10), 'app').falsePunches).toBe(0);
    }
    const body = [1, 2, 3, 4, 5].flatMap((seed) => (['bodyShots', 'bodyStraights'] as const)
      .map((m) => lensScore({}, m, 30, noisy({ cm: 2, lasts: 0 }, seed), 'app')));
    expect(lensSum(body).falsePunches).toBe(0);
  });

  it('keeps the defence and the footwork on the filtered pose, which noise breaks less', () => {
    for (const name of ['slips, rolls, ducks', 'blocks', 'parries', 'footwork']) {
      const noise = { cm: 1, lasts: 0 };
      const app = score(name, 30, noise);
      expect(app.readMoves).toBe(score(name, 30, noise, 'filtered').readMoves);
      expect(app.readMoves / app.moves).toBeGreaterThanOrEqual(0.9);
    }
  });

  it('counts push-ups, squats and arm circles exactly as with the filter alone', () => {
    const count = (motion: Motion, raw: boolean) => {
      const coach = new Coach();
      const kernel = createTsKernel();
      const add = noisy({ cm: 1, lasts: 0 }, 1);
      for (let t = 0; t < 12000; t += 1000 / 30) {
        const seen = add(pose(motion, t, t)!);
        const calm = kernel.smooth(seen);
        coach.update(calm, t, raw ? seen : calm);
      }
      return [coach.exercise, ...(['pushups', 'squats', 'armCircles'] as const)
        .map((e) => coach.counts(e))];
    };
    for (const m of ['pushups', 'squats', 'circlesForward', 'circlesFlat'] as Motion[]) {
      expect(count(m, true)).toEqual(count(m, false));
    }
  });

  it('an uppercut counts with the other hand out of view, whatever that hand did before', () => {
    const a = new ShadowboxAnalyzer();
    const punches: string[] = [];
    for (let t = 0; t < 2200; t += 1000 / 30) {
      const f = structuredClone(pose('boxOrthodox', t, t)!);
      // The lead hand drops, rises, and is lost before the rear uppercut at 1700 ms.
      if (t > 800) f.world[LM.lWrist].y += t < 1000 ? 0.3 : 0;
      if (t > 1100) f.world[LM.lWrist].visibility = 0;
      for (const e of a.update(f)) if (e.type === 'punch' && e.hand === 'right') punches.push(e.kind);
    }
    expect(punches).toEqual(['straight', 'uppercut']);
  });
});

describe('the landing laboratory takes the same path', () => {
  it('recognises every punch of the demo at 30 fps', () => {
    const run = runLab({ motion: 'shadowbox', speed: 1, noise: 0 }, 12);
    const kinds = run.actions.filter((a) => a.exercise === 'shadowbox').length;
    const a = new ShadowboxAnalyzer();
    for (let t = 0; t <= 12000; t += 1000 / 30) a.update(pose('shadowbox', t, t));
    expect(kinds).toBeGreaterThan(0);
    expect(kinds).toBeLessThanOrEqual(a.snapshot().punches);
  });
});

describe('the measurement itself', () => {
  it('adds repeatable noise of the size asked for, lasting or drawn anew', () => {
    const f = pose('idle', 0, 0)!;
    const errors = (noise: Noise) => {
      const add = noisy(noise, 3);
      return Array.from({ length: 400 }, (_, i) =>
        add({ ...f, t: (i * 1000) / 30 }).world[LM.nose].x - f.world[LM.nose].x);
    };
    const sd = (xs: number[]) => Math.sqrt(xs.reduce((s, x) => s + x * x, 0) / xs.length);
    const steps = (xs: number[]) => sd(xs.slice(1).map((x, i) => x - xs[i]));
    const [white, lasting] = [errors({ cm: 2, lasts: 0 }), errors({ cm: 2, lasts: 150 })];
    expect(errors({ cm: 2, lasts: 0 })).toEqual(white);
    expect(sd(white)).toBeCloseTo(0.02, 2);
    expect(sd(lasting)).toBeCloseTo(0.02, 2);
    expect(steps(lasting)).toBeLessThan(steps(white) * 0.7);
    expect(errors(CLEAN).every((x) => x === 0)).toBe(true);
  });

  it('credits a punch only to the hand that threw it', () => {
    // Before #53, side on at 60 fps, the right fist coming home from the cross was read as a hook
    // just when the left lead hook was due: a false punch and a missed one, not a recognised one.
    const mirrored = lensScore({ view: (f) => pose('boxSouthpaw', f.t, f.t)! }, 'boxOrthodox', 30,
      (f) => f, 'app');
    expect([mirrored.read, mirrored.falsePunches]).toEqual([0, 16]);
  });

  it('knows the technique of every punch, and counts those read under their name', () => {
    expect((['jab', 'bodyCross', 'overhand', 'leadHook', 'rearUppercut', 'leadBodyHook',
      'rearBodyUppercut'] as const).map(kindOf)).toEqual(['straight', 'bodyStraight', 'overhand',
      'hook', 'uppercut', 'bodyHook', 'bodyUppercut']);
    for (const name of ['facing the lens', 'orthodox', 'southpaw', 'body shots', 'combinations']) {
      const s = score(name, 30, CLEAN);
      expect([name, s.named]).toEqual([name, s.punches]);
    }
    // Side on with the depth lost, punches are read and misnamed.
    const flat = score('side on, flat', 30, CLEAN);
    expect(flat.named).toBeLessThan(flat.read);
  });

  it('tells punches from other moves, and scores a wrong one as false', () => {
    expect((['jab', 'bodyCross', 'leadBodyHook', 'overhand', 'rearUppercut'] as const)
      .every(isPunch)).toBe(true);
    expect((['slip', 'parry', 'leadPivot', 'checkPivot', 'block'] as const).some(isPunch)).toBe(false);
    // Drills at another drill's moves: punches while the parries are due are nobody's.
    const boxing = (f: PoseFrame) => pose('boxOrthodox', f.t, f.t)!;
    const s = lensScore({ view: boxing }, 'parries', 30, (f) => f, 'app');
    expect([s.punches, s.read]).toEqual([0, 0]);
    expect(s.falsePunches).toBeGreaterThan(10);
    const still = lensScore({ rest: true }, 'parries', 30, (f) => shake(f, f.t, 0), 'app');
    expect(still.moves).toBe(0);
    const none = lensScore({ view: (f) => pose('parries', f.t, f.t)! }, 'idle', 30, (f) => f, 'app');
    expect(none.falseMoves).toBeGreaterThan(5);
  });

  it('walks with the arms against the legs, and turns the body side on', () => {
    const f = walk(275, false);
    expect(f.world[LM.lWrist].z).toBeLessThan(f.world[LM.rWrist].z);
    expect(f.world[LM.rKnee].y).toBeLessThan(f.world[LM.lKnee].y);
    const jog = walk(175, true);
    expect(jog.world[LM.lWrist].y).toBeLessThan(f.world[LM.lWrist].y);
    const g = sideOn(f, 0.5);
    expect(g.world[LM.lShoulder].x).toBe(f.world[LM.lShoulder].z);
    expect(g.world[LM.lShoulder].z).toBeCloseTo(-f.world[LM.lShoulder].x / 2, 9);
  });
});
