import { readFileSync } from 'node:fs';
import { Coach, type CoachEvent } from '../../src/analysis/coach';
import { pose, programmeAt, type Motion, type Segment } from '../../src/demo/synth';
import type { Exercise, PoseFrame } from '../../src/vision/types';

/** Frames of one motion at 30 fps for `ms` milliseconds. */
export function frames(motion: Motion, ms: number, fps = 30): Array<PoseFrame | null> {
  const out: Array<PoseFrame | null> = [];
  for (let t = 0; t < ms; t += 1000 / fps) out.push(pose(motion, t, t));
  return out;
}

/** Feeds an analyser every frame and collects its events. */
export function feed<E>(a: { update(f: PoseFrame | null): E[] }, fs: Array<PoseFrame | null>): E[] {
  return fs.flatMap((f) => a.update(f));
}

/** Runs a coach over a programme once, at 30 fps. */
export function coach(
  p: Segment[],
  fixed: Exercise | null = null,
): { c: Coach; events: CoachEvent[] } {
  const c = new Coach(fixed);
  const total = p.reduce((s, x) => s + x.ms, 0);
  const events: CoachEvent[] = fixed ? c.begin(0) : [];
  for (let t = 0; t < total; t += 1000 / 30) events.push(...c.update(programmeAt(p, t), t));
  return { c, events };
}

/**
 * The same frames as a camera at a desk sees them: hips, knees and ankles out of view, guessed by
 * the pose model with low visibility somewhere below the picture.
 */
export function upperBody(fs: Array<PoseFrame | null>): Array<PoseFrame | null> {
  return fs.map((f) => {
    if (!f) return f;
    const g = structuredClone(f);
    for (let k = 23; k <= 28; k++) {
      g.world[k].visibility = 0.08;
      g.image[k] = { ...g.image[k], x: 0.5 + (k % 2 ? 0.3 : -0.3), y: 1.4, visibility: 0.08 };
    }
    return g;
  });
}

/**
 * Windmills of the drawn synthetic athlete as the real pose model read them, every `skip`th
 * picture. A wrist crossing the chest comes back drawn in to its shoulder, with jitter, which the
 * kinematic athlete's perfect landmarks never show.
 */
export function modelWindmill(skip = 1): PoseFrame[] {
  const url = new URL('../fixtures/synthetic-windmill.json', import.meta.url);
  const { joints, rows } = JSON.parse(readFileSync(url, 'utf8')) as {
    joints: number[];
    rows: number[][];
  };
  return rows.filter((_, i) => i % skip === 0).map(([t, ...p]) => {
    const f = upperBody([pose('idle', t, t)])[0]!;
    joints.forEach((j, k) => {
      f.world[j] = { x: p[k * 3], y: p[k * 3 + 1], z: p[k * 3 + 2], visibility: 1 };
    });
    return f;
  });
}
