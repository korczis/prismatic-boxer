import { visibility } from '../analysis/geometry';
import { LANDMARK_COUNT, LM, type Exercise, type Landmark, type PoseFrame } from '../vision/types';

/**
 * A landmark trace: what the pose model returned, frame by frame, with the truth a person (or,
 * for the synthetic athlete, the motion itself) labelled on it. It is the input of the replay
 * harness (roadmap R02): the pilot's recordings and the demo athlete take the same shape, so the
 * analysers are judged on both by one scorer. A trace holds landmarks only, never a picture.
 */
export const TRACE_FORMAT = 'boxer.trace/v1';

/** The landmarks a trace keeps: exactly the ones the analysers read (`LM`). */
export const TRACE_JOINTS: readonly number[] = Object.values(LM);

/** What a trace kept before the analysers read heels and toes: a recording cannot be made again,
 *  so it still replays, with those joints unseen. */
const BEFORE_FEET: readonly number[] = TRACE_JOINTS.slice(0, TRACE_JOINTS.indexOf(LM.rAnkle) + 1);

/** World metres are kept to the millimetre, image coordinates to 1/10000, visibility to 1 %. */
const WORLD = 1000;
const IMAGE = 10000;
const VIS = 100;
/** Values per joint in a frame row: world x, y, z, visibility, image x, y, visibility. */
const PER_JOINT = 7;

/** A stretch of the trace: an exercise with how many reps, circles or punches it holds, or a
 *  negative stretch (`exercise: null`) in which nothing may be counted or opened. */
export interface TraceLabel {
  exercise: Exercise | null;
  /** Start and end, in trace milliseconds. */
  from: number;
  to: number;
  count: number;
}

export interface Trace {
  format: typeof TRACE_FORMAT;
  /** Where the landmarks came from: the synthetic athlete, or a person in the pilot. */
  source: 'synthetic' | 'pilot';
  name: string;
  fps: number;
  joints: number[];
  labels: TraceLabel[];
  /** One row per frame: `[t]` when nobody was seen, else `[t, ...PER_JOINT per joint]`. */
  frames: number[][];
}

/** Quantised, with -0 written as 0 so a recording parses back to itself. */
const q = (x: number, k: number): number => Math.round(x * k) || 0;

/** One frame as a trace row. */
export function encodeFrame(f: PoseFrame | null, t: number): number[] {
  const row = [Math.round(t)];
  if (!f) return row;
  for (const j of TRACE_JOINTS) {
    const w = f.world[j];
    const i = f.image[j];
    // An unknown confidence is recorded as unseen, as the analysers read it.
    row.push(q(w.x, WORLD), q(w.y, WORLD), q(w.z, WORLD), q(visibility(w), VIS),
      q(i.x, IMAGE), q(i.y, IMAGE), q(visibility(i), VIS));
  }
  return row;
}

const unseen = (): Landmark => ({ x: 0, y: 0, z: 0, visibility: 0 });

/** A trace row as the frame the analysers read; landmarks the trace does not keep are unseen. */
export function decodeFrame(row: number[]): PoseFrame | null {
  if (row.length === 1) return null;
  if (row.length !== 1 + TRACE_JOINTS.length * PER_JOINT) {
    throw new Error(`a trace row holds 1 or ${1 + TRACE_JOINTS.length * PER_JOINT} values, `
      + `not ${row.length}`);
  }
  const world = Array.from({ length: LANDMARK_COUNT }, unseen);
  const image = Array.from({ length: LANDMARK_COUNT }, unseen);
  TRACE_JOINTS.forEach((j, k) => {
    const o = 1 + k * PER_JOINT;
    world[j] = { x: row[o] / WORLD, y: row[o + 1] / WORLD, z: row[o + 2] / WORLD,
      visibility: row[o + 3] / VIS };
    image[j] = { x: row[o + 4] / IMAGE, y: row[o + 5] / IMAGE, z: 0, visibility: row[o + 6] / VIS };
  });
  return { t: row[0], world, image };
}

/** Records frames into a trace. */
export function record(
  meta: Pick<Trace, 'source' | 'name' | 'fps' | 'labels'>,
  frames: ReadonlyArray<{ t: number; frame: PoseFrame | null }>,
): Trace {
  return {
    format: TRACE_FORMAT,
    ...meta,
    joints: [...TRACE_JOINTS],
    frames: frames.map(({ t, frame }) => encodeFrame(frame, t)),
  };
}

/** Reads a parsed trace, refusing one of another format or another set of joints; one recorded
 *  before the feet were kept gains them as unseen. */
export function readTrace(data: unknown): Trace {
  const t = data as Trace;
  if (t?.format !== TRACE_FORMAT) throw new Error(`not a ${TRACE_FORMAT} trace`);
  if (t.joints.join() === BEFORE_FEET.join()) {
    const feet = Array<number>((TRACE_JOINTS.length - BEFORE_FEET.length) * PER_JOINT).fill(0);
    return { ...t, joints: [...TRACE_JOINTS],
      frames: t.frames.map((r) => (r.length === 1 ? r : [...r, ...feet])) };
  }
  if (t.joints.join() !== TRACE_JOINTS.join()) {
    throw new Error(`the trace keeps joints ${t.joints.join()}, the analysers read `
      + TRACE_JOINTS.join());
  }
  return t;
}

/** The trace as JSON, one frame per line, so a change to a recording diffs by frame. */
export function serialise(t: Trace): string {
  const { frames, ...head } = t;
  const meta = JSON.stringify(head, null, 2).replace(/\n}$/, '');
  return `${meta},\n  "frames": [\n${frames.map((r) => `    ${JSON.stringify(r)}`).join(',\n')}\n  ]\n}\n`;
}
