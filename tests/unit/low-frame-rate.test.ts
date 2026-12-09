import { readFileSync } from 'node:fs';
import { COUNT_MIN_FPS } from '../../src/analysis/gate';
import { describe, expect, it } from 'vitest';
import { armSamples, CIRCLING_SPEED } from '../../src/analysis/armCircles';
import { Coach } from '../../src/analysis/coach';
import { QualityGate } from '../../src/analysis/gate';
import { wrapPi } from '../../src/analysis/geometry';
import { diagnose, MIN_FPS } from '../../src/biomech/diagnose';
import { Recorder } from '../../src/biomech/telemetry';
import { CIRCLE_MS, pose } from '../../src/demo/synth';
import { createTsBiomech, MAX_GAP_MS } from '../../src/kernel/biomech';
import { decodeFrame, readTrace } from '../../src/replay/trace';

/**
 * Issue #18: the desk-windmill e2e spec failed on loaded CI runners. There the pose model runs in
 * software and returns a pose every 370 to 600 ms, while the synthetic athlete circled its arms
 * once a second: at 2 poses a second the arms are half a turn on at every pose, which has no
 * direction. This replays what such a runner returned (kept by the spec as evidence) and the
 * synthetic athlete sampled as slowly, deterministically.
 */
const CI = readTrace(JSON.parse(readFileSync(
  new URL('../fixtures/ci/desk-windmill-ci-2fps.trace.json', import.meta.url), 'utf8')));

/** The synthetic windmill at `pace` (1: one circle per CIRCLE_MS), seen at about `fps`. */
function windmill(pace: number, fps: number, seed: number, ms = 20_000) {
  // The analyser alone: the quality gate would stop it below its own limit.
  const coach = new Coach(null, {}, new QualityGate(false));
  let rnd = seed;
  // Frame times wander by +-20 %, as a busy device's do.
  const next = () => ((rnd = (rnd * 16807) % 2147483647) / 2147483647);
  let detected: number | null = null;
  const others: string[] = [];
  for (let t = 0; t < ms; t += (1000 / fps) * (0.8 + 0.4 * next())) {
    for (const e of coach.update(pose('circlesSide', t * pace, t), t)) {
      if (e.type !== 'detected' || !e.exercise) continue;
      if (e.exercise === 'armCircles') detected ??= t;
      else others.push(e.exercise);
    }
  }
  const { forward, backward } = coach.armCircles.snapshot();
  return { detected, forward, backward, others };
}

describe('a slow device: poses far apart (#18)', () => {
  it('the CI evidence: poses 370 to 600 ms apart', () => {
    const gaps = CI.frames.slice(1).map((r, i) => r[0] - CI.frames[i][0]).sort((a, b) => a - b);
    expect(gaps[gaps.length >> 1]).toBeGreaterThan(430);
    expect(gaps[0]).toBeGreaterThan(MAX_GAP_MS);
  });

  it('at 2 poses a second a 1 Hz windmill steps half a turn: no direction, nothing recognised',
    () => {
      const coach = new Coach();
      const bio = createTsBiomech();
      const rec = new Recorder();
      const reasons = new Set<string>();
      let detectedAt: number | null = null;
      let fastest = 0;
      let halfTurns = 0;
      let steps = 0;
      let prev: { t: number; theta: number } | null = null;
      for (let i = 0; i < CI.frames.length; i++) {
        const t = CI.frames[i][0];
        const gap = i ? t - CI.frames[i - 1][0] : 0;
        const f = decodeFrame(CI.frames[i]);
        for (const e of coach.update(f, t)) {
          if (e.type === 'detected' && e.exercise === 'armCircles') detectedAt ??= t;
        }
        if (!f) continue;
        const out = bio.step(f);
        rec.observe(f, coach);
        if (detectedAt !== null) continue;
        // The stretch the runner was slowest in: every gap 400 ms or more.
        if (t > 16_700) continue;
        fastest = Math.max(fastest, Math.abs(coach.armCircles.snapshot().speed));
        const why = diagnose({ frame: f, out, state: rec, detected: null, jumpy: false,
          gapMs: gap });
        if (gap > 0) reasons.add(why?.id ?? 'none');
        const left = armSamples(f).find((a) => a.side === 'left' && a.frontal.radius > 0.25);
        if (left && prev && t - prev.t < 700) {
          steps++;
          if (Math.abs(wrapPi(left.frontal.theta - prev.theta)) > 2) halfTurns++;
        }
        prev = left ? { t, theta: left.frontal.theta } : null;
      }
      // Most steps between two poses are near half a turn, so their sign is a coin toss...
      expect(halfTurns / steps).toBeGreaterThan(0.6);
      // ...the turns cancel out, the arms never read as circling...
      expect(fastest).toBeLessThan(CIRCLING_SPEED);
      // ...and the hint says the device is too slow, not that the athlete stands still.
      expect([...reasons]).toEqual(['fewFrames']);
      // Even once the runner sped up (poses 330 to 470 ms apart) it stays far below the rate arm
      // circles are counted within their error budget, so they are never recognised.
      expect(COUNT_MIN_FPS.armCircles).toBeGreaterThan(1000 / 330);
      expect(detectedAt).toBeNull();
    });

  // Ten seeds of frame times: one seed is luck, the statements below hold for every seed.
  const SEEDS = [1, 2, 3, 7, 13, 42, 99, 123, 555, 1000];
  const over = (pace: number, fps: number) => SEEDS.map((seed) => windmill(pace, fps, seed));

  it('a 1 Hz windmill is read at 3 poses a second, unreliable at 2, backwards at 1.5', () => {
    // 3 a second: each of 20 circles read, all but at most one forward.
    for (const r of over(1, 3)) {
      expect(r.detected).not.toBeNull();
      expect(r.forward).toBeGreaterThanOrEqual(18);
      expect(r.backward).toBeLessThanOrEqual(1);
    }
    // 2 a second, half a turn a pose: on every seed fewer than half the circles count, some of
    // them backwards, and recognition (when it comes) takes up to 11 s instead of 2.
    const nyquist = over(1, 2);
    for (const r of nyquist) {
      expect(r.forward + r.backward).toBeLessThan(10);
      expect(r.backward).toBeGreaterThan(0);
    }
    expect(nyquist.filter((r) => r.detected === null || r.detected > 5000).length)
      .toBeGreaterThanOrEqual(3);
    // 1.5 a second: two thirds of a turn a pose reads as a third of a turn back.
    for (const r of over(1, 1.5)) expect([r.forward, r.backward > 5]).toEqual([0, true]);
  });

  it(`half as fast (${(2 * CIRCLE_MS) / 1000} s a circle, the e2e fixture's pace), it is read `
    + 'on every seed down to 1.2 poses a second, and lost below', () => {
    for (const fps of [3, 2, 1.5, 1.2]) {
      for (const [i, r] of over(0.5, fps).entries()) {
        const at = `${fps} fps, seed ${SEEDS[i]}`;
        expect(r.detected, at).not.toBeNull();
        expect(r.detected!, at).toBeLessThan(4500);
        expect(r.forward, at).toBeGreaterThanOrEqual(8);
        expect(r.backward, at).toBeLessThanOrEqual(1);
        expect(r.others, at).toEqual([]);
      }
    }
    // The edge: at 1.1 a second recognition takes up to 16 s on some seeds; at 1.0 most seeds
    // never get there. The e2e spec refuses a runner under 1.5 poses a second before it judges
    // recognition, so a slow runner fails as one.
    const late = (fps: number) => over(0.5, fps)
      .filter((r) => r.detected === null || r.detected > 4500).length;
    expect(late(1.1)).toBeGreaterThanOrEqual(1);
    expect(late(1.0)).toBeGreaterThanOrEqual(5);
    expect(MIN_FPS).toBe(1000 / MAX_GAP_MS);
  });
});
