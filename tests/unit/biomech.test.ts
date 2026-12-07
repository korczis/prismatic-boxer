import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEMO, programmeAt, PROGRAMMES, programmeLength } from '../../src/demo/synth';
import { ANGLES } from '../../src/kernel';
import * as B from '../../src/kernel/biomech';
import {
  ANGLE_ROWS, at, BODY_JOINTS, Cadence, createTsBiomech, OUT, OUT_LEN, S, SEGMENTS, symmetry,
  Trend, wrap180,
} from '../../src/kernel/biomech';
import type { PoseFrame } from '../../src/vision/types';
import { jitter } from './kernel-helpers';

const RUST = readFileSync('crates/kernel/src/biomech.rs', 'utf8');

/** Every `pub const NAME: type = value;` of the Rust module whose value is a number. */
function rustConsts(): Map<string, number> {
  const m = new Map<string, number>();
  for (const [, name, value] of RUST.matchAll(/^pub const ([A-Z_]+): (?:f64|usize) = ([\d.]+);/gm)) {
    m.set(name, Number(value));
  }
  return m;
}

/** Runs a programme through the TS biomechanics at `fps`, returning every output. */
function run(programme = DEMO, fps = 30, noisy = true) {
  const b = createTsBiomech();
  const outs: Float32Array[] = [];
  for (let t = 0; t < programmeLength(programme); t += 1000 / fps) {
    const f = programmeAt(programme, t);
    if (!f) continue;
    outs.push(b.step(noisy ? jitter(f, t) : f).slice());
  }
  return { b, outs, last: outs[outs.length - 1] };
}

describe('biomechanics (mirrors the Rust module)', () => {
  it('has the Rust constants, layout and scalar slots', () => {
    const rust = rustConsts();
    const ts = B as unknown as Record<string, unknown>;
    let checked = 0;
    for (const [name, value] of rust) {
      if (name.startsWith('OUT_') && name !== 'OUT_LEN') {
        expect(OUT[name.slice(4) as keyof typeof OUT], name).toBe(value);
      } else if (name.startsWith('S_')) {
        expect(S[name.slice(2) as keyof typeof S], name).toBe(value);
      } else if (name === 'ANGLES') {
        expect(B.ANGLE_COUNT).toBe(value);
      } else if (name === 'SEGMENTS') {
        expect(SEGMENTS.length).toBe(value);
      } else {
        expect(ts[name], name).toBe(value);
      }
      checked++;
    }
    expect(checked).toBe(rust.size);
    expect(Object.keys(S)).toHaveLength(rust.size - [...rust.keys()]
      .filter((k) => !k.startsWith('S_')).length);
    expect(OUT_LEN).toBe(OUT.SCALARS + B.SCALARS);
  });

  it('has de Leva\'s table, the body joints and the angle rows of the Rust kernel', () => {
    const rows = [...RUST.matchAll(
      /\((\d+), (\d+), (\d+), (\d+), ([\d.]+), ([\d.]+)\), +\/\/ segment (\w+)/g,
    )].map((m) => ({
      name: m[7], from: [+m[1], +m[2]], to: [+m[3], +m[4]], massPct: +m[5], comPct: +m[6],
    }));
    expect(rows).toEqual(SEGMENTS.map(({ name, from, to, massPct, comPct }) =>
      ({ name, from: [...from], to: [...to], massPct, comPct })));
    expect(SEGMENTS.reduce((s, x) => s + x.massPct, 0)).toBeCloseTo(100, 9);
    const joints = /BODY_JOINTS: \[usize; \d+\] = \[([^\]]+)\]/.exec(RUST)![1].split(',')
      .map((x) => Number(x.trim()));
    expect(joints).toEqual([...BODY_JOINTS]);
    expect(ANGLE_ROWS.map((r) => [...r])).toEqual(ANGLES.map(([, a, b, c]) => [a, b, c]));
    // The world half of the kernel's input plus the visibilities fit its 256 channels.
    expect(99 + B.BIO_INPUTS).toBeLessThanOrEqual(256);
  });
});

describe('biomechanics (TypeScript reference)', () => {
  it('reads a still body as still, with a centre of mass near the hips', () => {
    const b = createTsBiomech();
    const f = programmeAt(DEMO, 0)!;
    let out = b.out;
    for (let i = 0; i < 30; i++) out = b.step({ ...f, t: i * 33 });
    expect(b.kind).toBe('ts');
    expect(Math.abs(out[at(S.COM_Y)])).toBeLessThan(0.2);
    expect(out[at(S.MASS)]).toBe(75);
    expect(out[at(S.PLANK)]).toBe(0);
    expect(out[at(S.STEPS)]).toBe(29);
    expect(out[at(S.MET)]).toBeCloseTo(1, 6);
    expect(out[at(S.VIS_MEAN)]).toBeGreaterThan(0.9);
  });

  it('counts the demo athlete\'s punches with speed, force, reach and a chain', () => {
    const { last } = run(PROGRAMMES.shadowbox);
    const punches = last[at(S.PUNCH_COUNT_L)] + last[at(S.PUNCH_COUNT_L + 1)];
    // Six combinations of four punches in 20 s; a hook or uppercut can read as one more.
    expect(punches).toBeGreaterThanOrEqual(20);
    expect(punches).toBeLessThanOrEqual(32);
    const v = last[at(S.PUNCH_SPEED_L)];
    expect(v).toBeGreaterThan(2);
    expect(v).toBeLessThan(12);
    expect(last[at(S.PUNCH_FORCE_L)]).toBeGreaterThan(0);
    expect(last[at(S.PUNCH_ENERGY_L)]).toBeGreaterThan(0);
    expect(last[at(S.PUNCH_REACH_L)]).toBeGreaterThan(0.5);
    expect(last[at(S.RETRACT_MS_L)]).toBeGreaterThan(0);
    expect(last[at(S.PUNCH_CADENCE)]).toBeGreaterThan(20);
    expect(last[at(S.KCAL)]).toBeGreaterThan(0);
    expect(last[at(S.SESSION_PEAK)]).toBeGreaterThanOrEqual(v);
    console.info(`demo shadowbox: ${punches} punches, last left ${v.toFixed(2)} m/s, `
      + `${last[at(S.PUNCH_FORCE_L)].toFixed(0)} N, `
      + `${last[at(S.PUNCH_ENERGY_L)].toFixed(1)} J, cadence `
      + `${last[at(S.PUNCH_CADENCE)].toFixed(0)}/min, MET ${last[at(S.MET)].toFixed(2)}`);
  });

  it('counts the demo athlete\'s push-ups by the centre of mass, with work and power', () => {
    const { last, outs } = run(PROGRAMMES.pushups);
    expect(outs.some((o) => o[at(S.PLANK)] === 1)).toBe(true);
    // Ten reps of 2 s in 20 s, the last one cut by the end of the programme.
    expect(last[at(S.REP_COUNT)]).toBeGreaterThanOrEqual(8);
    expect(last[at(S.REP_COUNT)]).toBeLessThanOrEqual(10);
    const work = last[at(S.REP_WORK)];
    expect(work).toBeGreaterThan(50);
    expect(work).toBeLessThan(250);
    expect(last[at(S.REP_POWER)]).toBeGreaterThan(0);
    expect(last[at(S.REP_TEMPO_MS)]).toBeGreaterThan(1500);
    expect(last[at(S.REP_CADENCE)]).toBeGreaterThan(20);
    console.info(`demo push-ups: ${last[at(S.REP_COUNT)]} reps, ${work.toFixed(0)} J per rep, `
      + `${last[at(S.REP_POWER)].toFixed(0)} W, tempo ${last[at(S.REP_TEMPO_MS)].toFixed(0)} ms`);
  });

  it('tracks every angle, its rates and its range of motion, and the arms\' symmetry', () => {
    const { last } = run(PROGRAMMES.circles);
    for (let k = 0; k < B.ANGLE_COUNT; k++) {
      expect(last[OUT.ROM_MAX + k]).toBeGreaterThanOrEqual(last[OUT.ROM_MIN + k]);
    }
    // Circling arms move the shoulders through most of a turn.
    expect(last[OUT.ROM_MAX + 2] - last[OUT.ROM_MIN + 2]).toBeGreaterThan(120);
    expect(last[at(S.SYM_SPEED)]).toBeLessThan(20);
    expect(last[at(S.KE_TOTAL)]).toBeGreaterThan(0);
  });

  it('restarts after a gap, ignores a frame that does not move time, keeps its mass', () => {
    const b = createTsBiomech(500);
    expect(b.out[at(S.MASS)]).toBe(B.DEFAULT_MASS_KG);
    const f = programmeAt(DEMO, 0)!;
    b.step({ ...f, t: 0 });
    const moved = structuredClone(f);
    moved.world[15].x += 1;
    b.step({ ...moved, t: 0 });
    expect(b.out[OUT.VEL + 45]).toBe(0);
    b.step({ ...moved, t: 1000 });
    expect(b.out[at(S.RESETS)]).toBe(1);
    const broken = structuredClone(moved);
    broken.world[15].x = Number.NaN;
    delete broken.world[3].visibility;
    b.step({ ...broken, t: 1033 });
    expect(b.out.every(Number.isFinite)).toBe(true);
    b.setMass(64);
    b.reset();
    expect(b.out[at(S.MASS)]).toBe(64);
    expect(b.out[at(S.STEPS)]).toBe(0);
    const empty: PoseFrame = { t: 0, image: [], world: [] };
    expect(b.step(empty).every(Number.isFinite)).toBe(true);
  });

  // Parity with an_unknown_confidence_is_not_seen in crates/kernel/src/biomech.rs: the same
  // frames, the same numbers.
  it('an unknown confidence is not seen', () => {
    /** The Rust test's standing body (world metres, y down), every joint at 0.95. */
    const standing = (): PoseFrame['world'] => {
      const w = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0, visibility: 0.95 }));
      const put = (k: number, x: number, y: number, z: number) => Object.assign(w[k], { x, y, z });
      put(0, 0, -0.72, -0.08);
      put(11, 0.18, -0.5, 0);
      put(12, -0.18, -0.5, 0);
      put(13, 0.2, -0.22, 0);
      put(14, -0.2, -0.22, 0);
      put(15, 0.2, 0.05, 0);
      put(16, -0.2, 0.05, 0);
      put(23, 0.1, 0, 0);
      put(24, -0.1, 0, 0);
      put(25, 0.1, 0.45, 0);
      put(26, -0.1, 0.45, 0);
      put(27, 0.1, 0.88, 0);
      put(28, -0.1, 0.88, 0);
      return w;
    };
    const guard = () => {
      const w = standing();
      Object.assign(w[13], { y: -0.3, z: -0.1 });
      Object.assign(w[15], { y: -0.45, z: -0.15 });
      return w;
    };
    const frame = (t: number, world: PoseFrame['world']): PoseFrame => ({ t, image: [], world });
    const vis = (o: Float32Array, k: number) => o[OUT.VIS + k];

    const w = standing();
    w[0].visibility = Number.NEGATIVE_INFINITY;
    w[13].visibility = 2;
    w[14].visibility = -0.5;
    w[15].visibility = Number.NaN;
    w[16].visibility = Number.POSITIVE_INFINITY;
    const out = createTsBiomech().step(frame(0, w));
    expect(vis(out, 0), '-inf').toBe(0);
    expect(vis(out, 13), 'clamped to 1').toBe(1);
    expect(vis(out, 14), 'clamped to 0').toBe(0);
    expect(vis(out, 15), 'NaN').toBe(0);
    expect(vis(out, 16), '+inf').toBe(0);
    expect(vis(out, 11)).toBe(Math.fround(0.95));
    expect(B.confidence(false, 0.9), 'no position, not seen').toBe(0);

    // Positions without any confidence: nothing is seen.
    const bare = standing().map(({ x, y, z }) => ({ x, y, z }));
    const none = createTsBiomech().step(frame(0, bare));
    for (let k = 0; k < 33; k++) expect(vis(none, k), `joint ${k}`).toBe(0);

    // A wrist of unknown confidence drifting away at 3 m/s moves nothing and sets no record.
    const b = createTsBiomech();
    for (let i = 0; i < 30; i++) {
      const g = guard();
      g[15].visibility = Number.NaN;
      g[15].z = i < 10 ? -0.1 * i : -0.9;
      b.step(frame((i * 1000) / 30, g));
    }
    expect(vis(b.out, 15)).toBe(0);
    expect(b.out[at(S.PUNCH_COUNT_L)]).toBe(0);
    expect(b.out[at(S.SESSION_PEAK)]).toBe(0);
    expect(b.out[at(S.KE_TOTAL)]).toBe(0);
  });

  it('keeps its helpers honest', () => {
    expect(wrap180(270)).toBe(-90);
    expect(wrap180(-270)).toBe(90);
    expect(symmetry(0, 0)).toBe(0);
    expect(symmetry(2, 0)).toBe(200);
    const tr = new Trend();
    tr.add(0, 3);
    tr.add(100, 2);
    expect(tr.percent()).toBe(0);
    tr.add(200, 1);
    expect(tr.percent()).toBeCloseTo(-100, 6);
    tr.add(10_000, 1);
    expect(tr.n).toBe(1);
    const c = new Cadence();
    c.add(0);
    expect(c.perMinute()).toBe(0);
    c.add(500);
    expect(c.perMinute()).toBe(120);
    c.add(1500);
    expect(c.perMinute()).toBeCloseTo(60000 / 650, 6);
    c.add(9000);
    expect(c.perMinute()).toBe(0);
  });
});
