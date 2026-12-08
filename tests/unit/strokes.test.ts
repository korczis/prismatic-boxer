import { describe, expect, it } from 'vitest';
import { PUNCH_BIAS, PUNCH_ERROR } from '../../src/biomech/metrics';
import { createTsKernel } from '../../src/kernel';
import { at, GRAVITY, OUT, peakOfMean, S, sampledShare } from '../../src/kernel/biomech';
import type { PoseFrame } from '../../src/vision/types';
import { cleanFrame, normal, shaken } from './kernel-helpers';
import { boxerAt, SHAPES, truth, type Shape, type Stroke } from './strokes';

// Movements whose speed, work and energy are known, through the camera's filter and the kernel,
// at several frame rates and with the frames falling anywhere in the movement. Each case was a
// wrong number once.

const PHASES = 12;
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

interface Play {
  fps?: number;
  phase?: number;
  ms?: number;
  noise?: number;
  seed?: number;
  edit?: (f: PoseFrame, i: number) => void;
}

/** Films `pose` and returns every output of the kernel. */
function film(pose: (t: number) => PoseFrame, o: Play = {}): Float32Array[] {
  const { fps = 30, phase = 0, ms = 2000, noise = 0, seed = 1, edit } = o;
  const k = createTsKernel();
  const rand = normal(seed);
  const outs: Float32Array[] = [];
  for (let i = 0; (i * 1000) / fps < ms; i++) {
    const f = pose((i * 1000) / fps + (phase * 1000) / fps);
    edit?.(f, i);
    outs.push(k.biomech.step(k.smooth(shaken(f, noise, rand))).slice());
  }
  return outs;
}
const last = (outs: Float32Array[], s: number) => outs[outs.length - 1][at(s)];

describe('punches of a known speed', () => {
  const stroke = (shape: Shape, out: number): Stroke => ({ t: 1000, out, back: out, shape });

  it.each([25, 30, 60])('are counted, with the stated error, at %i fps', (fps) => {
    const err = { speed: [] as number[], force: [] as number[] };
    for (const shape of Object.keys(SHAPES) as Shape[]) {
      const means: number[][] = [];
      for (const out of [240, 150, 100]) {
        const s = stroke(shape, out);
        const real = truth(s);
        const got: number[][] = [];
        for (let p = 0; p < PHASES; p++) {
          const outs = film((t) => boxerAt([s], t), { fps, phase: p / PHASES, noise: 0.005,
            seed: p + 1 });
          expect(last(outs, S.PUNCH_COUNT_L), `${shape} ${out} ms, phase ${p}`).toBe(1);
          got.push([S.PUNCH_SPEED_L, S.PUNCH_FORCE_L, S.PUNCH_ENERGY_L].map((x) => last(outs, x)));
        }
        err.speed.push(...got.map((g) => 100 * (g[0] / real.speed - 1)));
        err.force.push(...got.map((g) => 100 * (g[1] / real.force - 1)));
        means.push([0, 1, 2].map((i) => mean(got.map((g) => g[i]))));
      }
      // A faster punch reads faster, stronger and with more energy.
      for (const i of [0, 1, 2]) {
        expect(means[1][i], shape).toBeGreaterThan(means[0][i]);
        expect(means[2][i], shape).toBeGreaterThan(means[1][i]);
      }
    }
    const range = (xs: number[]) => `${Math.min(...xs).toFixed(0)} to ${Math.max(...xs).toFixed(0)} (mean ${mean(xs).toFixed(0)})`;
    console.info(`${fps} fps: speed ${range(err.speed)} %, force ${range(err.force)} %`);
    expect(Math.min(...err.speed)).toBeGreaterThan(-PUNCH_ERROR.speedLow);
    expect(Math.max(...err.speed)).toBeLessThan(PUNCH_ERROR.speedHigh);
    expect(Math.min(...err.force)).toBeGreaterThan(-PUNCH_ERROR.forceLow);
    expect(Math.max(...err.force)).toBeLessThan(PUNCH_ERROR.forceHigh);
    // Many punches average out where the frames fell: their mean is near the truth.
    expect(Math.abs(mean(err.speed))).toBeLessThan(PUNCH_BIAS.speed);
    expect(Math.abs(mean(err.force))).toBeLessThan(PUNCH_BIAS.force);
  });

  it('are corrected for the peak a frame averages away, and only as much as it can', () => {
    // a frame as long as the stroke would see a fifth of its peak; the correction stops at
    // SAMPLING_MAX of the stroke, so a stroke that seems to last one frame is not blown up
    expect(sampledShare(0.01, 0.01)).toBeCloseTo(1, 2);
    expect(sampledShare(0.4, 0.4)).toBeLessThan(sampledShare(0.4, 0.2));
    expect(peakOfMean(0, 0.033, 0.033, 0.4)).toBe(1);
    expect(peakOfMean(3, 0.033, 0.033, 0)).toBe(1);
    expect(peakOfMean(3, 0, 0.033, 0.4)).toBe(1);
    expect(peakOfMean(3, 0.033, 0, 0.4)).toBe(1);
    // 3 m/s over 41 cm lasts about 260 ms: a 33 ms frame loses little; 7 m/s over 41 cm, more
    const slow = peakOfMean(3, 0.033, 0.033, 0.41);
    const fast = peakOfMean(7, 0.033, 0.033, 0.41);
    expect(slow).toBeGreaterThan(1);
    expect(slow).toBeLessThan(1.05);
    expect(fast).toBeGreaterThan(slow);
    expect(peakOfMean(50, 0.04, 0.04, 0.41)).toBeCloseTo(1 / sampledShare(0.4, 0.4), 6);
    // two overlapping spans a frame apart lose less than one span per frame
    expect(peakOfMean(7, 0.033, 0.0167, 0.41)).toBeLessThan(fast);
  });

  it.each([
    [160, 110, 450], [220, 130, 450], [110, 90, 330],
  ])('are two when a hand out in %i ms and back in %i ms goes again after %i ms', (out, back, gap) => {
    for (const fps of [25, 30, 60]) {
      for (let p = 0; p < PHASES; p++) {
        const two = [1000, 1000 + gap].map((t): Stroke => ({ t, out, back, shape: 'late' }));
        const outs = film((t) => boxerAt(two, t), { fps, phase: p / PHASES });
        expect(last(outs, S.PUNCH_COUNT_L), `${fps} fps, phase ${p}`).toBe(2);
      }
    }
  });

  it('are one when the hand goes out again before it rested', () => {
    const two = [1000, 1230].map((t): Stroke => ({ t, out: 110, back: 90, shape: 'sine' }));
    expect(last(film((t) => boxerAt(two, t), { fps: 60 }), S.PUNCH_COUNT_L)).toBe(1);
  });

  it('are dropped when the hand disappears on the way', () => {
    const s = stroke('sine', 150);
    const outs = film((t) => boxerAt([s], t), {
      edit: (f, i) => {
        if (i >= 33) f.world[15].visibility = 0.1;
      },
    });
    expect(outs[32][at(S.WRIST_SPEED_L)]).toBeGreaterThan(2.5);
    expect(last(outs, S.PUNCH_COUNT_L)).toBe(0);
    expect(last(outs, S.WRIST_SPEED_L)).toBe(0);
  });
});

describe('the kinetic chain', () => {
  /** Turns the shoulders 20 degrees in 200 ms, fastest at `peak`; the arms ride along. */
  const turning = (strokes: Stroke[], peak: number) => (t: number) => {
    const f = boxerAt(strokes, t);
    const p = Math.min(1, Math.max(0, (t - peak + 100) / 200));
    const a = 0.35 * p * p * p * (10 - 15 * p + 6 * p * p);
    for (const [k, x] of [[11, 0.18], [12, -0.18]]) {
      const [dx, dz] = [x * Math.cos(a) - x, x * Math.sin(a)];
      for (const j of [k, k + 2, k + 4]) {
        f.world[j].x += dx;
        f.world[j].z += dz;
      }
    }
    return f;
  };

  it('times the shoulders against this punch, not the return of the one before', () => {
    const before: Stroke = { t: 1000, out: 200, back: 130, shape: 'smooth' };
    const punch: Stroke = { t: 1450, out: 200, back: 400, shape: 'smooth' };
    for (const strokes of [[punch], [before, punch]]) {
      const leads: number[] = [];
      for (let p = 0; p < PHASES; p++) {
        const outs = film(turning(strokes, 1550 - 60), { phase: p / PHASES });
        expect(last(outs, S.CHAIN_SHOULDER_OK)).toBe(1);
        expect(last(outs, S.CHAIN_HIP_OK)).toBe(0);
        leads.push(last(outs, S.CHAIN_SHOULDER_MS));
      }
      expect(Math.min(...leads)).toBeGreaterThan(60 - 70);
      expect(Math.max(...leads)).toBeLessThan(60 + 70);
      expect(Math.abs(mean(leads) - 60)).toBeLessThan(25);
    }
  });
});

describe('what the camera only guesses', () => {
  it('sets no record: a hidden wrist that leaps a metre for one frame', () => {
    const outs = film(cleanFrame, {
      edit: (f, i) => {
        if (i !== 10) return;
        f.world[15].visibility = 0.1;
        f.world[15].x += 1;
      },
    });
    // The filter before the kernel drags the wrist home for a few frames: a rest of it stays.
    expect(last(outs, S.SESSION_PEAK_L)).toBeLessThan(2);
    expect(last(outs, S.PUNCH_COUNT_L)).toBe(0);
    expect(last(outs, S.JUMPS)).toBe(0);
    expect(last(outs, S.KE_TOTAL)).toBeLessThan(0.01);
  });

  it('burns nothing: hidden legs that flip between sitting and standing', () => {
    const outs = film(cleanFrame, {
      ms: 60_000,
      edit: (f, i) => {
        for (const k of [25, 26, 27, 28]) {
          f.world[k].visibility = 0.1;
          if (Math.floor(i / 15) % 2) f.world[k].z -= 0.4;
        }
      },
    });
    expect(last(outs, S.MET)).toBeCloseTo(1, 6);
    expect(last(outs, S.KCAL)).toBeCloseTo((75 * 1.163 * 60) / 4184, 1);
    expect(last(outs, S.FEET_SEEN)).toBe(0);
  });

  it('turns nothing: hips hidden while the shoulders turn', () => {
    const outs = film((t) => {
      const f = cleanFrame(t);
      const a = (Math.min(40, t / 40) * Math.PI) / 180;
      for (const [k, x] of [[11, 0.18], [12, -0.18]]) {
        Object.assign(f.world[k], { x: x * Math.cos(a), z: x * Math.sin(a) });
      }
      if (t > 300 && t < 1800) f.world[23].visibility = 0.2;
      return f;
    }, { ms: 2200 });
    const rates = outs.slice(10).map((o) => Math.abs(o[at(S.TRUNK_ROTATION_VEL)]));
    expect(Math.max(...rates)).toBeLessThan(40);
    expect(Math.abs(last(outs, S.TRUNK_ROTATION))).toBeGreaterThan(38);
  });

  it('keeps no range for an angle it never saw', () => {
    const outs = film(cleanFrame, {
      edit: (f, i) => {
        f.world[27].visibility = 0.1;
        f.world[27].x += i / 50;
      },
    });
    const knee = outs[outs.length - 1];
    expect(knee[OUT.ROM_MAX + 6] - knee[OUT.ROM_MIN + 6]).toBe(0);
    expect(knee[OUT.OMEGA + 6]).toBe(0);
  });

  it('forgets how hard it was after ten minutes away', () => {
    const k = createTsKernel().biomech;
    for (let i = 0; i < 90; i++) {
      const f = cleanFrame(i * 33);
      f.world[15].z = -0.2 * Math.sin(i * 0.6);
      k.step(f);
    }
    expect(k.out[at(S.MET)]).toBeGreaterThan(1.1);
    expect(k.step(cleanFrame(603_000))[at(S.MET)]).toBeCloseTo(1, 6);
  });
});

describe('sway', () => {
  /** A rigid body leaning about its ankles, `amp` metres at the hips, seen from the hips. */
  const leaning = (amp: number) => (t: number) => {
    const f = cleanFrame(t);
    const a = Math.asin(amp / 0.88) * Math.sin((2 * Math.PI * t) / 2000);
    for (const l of f.world) {
      const [x, y] = [l.x, l.y];
      l.x = x * Math.cos(a) - y * Math.sin(a);
      l.y = x * Math.sin(a) + y * Math.cos(a);
    }
    return f;
  };

  it('is the lean of the body over its feet', () => {
    expect(last(film(leaning(0.05), { ms: 20_000 }), S.SWAY)).toBeCloseTo(0.05 / Math.SQRT2, 2);
    expect(last(film(leaning(0), { ms: 20_000, noise: 0.005 }), S.SWAY)).toBeLessThan(0.005);
  });
});

describe('push-ups of a known work', () => {
  /** The whole body rises `h` metres over fixed hands. */
  const plank = (h: number) => (t: number): PoseFrame => {
    const f = cleanFrame(t);
    for (let k = 0; k < 33; k++) Object.assign(f.world[k], { x: k * 0.03, y: 0, z: 0 });
    for (const k of [27, 28]) f.world[k].x = 1.3;
    for (const k of [15, 16]) f.world[k].y = 0.3 + h;
    return f;
  };
  const ease = (p: number) => {
    const q = Math.min(1, Math.max(0, p));
    return q * q * (3 - 2 * q);
  };
  /** Down in 1 s from 500 ms on, `hold` ms at the bottom, up as `rise` says, then down again. */
  const rep = (hold: number, up: number, rise: (p: number) => number) => (t: number) => {
    const u = t - 500;
    const top = 1000 + hold + up;
    const h = u < 1000 ? 1 - ease(u / 1000)
      : u < top ? rise((u - 1000 - hold) / up) : 1 - ease((u - top - 300) / 1000);
    return plank(0.25 * h)(t);
  };
  const run = (hold: number, up: number, rise: (p: number) => number, noise = 0, seed = 1) =>
    film(rep(hold, up, rise), { ms: 500 + 1000 + hold + up + 900, noise, seed });

  it('count a sticking point as part of the rise', () => {
    const full = last(run(0, 1500, ease), S.REP_WORK);
    const stuck = (p: number) => 0.5 * ease(p / 0.4) + 0.5 * ease((p - 0.6) / 0.4);
    const outs = run(0, 2000, stuck);
    expect(last(outs, S.REP_COUNT)).toBe(1);
    expect(last(outs, S.REP_WORK) / full).toBeCloseTo(1, 1);
    // All but the hands rises: at most m g h, at least without the arms' share.
    expect(full).toBeLessThan(75 * GRAVITY * 0.25);
    expect(full).toBeGreaterThan(75 * GRAVITY * 0.25 * 0.9);
  });

  it('leave a pause at the bottom out of the power', () => {
    const power = last(run(0, 1500, ease), S.REP_POWER);
    const paused = Array.from({ length: PHASES }, (_, i) =>
      last(run(1500, 1500, ease, 0.005, i + 1), S.REP_POWER));
    expect(mean(paused) / power).toBeGreaterThan(0.8);
    expect(mean(paused) / power).toBeLessThan(1.2);
  });

  it('close a rep whose plank ends at the top', () => {
    const outs = film(rep(0, 1000, ease), { ms: 2700, edit: (f) => {
      // The feet leave the floor's line; hidden, so that it is no tracking jump.
      if (f.t >= 2560) for (const k of [27, 28]) Object.assign(f.world[k], { y: 2, visibility: 0.1 });
    } });
    expect(outs[75][at(S.REP_COUNT)]).toBe(0);
    expect(last(outs, S.PLANK)).toBe(0);
    expect(last(outs, S.REP_COUNT)).toBe(1);
    expect(last(outs, S.REP_WORK)).toBeGreaterThan(150);
  });
});
