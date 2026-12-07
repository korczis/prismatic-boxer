import type { PoseFrame } from '../vision/types';
import { arm, bestSide, present, torsoTilt } from './body';
import { Ema } from './geometry';
import { bodyLine, PLANK_TILT } from './pushups';

export type PlankFault = 'plankSag' | 'plankPike';

export type PlankEvent =
  /** One more whole second held with the body in line. */
  | { type: 'second'; t: number; heldMs: number }
  | { type: 'fault'; t: number; fault: PlankFault };

export interface PlankSnapshot {
  /** Time held with the body in line, ms; it grows only while the line holds. */
  heldMs: number;
  /** The longest unbroken hold, ms. */
  bestMs: number;
  /** Whether the line holds in the last picture. */
  holding: boolean;
  /** Shoulder-hip-ankle angle, degrees, null when not judged. */
  bodyLine: number | null;
  /** Lying with the elbows still over the last PLANK_STILL_MS: a hold, not push-ups. */
  still: boolean;
  /** Lying with the elbows bending and straightening: push-ups, not a hold. */
  moving: boolean;
  faults: Record<PlankFault, number>;
}

/** Shoulder-hip-ankle angle (degrees) under which the plank is no longer a straight line. */
export const PLANK_LINE = 160;
/** How long (ms) the line may be broken before it is a fault: a wobble is not a sag. */
export const PLANK_GRACE = 600;
/** The most (ms) one gap between pictures credits: a stalled camera does not hold a plank. */
export const PLANK_GAP = 250;
/** The window (ms) over which the elbows must stay still for a hold, and move for push-ups. */
export const PLANK_STILL_MS = 2500;
/** Elbow angle range (degrees) within the window above which the arms move: push-ups. */
export const PLANK_STILL_RANGE = 15;

/** The plank analyser's thresholds: the constants above, or a laboratory's own values. */
export const PLANK_TUNING = {
  PLANK_LINE, PLANK_GRACE,
};
export type PlankTuning = typeof PLANK_TUNING;

/**
 * Times a plank: lying (torso tilt at least PLANK_TILT), the time accumulates only while the
 * shoulder-hip-ankle line holds at PLANK_LINE or straighter. A line broken for longer than
 * PLANK_GRACE is a fault, named once per break: sagging hips below the line, piked hips above
 * it. The elbow angle tells a hold from push-ups: still over PLANK_STILL_MS is a plank, on the
 * forearms or on straight arms alike; bending is push-ups.
 */
export class PlankAnalyzer {
  constructor(readonly tuning: PlankTuning = PLANK_TUNING) {}

  private elbow = new Ema(0.5);
  private elbows: Array<{ t: number; a: number }> = [];
  private since: number | null = null;
  private prevT: number | null = null;
  private heldMs = 0;
  private runMs = 0;
  private bestMs = 0;
  private holding = false;
  private line: number | null = null;
  private brokenSince: number | null = null;
  private named = false;
  private faults: Record<PlankFault, number> = { plankSag: 0, plankPike: 0 };

  update(f: PoseFrame | null): PlankEvent[] {
    const {
      PLANK_LINE, PLANK_GRACE,
    } = this.tuning;
    if (!present(f) || torsoTilt(f) < PLANK_TILT) {
      this.lose();
      return [];
    }
    const t = f.t;
    this.since ??= t;
    const a = this.elbow.next(arm(f, bestSide(f)).elbowAngle);
    this.elbows.push({ t, a });
    while (this.elbows[0].t < t - PLANK_STILL_MS) this.elbows.shift();

    const events: PlankEvent[] = [];
    const line = bodyLine(f);
    this.line = line?.angle ?? null;
    const dt = this.prevT === null ? 0 : Math.min(PLANK_GAP, Math.max(0, t - this.prevT));
    this.prevT = t;
    if (!line) {
      this.holding = false;
      return events;
    }
    if (line.angle >= PLANK_LINE) {
      const before = Math.floor(this.heldMs / 1000);
      this.heldMs += dt;
      this.runMs += dt;
      this.bestMs = Math.max(this.bestMs, this.runMs);
      this.holding = true;
      this.brokenSince = null;
      this.named = false;
      if (Math.floor(this.heldMs / 1000) > before) {
        events.push({ type: 'second', t, heldMs: this.heldMs });
      }
      return events;
    }
    this.holding = false;
    this.runMs = 0;
    this.brokenSince ??= t;
    if (!this.named && t - this.brokenSince >= PLANK_GRACE) {
      this.named = true;
      const fault: PlankFault = line.sign > 0 ? 'plankSag' : 'plankPike';
      this.faults[fault]++;
      events.push({ type: 'fault', t, fault });
    }
    return events;
  }

  /** Not lying, or nobody seen: the hold stops and no gap is credited. */
  private lose(): void {
    this.elbow.reset();
    this.elbows = [];
    this.since = null;
    this.prevT = null;
    this.runMs = 0;
    this.holding = false;
    this.line = null;
    this.brokenSince = null;
    this.named = false;
  }

  snapshot(): PlankSnapshot {
    const as = this.elbows.map((e) => e.a);
    const range = as.length ? Math.max(...as) - Math.min(...as) : 0;
    const last = this.elbows[this.elbows.length - 1]?.t ?? 0;
    const lying = this.since !== null;
    return {
      heldMs: this.heldMs,
      bestMs: this.bestMs,
      holding: this.holding,
      bodyLine: this.line,
      still: lying && range <= PLANK_STILL_RANGE && last - this.since! >= PLANK_STILL_MS,
      moving: lying && range > PLANK_STILL_RANGE,
      faults: { ...this.faults },
    };
  }
}
