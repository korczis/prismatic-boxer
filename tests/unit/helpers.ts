import { readFileSync } from 'node:fs';
import { Coach, type CoachEvent } from '../../src/analysis/coach';
import { QualityGate } from '../../src/analysis/gate';
import { pose, programmeAt, type Motion, type Segment } from '../../src/demo/synth';
import { LM, type Exercise, type PoseFrame } from '../../src/vision/types';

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

const THIGH = 0.45;
const SHIN = 0.43;

/**
 * The same person with the knees bent to `left` and `right` degrees. The hips drop in the picture
 * by what the straighter leg shortens, as they do when it carries the body; `drop` (metres) says
 * otherwise, as for someone on a chair.
 */
export function bendKnees(f: PoseFrame, left: number, right = left, drop?: number): PoseFrame {
  const g = structuredClone(f);
  const length = (deg: number) => Math.sqrt(THIGH ** 2 + SHIN ** 2
    - 2 * THIGH * SHIN * Math.cos((deg * Math.PI) / 180));
  const down = (drop ?? THIGH + SHIN - Math.max(length(left), length(right))) * 0.45;
  for (const l of g.image) l.y += down;
  for (const [deg, x, knee, ankle] of [[left, 0.1, LM.lKnee, LM.lAnkle],
    [right, -0.1, LM.rKnee, LM.rAnkle]] as const) {
    const d = length(deg);
    const a = Math.acos(Math.min(1, (THIGH ** 2 + d ** 2 - SHIN ** 2) / (2 * THIGH * d)));
    const set = (id: number, y: number, z: number) => {
      g.world[id] = { ...g.world[id], x, y, z };
      g.image[id] = { ...g.image[id], x: 0.5 + x * 0.45, y: 0.52 + y * 0.45 + down, z };
    };
    set(knee, THIGH * Math.cos(a), -THIGH * Math.sin(a));
    set(ankle, d, 0);
  }
  return g;
}

/** A stretch of a motion, its frames changed by `map` at the stretch's own time. */
export interface Scene {
  ms: number;
  motion?: Motion;
  map?: (f: PoseFrame, t: number) => PoseFrame;
}

/** Runs a coach over scenes and returns its events, the last session closed by stop(). */
export function play(scenes: Scene[], fixed: Exercise | null = null, fps = 30,
  gate = new QualityGate()): CoachEvent[] {
  const c = new Coach(fixed, {}, gate);
  const events = c.begin(0);
  let from = 0;
  for (const { ms, motion = 'idle', map } of scenes) {
    for (let t = 0; t < ms; t += 1000 / fps) {
      const f = pose(motion, t, from + t);
      events.push(...c.update(f && map ? map(f, t) : f, from + t));
    }
    from += ms;
  }
  return [...events, ...c.stop(from)];
}

/** What the sessions of those events save, as 'exercise count'. */
export const savedCounts = (events: CoachEvent[]): string[] => events.flatMap((e) =>
  (e.type === 'end' ? [`${e.summary.exercise} ${e.summary.count}`] : []));
