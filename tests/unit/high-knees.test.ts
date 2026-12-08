import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Coach } from '../../src/analysis/coach';
import { HighKneeAnalyzer, HIGH_KNEE_TUNING } from '../../src/analysis/highKnees';
import { HIGH_KNEES_MS, pose, PROGRAMMES, programmeAt, type Motion } from '../../src/demo/synth';
import { createTsKernel } from '../../src/kernel/index';
import { decodeFrame, readTrace } from '../../src/replay/trace';
import { LM, type PoseFrame } from '../../src/vision/types';

type At = (t: number) => PoseFrame | null;
function run(at: At, ms: number, fps = 30, a = new HighKneeAnalyzer()) {
  const events = [];
  for (let t = 0; t <= ms; t += 1000 / fps) events.push(...a.update(at(t)));
  return { a, events, s: a.snapshot() };
}
const motion = (m: Motion): At => (t) => pose(m, t);
/** The motion turned `yaw` degrees from facing the camera. */
const turned = (m: Motion, yaw: number): At => (t) => {
  const f = pose(m, t)!;
  const [c, s] = [Math.cos((yaw * Math.PI) / 180), Math.sin((yaw * Math.PI) / 180)];
  f.world.forEach((l, i) => {
    Object.assign(l, { x: l.x * c + l.z * s, z: l.z * c - l.x * s });
    f.image[i].x = 0.5 + l.x * 0.45;
  });
  return f;
};

describe('high knees', () => {
  it('counts every knee of the demo athlete, left and right, and its pace', () => {
    const { s, events } = run(motion('highKnees'), 10 * HIGH_KNEES_MS);
    expect(s).toMatchObject({ reps: 20, left: 10, right: 10, partials: 0,
      faults: { kneesLow: 0, leanBack: 0 } });
    expect(s.perMinute).toBeGreaterThan(115);
    expect(s.perMinute).toBeLessThan(125);
    expect(s.lastRepMs).toBeLessThan(HIGH_KNEES_MS / 2);
    expect(events.slice(0, 2).map((e) => e.type === 'rep' && e.side)).toEqual(['left', 'right']);
  });

  it.each([30, 24, 15, 10, 7, 5])('counts within one knee in twenty at %i fps', (fps) => {
    const { s } = run(motion('highKnees'), 10 * HIGH_KNEES_MS, fps);
    expect(s.reps).toBeGreaterThanOrEqual(19);
    expect(s.reps).toBeLessThanOrEqual(20);
  });

  it.each([30, 15, 10])('counts through the app\'s filter at %i fps', (fps) => {
    const k = createTsKernel();
    const { s } = run((t) => k.smooth(pose('highKnees', t)!), 10 * HIGH_KNEES_MS, fps);
    expect(s.reps).toBeGreaterThanOrEqual(19);
    expect(s.reps).toBeLessThanOrEqual(20);
  });

  it.each([0, 45, 90])('counts them with pumping arms, turned %i degrees', (yaw) => {
    for (const fps of [30, 10, 5]) {
      const { s } = run(turned('highKneesRun', yaw), 10 * HIGH_KNEES_MS, fps);
      expect(s.reps).toBeGreaterThanOrEqual(19);
      expect(s.reps).toBeLessThanOrEqual(20);
      expect(s.faults).toEqual({ kneesLow: 0, leanBack: 0 });
    }
  });

  it('names knees that stay low and counts none of them', () => {
    const { s } = run(motion('highKneesLow'), 5 * HIGH_KNEES_MS);
    expect(s.reps).toBe(0);
    expect(s.faults.kneesLow).toBe(9);
    expect(s.partials).toBe(9);
    // A laboratory may ask for less.
    const easy = new HighKneeAnalyzer({ ...HIGH_KNEE_TUNING, HIGH_KNEE_UP: 55 });
    expect(run(motion('highKneesLow'), 5 * HIGH_KNEES_MS, 30, easy).s.reps).toBe(10);
  });

  it('names leaning back, seen from the side, and still counts the knees', () => {
    const { s } = run(motion('highKneesLean'), 5 * HIGH_KNEES_MS);
    expect(s.reps).toBe(10);
    expect(s.faults).toEqual({ kneesLow: 0, leanBack: 9 });
  });

  it('counts no single knee, no knee held up and no slow step', () => {
    // One lift, then standing.
    expect(run((t) => pose('highKnees', Math.min(t, 500), t), 4000).s.reps).toBe(0);
    // The knee stays at the top.
    const held = run((t) => pose('highKnees', Math.min(t, 250), t), 4000);
    expect(held.s).toMatchObject({ reps: 0, raised: 'left' });
    // Five times slower: marching through tall grass.
    expect(run((t) => pose('highKnees', t / 5, t), 20_000).s.reps).toBe(0);
  });

  it('forgets a lift when the body is lost, and bridges a short dropout', () => {
    const gap = (from: number, to: number): At => (t) =>
      (t > from && t < to ? null : pose('highKnees', t));
    expect(run(gap(400, 600), 1000).s.reps).toBe(0);
    const blind = (from: number, to: number): At => (t) => {
      const f = pose('highKnees', t)!;
      if (t > from && t < to) f.world[LM.lKnee].visibility = 0.1;
      return f;
    };
    expect(run(blind(200, 300), 1000).s.reps).toBe(2);
    expect(run(blind(200, 900), 1000).s.reps).toBe(0);
  });

  it('counts nothing in any other motion of the demo athlete', () => {
    const others = Object.entries(PROGRAMMES).filter(([, p]) =>
      !p.some((s) => s.motion.startsWith('highKnees')));
    expect(others.length).toBeGreaterThan(10);
    for (const [name, p] of others) {
      const ms = p.reduce((n, s) => n + s.ms, 0);
      for (const fps of [30, 10]) {
        const { s } = run((t) => programmeAt(p, t), ms, fps);
        expect([name, fps, s.reps, s.partials]).toEqual([name, fps, 0, 0]);
      }
    }
  });

  it('counts nothing in the recorded traces of other exercises', () => {
    const dir = new URL('../fixtures/traces/', import.meta.url);
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.trace.json')
      && x !== 'knees.trace.json')) {
      const a = new HighKneeAnalyzer();
      for (const row of readTrace(JSON.parse(readFileSync(new URL(f, dir), 'utf8'))).frames) {
        a.update(decodeFrame(row));
      }
      expect([f, a.snapshot().reps, a.snapshot().partials]).toEqual([f, 0, 0]);
    }
  });

  it('is read as no other exercise by the analysers', () => {
    // With the arms pumping, as people do them, from the front, at an angle and from the side.
    const ways: Array<[string, At]> = [
      ...(['highKnees', 'highKneesLow', 'highKneesLean'] as const).map((m) =>
        [m, motion(m)] as [string, At]),
      ...[0, 45, 90].map((yaw) => [`run ${yaw}`, turned('highKneesRun', yaw)] as [string, At]),
    ];
    for (const [m, at] of ways) {
      for (const fps of [30, 10, 5]) {
        const c = new Coach();
        for (let t = 0; t < 10_000; t += 1000 / fps) c.update(at(t), t);
        const counts = [c.squats, c.lunges, c.jumpingJacks].flatMap((a) =>
          [a.snapshot().reps, a.snapshot().partials]);
        const { forward, backward } = c.armCircles.snapshot();
        expect([m, fps, ...counts, c.shadowbox.snapshot().punches, forward + backward])
          .toEqual([m, fps, 0, 0, 0, 0, 0, 0, 0, 0]);
      }
    }
  });

  it('are recognised by the coach, saved per leg, and not opened by low knees alone', () => {
    const session = (m: Motion) => {
      const c = new Coach();
      const events = [];
      for (let t = 0; t < 18_000; t += 1000 / 30) {
        events.push(...c.update(t < 8000 ? pose(m, t, t) : pose('idle', t, t), t));
      }
      return events.flatMap((e) => (e.type === 'end' ? [e.summary] : []));
    };
    expect(session('highKnees')).toMatchObject([{ exercise: 'highKnees', count: 16,
      detail: { left: 8, right: 8, partials: 0 }, faults: {} }]);
    expect(session('highKneesLow')).toEqual([]);
  });

  it.each([0.01, 0.03])('holds with %d m of noise on every joint', (sigma) => {
    let x = 1;
    const u = () => (x = (x * 16807) % 2147483647) / 2147483647;
    const g = () => sigma * Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u());
    const noisy = (m: Motion): At => (t) => {
      const f = pose(m, t)!;
      for (const l of f.world) Object.assign(l, { x: l.x + g(), y: l.y + g(), z: l.z + g() });
      return f;
    };
    expect(run(noisy('highKnees'), 20 * HIGH_KNEES_MS).s.reps).toBe(40);
    for (const m of ['idle', 'lunges', 'jacks', 'steps', 'pendulums'] as Motion[]) {
      expect([m, run(noisy(m), 20_000).s.reps]).toEqual([m, 0]);
    }
  });
});
