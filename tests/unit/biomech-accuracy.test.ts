import { describe, expect, it } from 'vitest';
import { METRICS, NOT_SHOWN } from '../../src/biomech/metrics';
import { createTsKernel } from '../../src/kernel';
import { at, GRAVITY, OUT, peak3, S } from '../../src/kernel/biomech';
import type { Landmark } from '../../src/vision/types';

// How far the numbers are from the truth, on synthetic motion whose truth is known, at 30 fps
// and through the same One Euro filter as the camera. The same cases run in biomech.rs.

const DT = 1000 / 30;
const PHASES = Array.from({ length: 20 }, (_, i) => (i * DT) / 20);
const STROKE = 0.445;
/** Forearm and hand of a 75 kg body, kg. */
const ARM = 1.6725;

/** A smooth (minimum-jerk) stroke, and one that brakes only over its last 30 %. */
const smooth = (u: number) => {
  const p = Math.min(1, Math.max(0, u));
  return p * p * p * (10 - 15 * p + 6 * p * p);
};
const late = (u: number) => {
  const p = Math.min(1, Math.max(0, u));
  return p < 0.7 ? (p * p) / 0.7 : 1 - (1 - p) ** 2 / 0.3;
};

function standing(): Landmark[] {
  const w = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0, visibility: 0.95 }));
  const put = (k: number, x: number, y: number, z = 0) => Object.assign(w[k], { x, y, z });
  put(0, 0, -0.72, -0.08);
  for (const [i, s] of [[0, 1], [1, -1]]) {
    put(11 + i, s * 0.18, -0.5);
    put(13 + i, s * 0.2, -0.22);
    put(15 + i, s * 0.2, 0.05);
    put(23 + i, s * 0.1, 0);
    put(25 + i, s * 0.1, 0.45);
    put(27 + i, s * 0.1, 0.88);
  }
  return w;
}

/** Both fists at the chin, the left one `d` metres straight in front of its shoulder. */
function boxer(d: number): Landmark[] {
  const w = standing();
  [d, 0.1].forEach((reach, i) => {
    const s = w[11 + i];
    const a = (0.28 ** 2 - 0.27 ** 2 + reach * reach) / (2 * reach);
    const h = Math.sqrt(Math.max(0, 0.28 ** 2 - a * a));
    Object.assign(w[13 + i], { x: s.x, y: s.y + h, z: -a });
    Object.assign(w[15 + i], { x: s.x, y: s.y, z: -reach });
  });
  return w;
}

/** Plays a motion through the filter and the biomechanics; `each` sees every output. */
function play(
  at0: number, ms: number, pose: (t: number) => Landmark[],
  opts: { each?: (o: Float32Array, t: number) => void; kernel?: ReturnType<typeof createTsKernel>;
  } = {},
) {
  const k = opts.kernel ?? createTsKernel();
  let o = k.biomech.out;
  for (let t = at0; t < at0 + ms; t += DT) {
    const world = pose(t);
    o = k.biomech.step(k.smooth({ t, world, image: world }));
    opts.each?.(o, t);
  }
  return Float32Array.from(o);
}

/** Straights of `out` ms and `back` ms, starting at each of `starts`. */
const straights = (starts: number[], out: number, back: number, shape = smooth) => (t: number) => {
  let d = 0.1;
  for (const s of starts) {
    const u = t - s;
    if (u >= 0) d = 0.1 + STROKE * (u < out ? shape(u / out) : 1 - shape((u - out) / back));
  }
  return boxer(d);
};
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const read = (o: Float32Array, s: number) => o[at(s)];

describe('punches, against strokes of known speed', () => {
  const throwAll = (ms: number, shape = smooth) => PHASES.map((p) =>
    play(p, 1500, straights([600], ms, ms, shape)));

  it('reads speed and force that rise with the punch', () => {
    let before = 0;
    for (const ms of [250, 160, 110, 90]) {
      const outs = throwAll(ms);
      const v = (1.875 * STROKE * 1000) / ms;
      const f = (ARM * 5.7735 * STROKE * 1e6) / ms ** 2;
      const speeds = outs.map((o) => read(o, S.PUNCH_SPEED_L));
      const forces = outs.map((o) => read(o, S.PUNCH_FORCE_L));
      expect(outs.map((o) => read(o, S.PUNCH_COUNT_L)), `${ms} ms`).toEqual(PHASES.map(() => 1));
      expect(Math.abs(mean(speeds) / v - 1), `${ms} ms speed`).toBeLessThan(0.16);
      expect(Math.min(...speeds) / v, `${ms} ms worst phase`).toBeGreaterThan(0.74);
      expect(Math.max(...speeds) / v, `${ms} ms worst phase`).toBeLessThan(1.08);
      expect(Math.abs(mean(forces) / f - 1), `${ms} ms force`).toBeLessThan(0.22);
      expect(mean(forces), `${ms} ms force rises`).toBeGreaterThan(before * 1.2);
      before = mean(forces);
    }
  });

  it('stays in order, and within the documented error, for a punch that brakes late', () => {
    let before = 0;
    for (const ms of [250, 160, 110, 90]) {
      const outs = throwAll(ms, late);
      const v = (2 * STROKE * 1000) / ms;
      const f = (ARM * (2 / 0.3) * STROKE * 1e6) / ms ** 2;
      for (const o of outs) {
        expect(read(o, S.PUNCH_SPEED_L) / v).toBeGreaterThan(0.66);
        expect(read(o, S.PUNCH_FORCE_L) / f).toBeGreaterThan(0.35);
        expect(read(o, S.PUNCH_FORCE_L) / f).toBeLessThan(1.1);
      }
      expect(mean(outs.map((o) => read(o, S.PUNCH_FORCE_L)))).toBeGreaterThan(before * 1.2);
      before = mean(outs.map((o) => read(o, S.PUNCH_FORCE_L)));
    }
  });

  it('counts both punches of a double jab in every frame phase', () => {
    const counts = PHASES.map((p) =>
      read(play(p, 2000, straights([600, 1050], 160, 110)), S.PUNCH_COUNT_L));
    expect(counts).toEqual(PHASES.map(() => 2));
  });

  it('gives the forearm its own speed in the punch energy', () => {
    const o = play(0, 1500, straights([600], 160, 160));
    // The truth from the arm itself, at the moment the wrist is fastest.
    const move = (j: number) => {
      const [a, b] = [79, 81].map((t) => boxer(0.1 + STROKE * smooth(t / 160))[j]);
      return [(b.y - a.y) / 0.002, (b.z - a.z) / 0.002];
    };
    const [e, w] = [move(13), move(15)];
    const c = Math.hypot(...e.map((x, i) => x + (w[i] - x) * 0.4574));
    const truth = 0.5 * 75 * (0.0061 * Math.hypot(...w) ** 2 + 0.0162 * c * c);
    expect(Math.abs(read(o, S.PUNCH_ENERGY_L) / truth - 1)).toBeLessThan(0.2);
    expect(read(o, S.PUNCH_ENERGY_L)).toBeLessThan(0.5 * ARM * read(o, S.PUNCH_SPEED_L) ** 2);
  });

  it('keeps arm circles before boxing out of the set\'s cadence and fatigue', () => {
    const k = createTsKernel();
    k.biomech.setBoxing(false);
    const warm = play(0, 3000, straights([300, 900, 1500, 2100], 110, 110), { kernel: k });
    expect(read(warm, S.PUNCH_COUNT_L)).toBe(0);
    k.biomech.setBoxing(true);
    const starts = [3500, 4500, 5500, 6500];
    const o = play(3000, 4200, straights(starts, 200, 200), { kernel: k });
    expect(read(o, S.PUNCH_COUNT_L)).toBe(4);
    expect(read(o, S.PUNCH_CADENCE)).toBeCloseTo(60, -1);
    expect(Math.abs(read(o, S.PUNCH_FATIGUE))).toBeLessThan(5);
    // Stopping and starting again begins a new set.
    k.biomech.setBoxing(false);
    k.biomech.setBoxing(true);
    expect(read(play(7200, 100, () => boxer(0.1), { kernel: k }), S.PUNCH_CADENCE)).toBe(0);
  });

  it('finds the peak between three frame speeds without inventing one', () => {
    expect(peak3(1, 1, 1)).toBe(1);
    expect(peak3(0, 12, 0)).toBe(13);
    expect(peak3(12, 12, 0)).toBeLessThan(12 * 1.2);
  });
});

describe('what the camera does not see', () => {
  it('hidden legs burn no calories: a still person at a desk rests at 1 MET', () => {
    const o = play(0, 60_000, (t) => {
      const w = standing();
      for (const k of [25, 26, 27, 28]) {
        w[k].visibility = 0.1;
        if (Math.floor(t / 1000) % 2) {
          w[k].y -= k < 27 ? 0.35 : 0.5;
          w[k].z -= k < 27 ? 0.35 : 0.2;
        }
      }
      return w;
    });
    expect(read(o, S.MET)).toBeCloseTo(1, 3);
    expect(read(o, S.KCAL)).toBeCloseTo(1.25, 1);
    expect(read(o, S.PLANK)).toBe(0);
  });

  it('one bad frame of a hidden wrist is no record, no asymmetry and no range of motion', () => {
    const o = play(0, 1000, (t) => {
      const w = standing();
      if (Math.abs(t - 10 * DT) < 1) Object.assign(w[15], { x: w[15].x + 1, visibility: 0.1 });
      return w;
    });
    expect(read(o, S.SESSION_PEAK_L)).toBeLessThan(0.05);
    expect(read(o, S.PEAK_SPEED_L)).toBeLessThan(0.05);
    expect(read(o, S.SYM_SPEED)).toBe(0);
    expect(o[OUT.ROM_MAX] - o[OUT.ROM_MIN]).toBeLessThan(0.1);
  });

  it('a wrist that disappears mid-punch is not counted', () => {
    const o = play(0, 1500, (t) => {
      const w = straights([600], 250, 250)(t);
      if (t > 720) w[15].visibility = 0.2;
      return w;
    });
    expect(read(o, S.PUNCH_COUNT_L)).toBe(0);
  });

  it('a trunk turned while the hips were hidden has no rate when they return', () => {
    const rates: number[] = [];
    play(0, 3500, (t) => {
      const w = standing();
      const a = (Math.min(1, Math.max(0, (t - 500) / 1500)) * 40 * Math.PI) / 180;
      for (const [k, s] of [[11, 0.18], [12, -0.18]]) {
        Object.assign(w[k], { x: s * Math.cos(a), z: s * Math.sin(a) });
      }
      if (t >= 500 && t < 2500) w[23].visibility = w[24].visibility = 0.2;
      return w;
    }, { each: (o) => rates.push(Math.abs(read(o, S.TRUNK_ROTATION_VEL))) });
    expect(Math.max(...rates)).toBeLessThan(5);
  });

  it('a ten-minute gap forgets the effort, and a clock set back starts again', () => {
    const k = createTsKernel().biomech;
    const step = (t: number, z = 0) => {
      const w = standing();
      w[15].z = w[16].z = z;
      return k.step({ t, world: w, image: w });
    };
    for (let i = 0; i < 300; i++) step(i * DT, -0.3 * Math.sin(i / 2));
    expect(read(k.out, S.MET)).toBeGreaterThan(1.5);
    expect(read(step(610_000), S.MET)).toBeCloseTo(1, 6);
    const steps = read(k.out, S.STEPS);
    step(0);
    step(Number.NaN);
    step(DT, 0.05);
    expect(read(k.out, S.STEPS)).toBe(steps + 1);
    expect(read(k.out, S.WRIST_SPEED_L)).toBeCloseTo(1.5, 3);
  });

  it('lists what 30 fps and hip-centred landmarks cannot give, and shows none of it', () => {
    expect(NOT_SHOWN.length).toBeGreaterThanOrEqual(4);
    expect(METRICS.filter((m) => /chain|sway|jerk|instant/i.test(`${m.id} ${m.name}`))).toEqual([]);
  });
});

describe('push-ups, against a body of known rise', () => {
  /** A straight body pivoting at the ankles, the shoulders `h` metres above the floor. */
  function plank(h: number): Landmark[] {
    const w = standing();
    const th = Math.asin(h / 1.4);
    const put = (k: number, along: number, z: number) =>
      Object.assign(w[k], { x: along * Math.cos(th), y: -along * Math.sin(th), z });
    put(0, 1.62, 0);
    for (const [i, s] of [[0, -1], [1, 1]]) {
      put(11 + i, 1.4, s * 0.18);
      put(23 + i, 0.88, s * 0.1);
      put(25 + i, 0.43, s * 0.1);
      put(27 + i, 0, s * 0.1);
      const { x, y, z } = w[11 + i];
      const d = h - 0.03;
      const a = (0.28 ** 2 - 0.27 ** 2 + d * d) / (2 * d);
      Object.assign(w[13 + i], { x: x - Math.sqrt(Math.max(0, 0.28 ** 2 - a * a)), y: y + a, z });
      Object.assign(w[15 + i], { x, y: y + d, z });
    }
    const hip = { x: (w[23].x + w[24].x) / 2, y: (w[23].y + w[24].y) / 2 };
    return w.map((l) => ({ ...l, x: l.x - hip.x, y: l.y - hip.y }));
  }
  const rise = (() => {
    const h = [0.57, 0.22].map((s) => read(play(0, 30, () => plank(s)), S.COM_HEIGHT));
    return h[0] - h[1];
  })();
  /** Reps of a second down, `hold` at the bottom and `up` ms up, with half a second at the top. */
  const reps = (up: number, hold: number, pause: boolean) => {
    const cycle = 1500 + hold + up;
    const work: number[] = [];
    const power: number[] = [];
    let n = 0;
    play(0, cycle * 4 + 400, (t) => {
      const q = (t % cycle) - 500;
      let z = 1;
      if (q >= 0) z = 1 - smooth(q / 1000);
      const p = (q - 1000 - hold) / up;
      if (p > 0) {
        z = !pause ? smooth(p)
          : p < 0.4 ? 0.5 * smooth(p / 0.4) : 0.5 + 0.5 * smooth((p - 0.6) / 0.4);
      }
      return plank(0.22 + 0.35 * z);
    }, {
      each: (o) => {
        if (read(o, S.REP_COUNT) > n) {
          work.push(read(o, S.REP_WORK));
          power.push(read(o, S.REP_POWER));
        }
        n = read(o, S.REP_COUNT);
      },
    });
    return { n, work, power };
  };

  it.each([[800, 0, false], [1500, 0, false], [1500, 1500, false], [2000, 0, true]])(
    'a rise of %i ms after %i ms at the bottom (paused half-way: %s) has its whole work',
    (up, hold, pause) => {
      const r = reps(up, hold, pause);
      const truth = 75 * GRAVITY * rise;
      expect(truth).toBeCloseTo(166.5, -1);
      expect(r.n).toBe(4);
      for (const w of r.work) expect(Math.abs(w / truth - 1)).toBeLessThan(0.04);
      // Power over the part of the rise that can be timed: 1 cm off the bottom to 2 cm below the
      // top, by the body's own path (the centre of mass rises in step with the shoulders here).
      const z = (p: number) => (!pause ? smooth(p)
        : p < 0.4 ? 0.5 * smooth(p / 0.4) : 0.5 + 0.5 * smooth((p - 0.6) / 0.4));
      const when = (part: number) => {
        let p = 0;
        while (z(p) < part) p += 0.001;
        return (p * up) / 1000;
      };
      const path = when(1 - 0.02 / rise) - when(0.01 / rise);
      const watts = (75 * GRAVITY * (rise - 0.03)) / path;
      for (const p of r.power) expect(Math.abs(p / watts - 1)).toBeLessThan(0.1);
    },
  );
});
