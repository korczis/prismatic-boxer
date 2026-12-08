import { LM, type PoseFrame } from '../vision/types';
import { POSE_GAP, present, torsoTilt, type Side } from './body';
import { angleDeg, dist, mid, sub } from './geometry';
import { leg } from './lunges';
import { PLANK_TILT } from './pushups';
import { LEG_VISIBILITY } from './squats';

export type HighKneeFault = 'kneesLow' | 'leanBack';

export type HighKneeEvent =
  | { type: 'rep'; t: number; side: Side; durationMs: number }
  | { type: 'fault'; t: number; fault: HighKneeFault };

export interface HighKneeSnapshot {
  /** Knees raised, both legs together. */
  reps: number;
  left: number;
  right: number;
  /** Alternating lifts that stayed under HIGH_KNEE_UP. */
  partials: number;
  /** The leg in the air, null while both are down. */
  raised: Side | null;
  /** Thigh lift of each leg, degrees from hanging down (0) to level with the hip (90). */
  lift: Record<Side, number | null>;
  /** Knees per minute over the last few. */
  perMinute: number | null;
  faults: Record<HighKneeFault, number>;
  lastRepMs: number | null;
}

/** Thigh lift at or above which the knee is high: nearly level with the hip. */
export const HIGH_KNEE_UP = 75; // degrees
/** Thigh lift past which a high knee was attempted; walking and footwork stay under it. */
export const HIGH_KNEE_HALF = 50; // degrees
/** Thigh lift at or below which the leg is down again. */
export const HIGH_KNEE_DOWN = 35; // degrees
/** Knee angle the other leg keeps while it carries the body: in a lunge or a squat it bends. */
export const HIGH_KNEE_SUPPORT = 140; // degrees
/** How far the raised foot must be off the floor, as a share of the shin: a lunge's stays on it. */
export const HIGH_KNEE_FOOT = 0.4;
/** The longest time (ms) between one knee coming down and the other: slower is a step or a kick. */
export const HIGH_KNEE_PAIR = 1200;
/** Lean of the torso away from the raised knee (degrees) above which the athlete leans back. */
export const HIGH_KNEE_LEAN = 20;
/** How much of the raised thigh's way forward must lie across the picture for the lean to be
 *  judged: face on it would be read from depth, which the pose model guesses worst. */
export const HIGH_KNEE_SIDE_ON = 0.6; // share

/** The high-knee analyser's thresholds: the constants above, or a laboratory's own values. */
export const HIGH_KNEE_TUNING = { HIGH_KNEE_UP, HIGH_KNEE_HALF, HIGH_KNEE_DOWN, HIGH_KNEE_SUPPORT };
export type HighKneeTuning = typeof HIGH_KNEE_TUNING;

const SIDES = ['left', 'right'] as const;
const other = (s: Side): Side => (s === 'left' ? 'right' : 'left');

/** One thigh's lift in progress: its start, its highest point and the lean at it. */
interface Lift { from: number; peak: number; back: number }
/** A finished lift, kept until the other leg answers it. */
interface Done { side: Side; t: number; ms: number; high: boolean; counted: boolean }

/** How far the torso leans away from the raised knee, degrees; 0 where it cannot be judged. */
function leanBack(f: PoseFrame, side: Side): number {
  const w = f.world;
  const { hip, knee } = leg(f, side);
  const ahead = { x: knee.x - hip.x, z: knee.z - hip.z };
  const far = Math.hypot(ahead.x, ahead.z);
  if (far === 0 || Math.abs(ahead.x) / far < HIGH_KNEE_SIDE_ON) return 0;
  const torso = sub(mid(w[LM.lShoulder], w[LM.rShoulder]), mid(w[LM.lHip], w[LM.rHip]));
  return (Math.atan2(-torso.x * Math.sign(ahead.x), -torso.y) * 180) / Math.PI;
}

/**
 * Counts high knees: one for every knee raised to about hip height and put down, as long as the
 * legs take turns. The first knee waits for the other leg's and is then counted with it, so one
 * kick, one step over something or a knee held up counts nothing. A lift is judged only while the
 * other leg stands straight and the raised foot is off the floor: a lunge, a squat and a jumping
 * jack fail that. Alternating lifts that stay low are not counted, and say so.
 */
export class HighKneeAnalyzer {
  constructor(readonly tuning: HighKneeTuning = HIGH_KNEE_TUNING) {}

  private lifts: Record<Side, Lift | null> = { left: null, right: null };
  private now: Record<Side, number | null> = { left: null, right: null };
  private last: Done | null = null;
  private reps: Record<Side, number> = { left: 0, right: 0 };
  private partials = 0;
  private faults: Record<HighKneeFault, number> = { kneesLow: 0, leanBack: 0 };
  private times: number[] = [];
  private lastT = -Infinity;
  private lastRepMs: number | null = null;

  update(f: PoseFrame | null): HighKneeEvent[] {
    if (!present(f) || torsoTilt(f) >= PLANK_TILT) {
      this.lose();
      return [];
    }
    // A joint lost for a picture or two does not end the lift; a longer gap does.
    if (f.t - this.lastT > POSE_GAP) this.lose();
    const legs = { left: leg(f, 'left'), right: leg(f, 'right') };
    if (Math.min(legs.left.visibility, legs.right.visibility) < LEG_VISIBILITY) return [];
    this.lastT = f.t;
    const events: HighKneeEvent[] = [];
    for (const side of SIDES) {
      const l = legs[side];
      const stands = legs[other(side)];
      const lift = angleDeg({ ...l.hip, y: l.hip.y + 1 }, l.hip, l.knee);
      this.now[side] = lift;
      if (lift <= this.tuning.HIGH_KNEE_DOWN) {
        const done = this.lifts[side];
        this.lifts[side] = null;
        if (done && done.peak >= this.tuning.HIGH_KNEE_HALF) this.finish(events, f.t, side, done);
        continue;
      }
      const mine = (this.lifts[side] ??= { from: f.t, peak: 0, back: 0 });
      const airborne = stands.ankle.y - l.ankle.y >= HIGH_KNEE_FOOT * dist(l.knee, l.ankle);
      if (airborne && stands.angle >= this.tuning.HIGH_KNEE_SUPPORT && lift > mine.peak) {
        mine.peak = lift;
        mine.back = leanBack(f, side);
      }
    }
    return events;
  }

  /** A leg is down again after a real lift: count it once the legs have taken turns. */
  private finish(events: HighKneeEvent[], t: number, side: Side, lift: Lift): void {
    const before = this.last;
    const high = lift.peak >= this.tuning.HIGH_KNEE_UP;
    const now: Done = { side, t, ms: t - lift.from, high, counted: false };
    this.last = now;
    if (!before || before.side === side || t - before.t > HIGH_KNEE_PAIR) return;
    if (!high) {
      this.partials++;
      this.fault(events, t, 'kneesLow');
      return;
    }
    if (before.high && !before.counted) this.count(events, t, before);
    this.count(events, t, now);
    if (lift.back >= HIGH_KNEE_LEAN) this.fault(events, t, 'leanBack');
  }

  private count(events: HighKneeEvent[], t: number, d: Done): void {
    d.counted = true;
    this.reps[d.side]++;
    this.lastRepMs = d.ms;
    this.times.push(d.t);
    if (this.times.length > 9) this.times.shift();
    events.push({ type: 'rep', t, side: d.side, durationMs: d.ms });
  }

  private fault(events: HighKneeEvent[], t: number, fault: HighKneeFault): void {
    this.faults[fault]++;
    events.push({ type: 'fault', t, fault });
  }

  /** The body is lost: the lifts in progress are forgotten, and the next knee waits for a pair. */
  private lose(): void {
    this.lifts = { left: null, right: null };
    this.now = { left: null, right: null };
    this.last = null;
  }

  snapshot(): HighKneeSnapshot {
    const n = this.times.length;
    const up = SIDES.filter((s) => (this.lifts[s]?.peak ?? 0) >= this.tuning.HIGH_KNEE_HALF);
    return {
      reps: this.reps.left + this.reps.right,
      ...this.reps,
      partials: this.partials,
      raised: up[0] ?? null,
      lift: { ...this.now },
      perMinute: n >= 2
        ? Math.round((60000 * (n - 1)) / (this.times[n - 1] - this.times[0])) : null,
      faults: { ...this.faults },
      lastRepMs: this.lastRepMs,
    };
  }
}
