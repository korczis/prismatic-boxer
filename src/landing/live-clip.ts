import type { Motion } from '../demo/synth';
import type { Exercise } from '../vision/types';
import type { CameraState, SkeletonSpec } from '../viz3d/spec';
import { exerciseFrames, litJoints, LOOPS } from './card-state';

/**
 * What a live card of the carousel plays, resolved at build time (src/landing/live-cards.ts) and
 * carried in the card's `data-clip`, so the browser (src/landing/carousel.ts) needs no catalogue
 * to turn it into the 3D component's spec: the demo athlete's own motion, never a drawing.
 */
export interface Clip {
  /** Exercises played one after another, one loop of each, in the motion of its guide. */
  exercises?: Array<{ exercise: Exercise; motion: Motion }>;
  /** A technique of src/analysis/techniques.ts, played from its synthetic drill. */
  technique?: string;
  camera: CameraState;
  /** Landmarks a camera would not see (a desk hides the legs): drawn as unseen. */
  hidden: number[];
  colorBy?: 'speed';
}

/** One loop of each exercise, end to end, with the hidden joints unseen (visibility 0). */
export function clipFrames(c: Clip): Array<{ t: number; joints: number[][] }> {
  const out: Array<{ t: number; joints: number[][] }> = [];
  let start = 0;
  for (const { exercise, motion } of c.exercises ?? []) {
    const frames = exerciseFrames(exercise, motion);
    for (const f of frames) {
      out.push({ t: start + f.t, joints: f.joints.map((j, i) => (c.hidden.includes(i)
        ? [j[0], j[1], j[2], 0] : j)) });
    }
    start += frames[frames.length - 1].t + 1000 / 30;
  }
  return out;
}

/** The 3D component's spec for a clip: a picture in a card, no controls, playing or still. */
export function clipSpec(c: Clip, autoplay: boolean, label: string): SkeletonSpec {
  const style = c.colorBy ? { colorBy: c.colorBy } : {};
  const base = { controls: 'none' as const, camera: c.camera, label };
  if (c.technique) {
    return { ...base, technique: c.technique, style,
      playback: { autoplay, loop: true, speed: 0.5 } };
  }
  const [first, ...rest] = c.exercises!;
  const lit = rest.length ? 'auto' as const : litJoints(first.exercise);
  return { ...base, frames: clipFrames(c), style: { highlight: lit, ...style },
    playback: { autoplay, loop: true, ...(rest.length ? {} : { at: LOOPS[first.exercise].still }) } };
}
