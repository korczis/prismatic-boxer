import { LM, type Landmark, type PoseFrame } from '../vision/types';
import type { Side } from './body';
import { visibility } from './geometry';
import { shoulderYaw } from './stance';
import { leadHand, STANCE_DEFAULT, type FootworkKind, type Stance } from './techniques';

/**
 * Footwork and pivots from a single front camera. Distances are measured in the person's own
 * torso lengths in the picture (shoulder midpoint to hip midpoint), which, unlike the shoulder
 * width, does not shrink when the body turns; a step towards the camera is read from the body
 * growing in the picture, a turn from the world depth of the hips and shoulders.
 */

/** A foot has moved once it is this far (torso lengths) from where it rested. */
export const FOOT_MOVE = 0.1;
/** Both feet are still again when neither moved more than this (torso lengths) in FOOT_SETTLE. */
export const FOOT_STILL = 0.05; // torso lengths
export const FOOT_SETTLE = 300; // ms
/** Feet moving longer than this (ms) are walking about, not one step: nothing is read. */
export const FOOTWORK_WINDOW = 2000;
/** A planted foot (a pivot's axis) moves less than this (torso lengths) at its stillest point:
 *  a pivot turns on the ball of the foot, so its heel and ankle swing while its toe stays. */
export const PLANT_STILL = 0.08;
/** A sideways step moves the feet' midpoint at least this far (torso lengths). */
export const STEP_SHIFT = 0.25;
/** A step towards or away from the camera grows or shrinks the body in the picture by at least
 *  this share. */
export const STEP_SCALE = 0.05; // share
/** Feet setting off at most this far apart (ms) move together: a shuffle or a pendulum step. */
export const SHUFFLE_LAG = 100;
/** A pivot turns the hips and the shoulders at least this far (degrees) about a planted foot. */
export const PIVOT_TURN = 30;
/** Circling turns the hips at least this far (degrees) during a sideways step. */
export const CIRCLE_TURN = 12;
/** A switch of stance turns the shoulder line from at least this far (degrees) on one side to at
 *  least as far on the other. */
export const SWITCH_YAW = 8;
/** A lead-foot pivot starting at most this long (ms) after a lead hook is a check hook. */
export const CHECK_HOOK_GAP = 600;
/** The joints of a foot count from this visibility up. */
export const FOOT_VISIBILITY = 0.5; // share
/** A gap this long (ms) in the view of the hips or feet is held over, not a reset: a single
 *  frame of a hidden ankle does not lose the step it falls in. */
export const FOOT_GAP = 150;

export interface FootworkEvent {
  type: 'footwork';
  t: number;
  move: FootworkKind;
  /** The foot that set off first; for a pivot the foot that swung. */
  first: Side;
  /** When the feet started moving (ms). */
  since: number;
}

interface P {
  x: number;
  y: number;
}

/** A foot: the mean of its points, and each point (ankle, heel, toe) where it is seen. */
interface Foot extends P {
  points: ReadonlyArray<P | null>;
}

interface Rest {
  feet: Record<Side, Foot>;
  scale: number;
  hipYaw: number;
  shoulderYaw: number;
}

const SIDES: readonly Side[] = ['left', 'right'];
const FOOT: Record<Side, readonly number[]> = {
  left: [LM.lAnkle, LM.lHeel, LM.lFootIndex],
  right: [LM.rAnkle, LM.rHeel, LM.rFootIndex],
};

const deg = (r: number): number => (r * 180) / Math.PI;
/** a - b in degrees, wrapped into (-180, 180]. */
const turn = (a: number, b: number): number => {
  const d = (((a - b) % 360) + 360) % 360;
  return d > 180 ? d - 360 : d;
};
const gap = (a: P, b: P): number => Math.hypot(a.x - b.x, a.y - b.y);
const half = (a: P, b: P): P => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/** The hip line's turn about the vertical (degrees), as shoulderYaw for the shoulders. */
export function hipYaw(f: PoseFrame): number {
  const l = f.world[LM.lHip];
  const r = f.world[LM.rHip];
  return deg(Math.atan2(r.z - l.z, l.x - r.x));
}

/** A point of the picture in units of its height: x is scaled by the aspect (width / height),
 *  so a distance means the same across and down whatever the camera's shape. */
const at = (l: Landmark, aspect: number): P => ({ x: l.x * aspect, y: l.y });

/** A foot in the picture: the mean of its ankle, heel and toe, those seen; null without the
 *  ankle. */
function footAt(f: PoseFrame, side: Side, aspect: number): Foot | null {
  const points = FOOT[side].map((k) => (visibility(f.image[k]) >= FOOT_VISIBILITY
    ? at(f.image[k], aspect) : null));
  const seen = points.filter((p): p is P => p !== null);
  if (!points[0]) return null;
  return {
    x: seen.reduce((s, p) => s + p.x, 0) / seen.length,
    y: seen.reduce((s, p) => s + p.y, 0) / seen.length,
    points,
  };
}

/** What the reader needs of a frame, or null when the hips or a foot are out of view. */
function measure(f: PoseFrame, aspect: number): (Rest & { centre: number }) | null {
  const i = f.image;
  if (Math.min(visibility(i[LM.lHip]), visibility(i[LM.rHip])) < FOOT_VISIBILITY) return null;
  const left = footAt(f, 'left', aspect);
  const right = footAt(f, 'right', aspect);
  if (!left || !right) return null;
  const mid = (a: number, b: number) => half(at(i[a], aspect), at(i[b], aspect));
  const scale = gap(mid(LM.lShoulder, LM.rShoulder), mid(LM.lHip, LM.rHip));
  if (scale <= 0) return null;
  return {
    feet: { left, right },
    scale,
    hipYaw: hipYaw(f),
    shoulderYaw: shoulderYaw(f),
    centre: ((left.x + right.x) / 2 - 0.5 * aspect) / scale,
  };
}

type Trip = {
  t0: number;
  start: Record<Side, number | null>;
  max: Record<Side, number>;
  /** How far each point of each foot went at most (torso lengths); Infinity until seen. */
  points: Record<Side, number[]>;
};

/**
 * Reads one footwork move per stretch of moving feet: it opens when a foot leaves where it
 * rested, closes when both feet are still again, and is then named from how far each foot went,
 * which set off first, how far the body travelled (sideways in torso lengths, towards the camera
 * as growth in the picture) and how far the hips and shoulders turned.
 */
export class FootworkReader {
  private rest: (Rest & { centre: number }) | null = null;
  private trip: Trip | null = null;
  private recent: Array<{ t: number; feet: Record<Side, P> }> = [];
  private seenAt: number | null = null;

  reset(): void {
    this.rest = null;
    this.trip = null;
    this.recent = [];
    this.seenAt = null;
  }

  /** When the feet in motion now started moving, or null while they rest. */
  get movingSince(): number | null {
    return this.trip?.t0 ?? null;
  }

  /** One frame; `aspect` is the picture's width over its height (the synthetic athlete's: 1). */
  update(f: PoseFrame, stance: Stance | null, aspect = 1): FootworkEvent[] {
    const m = measure(f, aspect);
    if (!m) {
      // A short gap (a flickering ankle) is held over; a long one starts afresh.
      if (this.seenAt === null || f.t - this.seenAt > FOOT_GAP) this.reset();
      return [];
    }
    this.seenAt = f.t;
    this.recent.push({ t: f.t, feet: m.feet });
    // Keep just over FOOT_SETTLE of history: the oldest frame at least that long ago.
    while (this.recent.length > 1 && f.t - this.recent[1].t >= FOOT_SETTLE) this.recent.shift();
    const rest = this.rest;
    if (!rest) {
      this.rest = m;
      return [];
    }
    const away = (s: Side) => gap(m.feet[s], rest.feet[s]) / rest.scale;
    const span = f.t - this.recent[0].t;
    const still = span >= FOOT_SETTLE && SIDES.every((s) => this.recent
      .every((r) => gap(r.feet[s], m.feet[s]) / rest.scale < FOOT_STILL));
    if (!this.trip) {
      if (away('left') < FOOT_MOVE && away('right') < FOOT_MOVE) {
        // While the feet stand still the reference follows the body, as the head's does
        // (defence.ts); once a foot stirs it holds, so a slow step is measured from its start.
        if (!still) return [];
        const k = 0.2;
        const ease = (a: number, b: number) => a + k * (b - a);
        const foot = (s: Side): Foot => ({ x: ease(rest.feet[s].x, m.feet[s].x),
          y: ease(rest.feet[s].y, m.feet[s].y), points: m.feet[s].points });
        this.rest = { feet: { left: foot('left'), right: foot('right') },
          scale: ease(rest.scale, m.scale), hipYaw: rest.hipYaw + k * turn(m.hipYaw, rest.hipYaw),
          shoulderYaw: rest.shoulderYaw + k * turn(m.shoulderYaw, rest.shoulderYaw),
          centre: ease(rest.centre, m.centre) };
        return [];
      }
      this.trip = { t0: f.t, start: { left: null, right: null }, max: { left: 0, right: 0 },
        points: { left: [Infinity, Infinity, Infinity], right: [Infinity, Infinity, Infinity] } };
    }
    const trip = this.trip;
    for (const s of SIDES) {
      trip.max[s] = Math.max(trip.max[s], away(s));
      if (trip.start[s] === null && away(s) >= FOOT_MOVE) trip.start[s] = f.t;
      m.feet[s].points.forEach((p, k) => {
        const r = rest.feet[s].points[k];
        if (!p || !r) return;
        const d = gap(p, r) / rest.scale;
        trip.points[s][k] = trip.points[s][k] === Infinity ? d : Math.max(trip.points[s][k], d);
      });
    }
    if (f.t - trip.t0 > FOOTWORK_WINDOW) {
      this.anchor(m);
      return [];
    }
    if (!still) return [];
    this.anchor(m);
    const named = this.name(rest, m, trip, stance);
    return named ? [{ type: 'footwork', t: f.t, since: trip.t0, ...named }] : [];
  }

  private anchor(m: Rest & { centre: number }): void {
    this.rest = m;
    this.trip = null;
  }

  private name(
    rest: Rest & { centre: number },
    now: Rest & { centre: number },
    trip: Trip,
    stance: Stance | null,
  ): { move: FootworkKind; first: Side } | null {
    const { left, right } = trip.start;
    const grow = now.scale / rest.scale - 1;
    const drop = ((now.feet.left.y + now.feet.right.y) - (rest.feet.left.y + rest.feet.right.y))
      / 2 / rest.scale;
    const sideways = now.centre - rest.centre;
    const hips = turn(now.hipYaw, rest.hipYaw);
    const shoulders = turn(now.shoulderYaw, rest.shoulderYaw);
    // A pivot first: the body turned about one foot whose stillest point (on a real pivot, the
    // ball of the foot) stayed planted, while the other foot swung round.
    const turned = Math.abs(hips) >= PIVOT_TURN && Math.abs(shoulders) >= PIVOT_TURN
      && Math.sign(hips) === Math.sign(shoulders);
    const plant = (s: Side) => Math.min(...trip.points[s]);
    const planted: Side = plant('left') <= plant('right') ? 'left' : 'right';
    const swung: Side = planted === 'left' ? 'right' : 'left';
    if (turned && plant(planted) < PLANT_STILL && trip.start[swung] !== null) {
      const lead = leadHand(stance ?? STANCE_DEFAULT);
      return { move: planted === lead ? 'leadPivot' : 'rearPivot', first: swung };
    }
    if (left === null || right === null) return null;
    const first: Side = left <= right ? 'left' : 'right';
    const together = Math.abs(left - right) <= SHUFFLE_LAG;
    const across = Math.abs(sideways) >= STEP_SHIFT;
    const depth = Math.abs(grow) >= STEP_SCALE && Math.sign(drop) === Math.sign(grow);
    // A switch: the feet trade places, each going its own way (a pendulum moves them together
    // and back), and the shoulder line ends turned the other way.
    const moved = (s: Side) => ({ x: (now.feet[s].x - rest.feet[s].x) / rest.scale,
      y: (now.feet[s].y - rest.feet[s].y) / rest.scale });
    const [dl, dr] = [moved('left'), moved('right')];
    const opposite = Math.hypot(dl.x, dl.y) >= FOOT_MOVE && Math.hypot(dr.x, dr.y) >= FOOT_MOVE
      && dl.x * dr.x + dl.y * dr.y < 0;
    const switched = opposite && Math.sign(rest.shoulderYaw) !== Math.sign(now.shoulderYaw)
      && Math.abs(rest.shoulderYaw) >= SWITCH_YAW && Math.abs(now.shoulderYaw) >= SWITCH_YAW;
    if (switched && !across && Math.abs(grow) < STEP_SCALE) return { move: 'switchStance', first };
    if (!across && !depth) return together ? { move: 'pendulum', first } : null;
    if (across && Math.abs(hips) >= CIRCLE_TURN) return { move: 'circling', first };
    if (together) return { move: 'shuffle', first };
    if (across && depth) return { move: 'angleStep', first };
    if (across) return { move: sideways > 0 ? 'stepLeft' : 'stepRight', first };
    return { move: grow > 0 ? 'stepForward' : 'stepBack', first };
  }
}
