import { LM, type PoseFrame } from '../vision/types';
import { arm, POSE_GAP, present, torsoTilt } from './body';
import { angleDeg, dist, dot, sub, unit, visibility } from './geometry';
import { LEG_VISIBILITY } from './squats';
import { PLANK_TILT } from './pushups';

export type JackFault = 'armsLow' | 'feetNarrow';

export type JackEvent =
  | { type: 'rep'; t: number; durationMs: number }
  | { type: 'fault'; t: number; fault: JackFault };

export interface JackSnapshot {
  reps: number;
  partials: number;
  phase: 'in' | 'out' | 'unknown';
  /** Arm elevation, degrees from hanging down (0) to straight up (180); the lower arm. */
  arms: number | null;
  /** Ankles apart across the body, in hip widths. */
  feet: number | null;
  /** Jumping jacks per minute over the last few. */
  perMinute: number | null;
  faults: Record<JackFault, number>;
  lastRepMs: number | null;
}

/** Arm elevation (degrees from hanging) at or above which the arms are up: hands over the head. */
export const JACK_ARMS_UP = 140; // degrees
/** Arm elevation at or below which the arms are down again, by the sides. */
export const JACK_ARMS_DOWN = 50; // degrees
/** Arm elevation past which a jack was attempted, even when the arms never got up. */
export const JACK_ARMS_HALF = 90; // degrees
/** Ankles apart, in hip widths, at or above which the feet are out. */
export const JACK_FEET_OPEN = 2; // hip widths
/** Ankles apart, in hip widths, at or below which the feet are together. */
export const JACK_FEET_CLOSED = 1.5; // hip widths

/** The longest jack (ms), closed to closed: arms and feet open and close together. Feet that stay
 *  apart for longer are a stance (boxing, arm circles), not a jack. */
export const JACK_MAX_MS = 2500;

/** Arm elevation from hanging down, degrees; the lower of the arms seen, null when none is. */
export function armElevation(f: PoseFrame): number | null {
  const down = { x: 0, y: 1, z: 0 };
  const seen = (['left', 'right'] as const).map((s) => arm(f, s))
    .filter((a) => a.visibility >= 0.5);
  if (seen.length === 0) return null;
  return Math.min(...seen.map((a) => angleDeg(
    { x: a.shoulder.x + down.x, y: a.shoulder.y + down.y, z: a.shoulder.z + down.z },
    a.shoulder, a.wrist)));
}

/** Ankles apart across the body (along the hip line), in hip widths; null without legs. */
export function feetApart(f: PoseFrame): number | null {
  const w = f.world;
  const ids = [LM.lHip, LM.rHip, LM.lAnkle, LM.rAnkle];
  if (Math.min(...ids.map((i) => visibility(w[i]))) < LEG_VISIBILITY) return null;
  const hips = dist(w[LM.lHip], w[LM.rHip]);
  if (hips === 0) return null;
  const across = unit(sub(w[LM.rHip], w[LM.lHip]));
  return Math.abs(dot(sub(w[LM.rAnkle], w[LM.lAnkle]), across)) / hips;
}

/** The jumping-jack analyser's thresholds: the constants above, or a laboratory's own values. */
export const JACK_TUNING = {
  JACK_ARMS_UP, JACK_ARMS_HALF, JACK_ARMS_DOWN, JACK_FEET_OPEN, JACK_FEET_CLOSED,
};
export type JackTuning = typeof JACK_TUNING;

/**
 * Counts jumping jacks: arms up over the head with the feet apart, then arms down with the feet
 * together is one. A jack whose arms rose past JACK_ARMS_HALF while the feet left the closed
 * stance, but that never reached both ends at once, is incomplete: not counted, and it names what
 * was missing (the arms, the feet, or both). Arms raised with the feet together (arm circles,
 * a stretch) are no attempt at a jack, and neither is anything slower than JACK_MAX_MS.
 */
export class JumpingJackAnalyzer {
  constructor(readonly tuning: JackTuning = JACK_TUNING) {}

  private phase: 'in' | 'out' | 'unknown' = 'unknown';
  private reps = 0;
  private partials = 0;
  private faults: Record<JackFault, number> = { armsLow: 0, feetNarrow: 0 };
  private maxArms = 0;
  private maxFeet = 0;
  private arms: number | null = null;
  private feet: number | null = null;
  private times: number[] = [];
  private repStart = 0;
  private lastT = -Infinity;
  private lastRepMs: number | null = null;

  update(f: PoseFrame | null): JackEvent[] {
    const {
      JACK_ARMS_UP, JACK_ARMS_HALF, JACK_ARMS_DOWN, JACK_FEET_OPEN, JACK_FEET_CLOSED,
    } = this.tuning;
    if (!present(f) || torsoTilt(f) >= PLANK_TILT) {
      this.lose();
      return [];
    }
    const arms = armElevation(f);
    const feet = feetApart(f);
    // A joint lost for a picture or two does not end the jack; a longer gap does.
    if (f.t - this.lastT > POSE_GAP) this.lose();
    if (arms === null || feet === null) return [];
    this.lastT = f.t;
    this.arms = arms;
    this.feet = feet;
    const closed = arms <= JACK_ARMS_DOWN && feet <= JACK_FEET_CLOSED;
    const events: JackEvent[] = [];
    if (f.t - this.repStart > JACK_MAX_MS) this.phase = 'unknown';
    if (this.phase === 'unknown') {
      if (closed) this.start(f.t);
      return events;
    }
    this.maxArms = Math.max(this.maxArms, arms);
    this.maxFeet = Math.max(this.maxFeet, feet);
    if (this.phase === 'in' && arms >= JACK_ARMS_UP && feet >= JACK_FEET_OPEN) this.phase = 'out';
    if (!closed) return events;
    if (this.phase === 'out') {
      this.reps++;
      this.lastRepMs = f.t - this.repStart;
      this.times.push(f.t);
      if (this.times.length > 5) this.times.shift();
      events.push({ type: 'rep', t: f.t, durationMs: this.lastRepMs });
    } else if (this.maxArms >= JACK_ARMS_HALF && this.maxFeet > JACK_FEET_CLOSED) {
      this.partials++;
      if (this.maxArms < JACK_ARMS_UP) this.fault(events, f.t, 'armsLow');
      if (this.maxFeet < JACK_FEET_OPEN) this.fault(events, f.t, 'feetNarrow');
    }
    this.start(f.t);
    return events;
  }

  private fault(events: JackEvent[], t: number, fault: JackFault): void {
    this.faults[fault]++;
    events.push({ type: 'fault', t, fault });
  }

  private start(t: number): void {
    this.phase = 'in';
    this.maxArms = 0;
    this.maxFeet = 0;
    this.repStart = t;
  }

  /** The body is lost: the jack in progress is forgotten, the next starts from closed. */
  private lose(): void {
    this.phase = 'unknown';
    this.arms = null;
    this.feet = null;
  }

  snapshot(): JackSnapshot {
    const n = this.times.length;
    return {
      reps: this.reps,
      partials: this.partials,
      phase: this.phase,
      arms: this.arms,
      feet: this.feet,
      perMinute: n >= 2
        ? Math.round((60000 * (n - 1)) / (this.times[n - 1] - this.times[0])) : null,
      faults: { ...this.faults },
      lastRepMs: this.lastRepMs,
    };
  }
}
