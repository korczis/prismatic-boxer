import type { Coach } from '../../analysis/coach';
import type { Exercise, PoseFrame } from '../../vision/types';

/**
 * The exercise overlay speaks in marks: what to draw, in screen pixels, with a tone that says
 * what the analyser concluded. Each exercise's module turns its analyser's snapshot into marks;
 * one renderer draws them. A mark list is plain data, so a test reads it without a canvas, and
 * the training page exposes it to the end-to-end suite.
 */
export type Tone = 'ok' | 'warn' | 'bad' | 'info' | 'muted';

export interface Zone { from: number; to: number; tone: Tone }
export interface Tick { at: number; name: string }

export type Mark =
  /** An arc around (x, y) from angle `from` to `to` (radians, screen, y down). */
  | { kind: 'arc'; x: number; y: number; r: number; from: number; to: number; tone: Tone;
    dash?: boolean }
  | { kind: 'line'; x1: number; y1: number; x2: number; y2: number; tone: Tone; dash?: boolean }
  | { kind: 'circle'; x: number; y: number; r: number; tone: Tone; dash?: boolean }
  | { kind: 'dot'; x: number; y: number; tone: Tone }
  | { kind: 'label'; x: number; y: number; text: string; tone: Tone }
  /**
   * The analyser's driving signal on a scale with its thresholds: drawn in the top band of the
   * picture, one per exercise, so the eye always finds it in the same place.
   */
  | { kind: 'gauge'; title: string; value: number | null; unit: string; min: number;
    max: number; zones: Zone[]; ticks: Tick[]; status: string; tone: Tone };

/** What an exercise module reads on one frame. */
export interface ExerciseInput {
  /** The smoothed pose on the canvas: pixels and visibility per landmark. */
  pose: { x: ArrayLike<number>; y: ArrayLike<number>; vis: ArrayLike<number> };
  frame: PoseFrame;
  coach: Coach;
  /** The count the gauge shows, as the journal has it; null (a rest, a countdown) shows none. */
  count: number | null;
  /** Canvas pixels per metre at the body; 0 when the torso is not measurable. */
  ppm: number;
  /** Canvas pixels per drawing unit (the HUD's scale): radii and offsets are multiplied by it. */
  s: number;
}

/** One exercise's analyser drawn over the picture. */
export interface ExerciseOverlay {
  exercise: Exercise;
  /** Czech, for the in-app help: what this overlay draws. */
  help: string;
  marks(i: ExerciseInput): Mark[];
}

/** A joint is drawn from this visibility up (the skeleton's own floor). */
export const MARK_VISIBILITY = 0.3;

/** The gauge's status line: the count first, then what applies now. */
export const statusOf = (i: ExerciseInput, ...parts: string[]): string =>
  [i.count === null ? '' : String(i.count), ...parts].filter(Boolean).join(' · ');

export const seen = (i: ExerciseInput, ids: readonly number[]): number =>
  Math.min(...ids.map((k) => i.pose.vis[k] ?? 0));

/** The better-seen of a left and a right chain of joints, or null when neither is seen. */
export function betterSide(i: ExerciseInput, left: readonly number[],
  right: readonly number[]): readonly number[] | null {
  const ids = seen(i, left) >= seen(i, right) ? left : right;
  return seen(i, ids) >= MARK_VISIBILITY ? ids : null;
}

/**
 * The arc of a joint angle as the camera shows it: from the direction of one bone to the
 * other's, the short way round, at the middle joint.
 */
export function jointArc(i: ExerciseInput, [a, b, c]: readonly number[], r: number,
  tone: Tone): Mark {
  const { x, y } = i.pose;
  const u = Math.atan2(y[a] - y[b], x[a] - x[b]);
  let v = Math.atan2(y[c] - y[b], x[c] - x[b]);
  // The short way: the sweep is never more than half a turn.
  while (v - u > Math.PI) v -= 2 * Math.PI;
  while (u - v > Math.PI) v += 2 * Math.PI;
  return { kind: 'arc', x: x[b], y: y[b], r, from: Math.min(u, v), to: Math.max(u, v), tone };
}

/** The tone of an angle on a scale whose low end is the goal (a deep rep). */
export function depthTone(angle: number | null, deep: number, shallow: number): Tone {
  if (angle === null) return 'muted';
  return angle <= deep ? 'ok' : angle <= shallow ? 'warn' : 'info';
}

/** Phase words the gauges show. */
export const PHASE: Record<'up' | 'down' | 'unknown', string> = {
  up: 'nahoře',
  down: 'dole',
  unknown: 'čekám na start',
};
