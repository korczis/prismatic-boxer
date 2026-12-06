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
