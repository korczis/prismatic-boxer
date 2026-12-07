import { LM, type PoseFrame } from '../vision/types';
import type { Motion } from './kinds';

// The living signal the background draws: the athlete's joints with their velocities, the
// recent path of each wrist, and a pulse wherever a wrist peaks in speed (a punch thrown, a hand
// snapping round). Positions are the pose's own image coordinates (0..1, y down); time is ms.

/** The joints whose motion stirs the field. */
export const TRACKED = [
  LM.nose, LM.lShoulder, LM.rShoulder, LM.lElbow, LM.rElbow, LM.lWrist, LM.rWrist,
  LM.lHip, LM.rHip, LM.lKnee, LM.rKnee, LM.lAnkle, LM.rAnkle,
] as const;
export const WRISTS = [LM.lWrist, LM.rWrist] as const;

/** Wrist positions kept per hand: the light streak behind a fist. */
export const TRAIL = 14;
/**
 * A wrist faster than this many shoulder widths per second, at its peak, sends a pulse. A jab
 * peaks above 6, a hand in guard stays under 1.5.
 */
export const PULSE_SPEED = 4;
/** A hand sends at most one pulse within this many ms. */
export const PULSE_GAP_MS = 250;
/** A pulse lives this many ms. */
export const PULSE_MS = 900;
/** A live pose older than this (ms) is gone: the demo athlete takes over again. */
export const STALE_MS = 1500;
/** Smoothing of joint velocities, 0..1 (share of the newest measurement). */
const SMOOTH = 0.5;

export interface Joint {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export interface Point {
  x: number;
  y: number;
  t: number;
}

export interface Pulse extends Point {
  /** 0: the left wrist, 1: the right. */
  hand: number;
  strength: number;
}

export class Signal {
  joints: Joint[] = [];
  trails: [Point[], Point[]] = [[], []];
  pulses: Pulse[] = [];
  /** Mean joint speed in shoulder widths per second, smoothed: how hard the athlete works. */
  energy = 0;
  private last: PoseFrame | null = null;
  private wristSpeed = [0, 0];
  private rising = [false, false];
  private pulsedAt = [-Infinity, -Infinity];

  /** Takes the newest pose at time `t` (ms); null when nobody is in view. */
  feed(frame: PoseFrame | null, t: number): void {
    this.pulses = this.pulses.filter((p) => t - p.t < PULSE_MS);
    for (const trail of this.trails) {
      while (trail.length && t - trail[0].t > PULSE_MS) trail.shift();
    }
    if (!frame) {
      this.last = null;
      this.joints = [];
      this.energy *= 0.9;
      return;
    }
    const img = frame.image;
    const prev = this.last;
    const dt = prev ? (frame.t - prev.t) / 1000 : 0;
    const width = Math.hypot(img[LM.lShoulder].x - img[LM.rShoulder].x,
      img[LM.lShoulder].y - img[LM.rShoulder].y) || 0.1;
    const joints = TRACKED.map((i, k): Joint => {
      const old = this.joints[k];
      const raw = prev && dt > 0
        ? { vx: (img[i].x - prev.image[i].x) / dt, vy: (img[i].y - prev.image[i].y) / dt }
        : { vx: 0, vy: 0 };
      return {
        x: img[i].x,
        y: img[i].y,
        vx: old ? old.vx + (raw.vx - old.vx) * SMOOTH : raw.vx,
        vy: old ? old.vy + (raw.vy - old.vy) * SMOOTH : raw.vy,
      };
    });
    this.joints = joints;
    const speed = joints.reduce((s, j) => s + Math.hypot(j.vx, j.vy), 0) / joints.length / width;
    this.energy += (speed - this.energy) * 0.1;
    WRISTS.forEach((w, h) => {
      const p = img[w];
      this.trails[h].push({ x: p.x, y: p.y, t });
      if (this.trails[h].length > TRAIL) this.trails[h].shift();
      if (!prev || dt <= 0) return;
      const v = Math.hypot(p.x - prev.image[w].x, p.y - prev.image[w].y) / dt / width;
      // A peak: the speed was climbing and now falls, from above the threshold.
      if (this.rising[h] && v < this.wristSpeed[h] && this.wristSpeed[h] >= PULSE_SPEED
        && t - this.pulsedAt[h] >= PULSE_GAP_MS) {
        this.pulses.push({ x: p.x, y: p.y, t, hand: h, strength: Math.min(1, this.wristSpeed[h]
          / (2 * PULSE_SPEED)) });
        this.pulsedAt[h] = t;
      }
      this.rising[h] = v > this.wristSpeed[h];
      this.wristSpeed[h] = v;
    });
    this.last = frame;
  }
}

/** Where the athlete stands on the canvas: a square of the shorter side, centred. */
export interface Stage {
  x: number;
  y: number;
  size: number;
}

export function stage(w: number, h: number): Stage {
  const size = Math.min(w, h) * 1.1;
  return { x: (w - size) / 2, y: (h - size) / 2, size };
}

/**
 * The field's velocity at canvas point (x, y), in canvas pixels per second: the calm drift of
 * the motion (`n` is noise in 0..1 for its direction and jitter), plus, near every moving
 * joint, a share of the joint's own velocity and a swirl around it.
 */
export function flow(x: number, y: number, joints: readonly Joint[], s: Stage, m: Motion,
  n: number, intensity: number): [number, number] {
  const dir = m.angle ?? n * Math.PI * 4;
  const shake = m.jitter * (n - 0.5) * 2;
  let vx = Math.cos(dir + shake) * m.drift * s.size;
  let vy = Math.sin(dir + shake) * m.drift * s.size;
  const reach = s.size * 0.18;
  for (const j of joints) {
    const jx = s.x + j.x * s.size;
    const jy = s.y + j.y * s.size;
    const dx = x - jx;
    const dy = y - jy;
    const fall = Math.exp(-(dx * dx + dy * dy) / (reach * reach));
    if (fall < 0.01) continue;
    const jvx = j.vx * s.size;
    const jvy = j.vy * s.size;
    const sp = Math.hypot(jvx, jvy);
    const d = Math.hypot(dx, dy) || 1;
    vx += (jvx * m.follow + (-dy / d) * sp * m.swirl) * fall * intensity;
    vy += (jvy * m.follow + (dx / d) * sp * m.swirl) * fall * intensity;
  }
  return [vx, vy];
}
