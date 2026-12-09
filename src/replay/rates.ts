import { pose, truthCount, type Segment } from '../demo/synth';
import type { PoseFrame } from '../vision/types';
import { DEMO_FPS } from './demo';
import type { TraceLabel } from './trace';

/**
 * The corpus at another pace and another pose rate: what the accuracy harness
 * (src/replay/accuracy.ts) films and the gate's tests replay. The rate limits themselves are no
 * longer set here; they follow from each gauge's measured accuracy (content/quality/, I007).
 */

/** How fast the athlete moves: as a share of the recordings' own pace. */
export const PACES = { slow: 0.5, normal: 1, fast: 1.5 } as const;
export type Pace = keyof typeof PACES;
const GRID_MS = 1000 / DEMO_FPS;

/** A recording at another pace: rests keep their length, the movement its count. */
interface Paced {
  at(t: number): PoseFrame | null;
  labels: TraceLabel[];
  end: number;
}

/** `exact`: the poses without the synthetic athlete's own noise, for a truth. */
export function paced(programme: readonly Segment[], pace: number, exact = false): Paced {
  const labels: TraceLabel[] = [];
  const parts: Array<Segment & { from: number; rate: number }> = [];
  let end = 0;
  for (const s of programme) {
    const truth = truthCount(s.motion, s.ms);
    const rate = truth.exercise === null ? 1 : pace;
    const ms = s.ms / rate;
    // A plank counts its seconds, so a hold played slower holds more of them.
    const count = truth.exercise === 'plank' ? Math.floor(ms / 1000) : truth.count;
    labels.push({ exercise: truth.exercise, count, from: end, to: end + ms });
    parts.push({ ...s, from: end, ms, rate });
    end += ms;
  }
  return {
    labels,
    end,
    at: (t) => {
      const p = parts.findLast((x) => x.from <= t)!;
      return pose(p.motion, (t - p.from) * p.rate, t, undefined, exact);
    },
  };
}

/** The times (ms) of the pictures a device keeps of a 30-a-second camera at `fps`. */
export function thinned(end: number, fps: number, phase = 0): number[] {
  const out: number[] = [];
  for (let t = (phase * 1000) / fps; t < end; t += 1000 / fps) {
    const g = Math.round(t / GRID_MS) * GRID_MS;
    if (g !== out.at(-1) && g < end) out.push(g);
  }
  return out;
}
