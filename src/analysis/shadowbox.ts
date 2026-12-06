import { LM, type PoseFrame } from '../vision/types';
import { arm, present, torsoTilt, type Side } from './body';
import { UPRIGHT_TILT } from './armCircles';
import { dist } from './geometry';

export type PunchKind = 'straight' | 'hook' | 'uppercut';
export type ShadowboxFault = 'guardDown' | 'bentPunch';

export type ShadowboxEvent =
  | { type: 'punch'; t: number; hand: Side; kind: PunchKind }
  | { type: 'fault'; t: number; fault: ShadowboxFault };

export interface ShadowboxSnapshot {
  punches: number;
  byHand: Record<Side, number>;
  byKind: Record<PunchKind, number>;
  /** Punches per minute over the last ten punches. */
  ppm: number | null;
  /** Share of the time between punches spent with both hands up, 0..1. */
  guard: number | null;
  guardUp: boolean;
  faults: Record<ShadowboxFault, number>;
}

/** Reach (share of arm length) of a retracted hand and of a thrown straight punch. */
export const RETRACTED = 0.6;
export const EXTENDED = 0.85;
/** Elbow angle a straight punch must open to. */
export const STRAIGHT_ELBOW = 150;
/** Distance (m) the wrist must travel within PUNCH_WINDOW for a hook or an uppercut. */
export const SWING = 0.25;
export const PUNCH_WINDOW = 350;
/** Pause after a punch before the same hand can throw again (ms). */
export const REFRACTORY = 300;
/** How long a dropped guard may last before it is a fault (ms). */
export const GUARD_GRACE = 1500;

interface HandState {
  retractedAt: number | null;
  last: number;
  trail: Array<{ t: number; x: number; y: number; reach: number }>;
  /** The straightest the arm got during the current extension, judged when it turns back. */
  peak: { reach: number; elbow: number; level: boolean } | null;
  reach: number;
}

/** Recognises straight punches, hooks and uppercuts per hand, and watches the guard. */
export class ShadowboxAnalyzer {
  private hands: Record<Side, HandState> = {
    left: { retractedAt: null, last: -Infinity, trail: [], peak: null, reach: 0 },
    right: { retractedAt: null, last: -Infinity, trail: [], peak: null, reach: 0 },
  };
  private byHand: Record<Side, number> = { left: 0, right: 0 };
  private byKind: Record<PunchKind, number> = { straight: 0, hook: 0, uppercut: 0 };
  private times: number[] = [];
  private faults: Record<ShadowboxFault, number> = { guardDown: 0, bentPunch: 0 };
  private guardUpMs = 0;
  private idleMs = 0;
  private guardUp = false;
  private downSince: number | null = null;
  private faulted = false;
  private prevT: number | null = null;

  update(f: PoseFrame | null): ShadowboxEvent[] {
    if (!present(f) || torsoTilt(f) > UPRIGHT_TILT) {
      // Nobody boxing: forget half-thrown punches, so getting up is never a punch.
      this.prevT = null;
      for (const h of Object.values(this.hands)) {
        h.retractedAt = null;
        h.trail = [];
        h.peak = null;
      }
      return [];
    }
    const events: ShadowboxEvent[] = [];
    for (const side of ['left', 'right'] as const) events.push(...this.hand(f, side));
    events.push(...this.guard(f));
    this.prevT = f.t;
    return events;
  }

  private hand(f: PoseFrame, side: Side): ShadowboxEvent[] {
    const a = arm(f, side);
    if (a.visibility < 0.5) return [];
    const h = this.hands[side];
    const reach = dist(a.wrist, a.shoulder) / (a.length || 1);
    h.reach = reach;
    h.trail.push({ t: f.t, x: a.wrist.x, y: a.wrist.y, reach });
    while (h.trail.length && f.t - h.trail[0].t > PUNCH_WINDOW) h.trail.shift();
    if (reach < RETRACTED) h.retractedAt = f.t;
    if (f.t - h.last < REFRACTORY || h.retractedAt === null) return [];

    // A straight punch is judged at full extension: once the fist starts coming back.
    // Dropping the hands also straightens the arm: a punch travels out level with the shoulder.
    const level = Math.abs(a.wrist.y - a.shoulder.y) < 0.25;
    if (reach >= EXTENDED && f.t - h.retractedAt <= PUNCH_WINDOW + 150) {
      if (!h.peak || reach >= h.peak.reach) {
        h.peak = { reach, elbow: Math.max(a.elbowAngle, h.peak?.elbow ?? 0), level };
        return [];
      }
    }
    if (h.peak) {
      const { elbow, level: thrown } = h.peak;
      h.peak = null;
      if (!thrown) return [];
      if (elbow >= STRAIGHT_ELBOW) return this.count(f.t, side, 'straight', []);
      this.faults.bentPunch++;
      return this.count(f.t, side, 'straight', [{ type: 'fault', t: f.t, fault: 'bentPunch' }]);
    }

    const first = h.trail[0];
    // A hook sweeps the fist in towards the body's midline; winding up outwards is not one.
    const cx = (f.world[LM.lShoulder].x + f.world[LM.rShoulder].x) / 2;
    const inward = Math.abs(first.x - cx) - Math.abs(a.wrist.x - cx);
    const rise = first.y - a.wrist.y;
    const shoulderLevel = Math.abs(a.wrist.y - a.shoulder.y) < 0.15;
    // Hooks and uppercuts start from a bent arm near the body; raising the guard from hanging
    // arms rises just as fast, but from a straight arm.
    const bent = a.elbowAngle > 50 && a.elbowAngle < 130 && first.reach < 0.8;
    if (bent && rise >= SWING && a.wrist.y <= a.shoulder.y + 0.05) {
      return this.count(f.t, side, 'uppercut', []);
    }
    if (bent && shoulderLevel && inward >= SWING) return this.count(f.t, side, 'hook', []);
    return [];
  }

  private count(t: number, side: Side, kind: PunchKind, extra: ShadowboxEvent[]): ShadowboxEvent[] {
    const h = this.hands[side];
    h.last = t;
    h.retractedAt = null;
    h.trail = [];
    this.byHand[side]++;
    this.byKind[kind]++;
    this.times.push(t);
    if (this.times.length > 10) this.times.shift();
    return [{ type: 'punch', t, hand: side, kind }, ...extra];
  }

  private guard(f: PoseFrame): ShadowboxEvent[] {
    const w = f.world;
    // The guard is judged only between punches: both fists home, none thrown in the last 300 ms.
    const { left, right } = this.hands;
    const punching = Math.max(left.last, right.last) > f.t - 300
      || left.reach >= RETRACTED || right.reach >= RETRACTED;
    const chin = w[LM.nose].y + 0.12;
    const up = (wrist: number, shoulder: number) =>
      w[wrist].y <= chin + 0.05 && dist(w[wrist], w[shoulder]) < 0.45;
    this.guardUp = up(LM.lWrist, LM.lShoulder) && up(LM.rWrist, LM.rShoulder);
    const dt = this.prevT === null ? 0 : f.t - this.prevT;
    if (punching) return [];
    this.idleMs += dt;
    if (this.guardUp) {
      this.guardUpMs += dt;
      this.downSince = null;
      this.faulted = false;
      return [];
    }
    this.downSince ??= f.t;
    if (!this.faulted && f.t - this.downSince >= GUARD_GRACE) {
      this.faulted = true;
      this.faults.guardDown++;
      return [{ type: 'fault', t: f.t, fault: 'guardDown' }];
    }
    return [];
  }

  snapshot(): ShadowboxSnapshot {
    const n = this.times.length;
    return {
      punches: this.byHand.left + this.byHand.right,
      byHand: { ...this.byHand },
      byKind: { ...this.byKind },
      ppm: n >= 2 ? Math.round((60000 * (n - 1)) / (this.times[n - 1] - this.times[0])) : null,
      guard: this.idleMs > 0 ? this.guardUpMs / this.idleMs : null,
      guardUp: this.guardUp,
      faults: { ...this.faults },
    };
  }
}
