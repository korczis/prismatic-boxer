import { LM, type PoseFrame } from '../vision/types';
import { arm, hipsSeen, type Side } from './body';
import { hipYaw } from './footwork';
import { dist, mid } from './geometry';
import { turnBetween } from './stance';
import type { DefenceKind } from './techniques';

/** Lateral head travel (shoulder widths, in the image) of a slip. */
export const SLIP_SHIFT = 0.3;
/** Dip of the head (heights of the neck, nose to shoulder line, in the image) of a roll or a duck. */
export const ROLL_DIP = 0.5;
/** Lateral head travel (shoulder widths) during the dip of a roll; with less it is a duck. */
export const ROLL_SHIFT = 0.4;
/** A head movement must be over within this time (ms); longer is stepping or looking, not one. */
export const DEFENCE_WINDOW = 1200;
/** Share of a head movement with both hands in guard: a slip or roll keeps the hands up. */
export const DEFENCE_GUARD = 0.5;
/** Sideways travel of the hips (shoulder widths, in the image) that makes a head movement a step:
 *  a slip, roll or duck moves the head over planted feet, a step carries the hips along. */
export const STEP_HIPS = 0.25;
/** A turn of the hips (degrees) during a head movement or a parry makes it the body turning (a
 *  pivot), not the head or the hand: the guard swings across the face with the body. */
export const HIPS_TURN = 15;
/** Wrist height above the nose (m) of a block, its distance from the nose, its elbow bend, and
 *  how long it is held (ms). */
export const BLOCK_RISE = 0.05; // m
export const BLOCK_REACH = 0.3; // m
export const BLOCK_ELBOW = 110; // degrees
export const BLOCK_HOLD = 250; // ms
/** A parry: how far past the body's midline the hand goes (m), how far it sweeps across (m),
 *  and within what time (ms). */
export const PARRY_CROSS = 0.05; // m
export const PARRY_SWEEP = 0.15; // m
export const PARRY_WINDOW = 300; // ms

/** Head movement inside an excursion, in the image, relative to where the head rested. */
const START = 0.12;

export interface DefenceEvent {
  type: 'defence';
  t: number;
  defence: DefenceKind;
  /** The hand of a parry; null for the head and for a two-handed block. */
  hand: Side | null;
}

interface Excursion {
  t0: number;
  maxDip: number;
  maxShift: number;
  minX: number;
  maxX: number;
  frames: number;
  guarded: number;
  /** Where the hips were when first seen in it (image x), and the farthest they went from
   *  there; null until seen. */
  hips: number | null;
  hipShift: number;
  /** The hips' turn (degrees) when first seen in it, and the farthest it went from there. */
  yaw: number | null;
  turned: number;
}

/**
 * Head movements (slip, roll, duck) read from the nose in the image, scaled by the person's own
 * shoulder width and neck; a block from wrists held above the face; a parry from a hand sweeping
 * across the face. The world landmarks are centred on the hips, which sink with the head when
 * the knees bend, so a roll's dip exists only in the image.
 */
export class DefenceReader {
  private base: { x: number; y: number; width: number; neck: number } | null = null;
  private trip: Excursion | null = null;
  private blockSince: number | null = null;
  private blocked = false;
  private wrists: Record<Side, Array<{ t: number; x: number; yaw: number | null }>> = {
    left: [], right: [] };
  private parried: Record<Side, number> = { left: -Infinity, right: -Infinity };

  /** `guardUp`: both hands at the chin now (the shadowbox analyser's own reading). */
  update(f: PoseFrame, guardUp: boolean): DefenceEvent[] {
    return [...this.head(f, guardUp), ...this.block(f), ...this.parry(f, 'left'),
      ...this.parry(f, 'right')];
  }

  reset(): void {
    this.base = null;
    this.trip = null;
    this.blockSince = null;
    this.blocked = false;
    this.wrists = { left: [], right: [] };
  }

  private head(f: PoseFrame, guardUp: boolean): DefenceEvent[] {
    const i = f.image;
    const nose = i[LM.nose];
    const sh = mid(i[LM.lShoulder], i[LM.rShoulder]);
    const width = Math.abs(i[LM.lShoulder].x - i[LM.rShoulder].x);
    const neck = sh.y - nose.y;
    // Hips out of view (a desk, or a frame where they flicker) are not read: only frames that
    // see them are compared, so they never make a head movement a step.
    const seen = hipsSeen(f);
    const hips = seen ? (i[LM.lHip].x + i[LM.rHip].x) / 2 : null;
    const yaw = seen ? hipYaw(f) : null;
    if (!this.base || width <= 0 || neck <= 0) {
      if (width > 0 && neck > 0) this.base = { x: nose.x, y: nose.y, width, neck };
      return [];
    }
    const b = this.base;
    const dx = (nose.x - b.x) / b.width;
    const dy = (nose.y - b.y) / b.neck;
    if (!this.trip) {
      if (Math.abs(dx) < START && Math.abs(dy) < START) {
        // At rest the reference follows the head slowly, and the scale with it.
        const k = 0.2;
        this.base = { x: b.x + k * (nose.x - b.x), y: b.y + k * (nose.y - b.y),
          width: b.width + k * (width - b.width), neck: b.neck + k * (neck - b.neck) };
        return [];
      }
      this.trip = { t0: f.t, maxDip: 0, maxShift: 0, minX: 0, maxX: 0, frames: 0, guarded: 0,
        hips, hipShift: 0, yaw, turned: 0 };
    }
    const e = this.trip;
    e.hips ??= hips;
    e.yaw ??= yaw;
    if (hips !== null) e.hipShift = Math.max(e.hipShift, Math.abs(hips - e.hips!) / b.width);
    if (yaw !== null) e.turned = Math.max(e.turned, turnBetween(yaw, e.yaw!));
    e.maxDip = Math.max(e.maxDip, dy);
    e.maxShift = Math.max(e.maxShift, Math.abs(dx));
    e.minX = Math.min(e.minX, dx);
    e.maxX = Math.max(e.maxX, dx);
    e.frames++;
    if (guardUp) e.guarded++;
    const anchor = () => {
      this.trip = null;
      this.base = { x: nose.x, y: nose.y, width: b.width, neck: b.neck };
    };
    if (f.t - e.t0 > DEFENCE_WINDOW) {
      anchor();
      return [];
    }
    const guarded = e.guarded / e.frames >= DEFENCE_GUARD && e.hipShift < STEP_HIPS
      && e.turned < HIPS_TURN;
    if (e.maxDip >= ROLL_DIP) {
      if (dy >= START) return [];
      anchor();
      if (!guarded) return [];
      return [this.event(f.t, e.maxX - e.minX >= ROLL_SHIFT ? 'roll' : 'duck')];
    }
    if (Math.abs(dx) >= START || dy >= START) return [];
    anchor();
    return guarded && e.maxShift >= SLIP_SHIFT ? [this.event(f.t, 'slip')] : [];
  }

  private block(f: PoseFrame): DefenceEvent[] {
    const nose = f.world[LM.nose];
    const high = (side: Side) => {
      const a = arm(f, side);
      return a.visibility >= 0.5 && a.wrist.y <= nose.y - BLOCK_RISE
        && dist(a.wrist, nose) < BLOCK_REACH && a.elbowAngle < BLOCK_ELBOW;
    };
    const both = high('left') && high('right');
    if (!high('left') && !high('right')) {
      this.blockSince = null;
      this.blocked = false;
      return [];
    }
    this.blockSince ??= f.t;
    if (this.blocked || f.t - this.blockSince < BLOCK_HOLD) return [];
    this.blocked = true;
    const one: Side = high('left') ? 'left' : 'right';
    return [this.event(f.t, 'block', both ? null : one)];
  }

  private parry(f: PoseFrame, side: Side): DefenceEvent[] {
    const a = arm(f, side);
    const trail = this.wrists[side];
    if (a.visibility < 0.5) return [];
    const w = f.world;
    const cx = (w[LM.lShoulder].x + w[LM.rShoulder].x) / 2;
    // Signed so that positive is the hand's own side of the body (left is +x in the world).
    const sign = side === 'left' ? 1 : -1;
    const x = sign * (a.wrist.x - cx);
    const yaw = hipsSeen(f) ? hipYaw(f) : null;
    trail.push({ t: f.t, x, yaw });
    while (trail.length && f.t - trail[0].t > PARRY_WINDOW) trail.shift();
    const face = a.wrist.y >= w[LM.nose].y - 0.1 && a.wrist.y <= a.shoulder.y;
    const reach = dist(a.wrist, a.shoulder) / (a.length || 1);
    const from = Math.max(...trail.map((p) => p.x));
    if (!face || reach >= 0.85 || x > -PARRY_CROSS || from - x < PARRY_SWEEP) return [];
    if (yaw !== null && trail.some((p) => p.yaw !== null && turnBetween(p.yaw, yaw) >= HIPS_TURN)) {
      return [];
    }
    if (f.t - this.parried[side] < PARRY_WINDOW * 2) return [];
    this.parried[side] = f.t;
    trail.length = 0;
    return [this.event(f.t, 'parry', side)];
  }

  private event(t: number, defence: DefenceKind, hand: Side | null = null): DefenceEvent {
    return { type: 'defence', t, defence, hand };
  }
}
