import { LM, type Landmark, type PoseFrame } from '../vision/types';
import { present, torsoTilt, type Side } from './body';
import { angleDeg, dist, dot, Ema, mid, norm, scale, sub, unit, visibility, type Vec } from
  './geometry';
import { PLANK_TILT } from './pushups';
import { LEG_VISIBILITY } from './squats';

export type LungeFault = 'lungeShallow' | 'kneeForward' | 'kneeValgus' | 'torsoLean';

export type LungeEvent =
  | { type: 'rep'; t: number; side: Side; depth: number; durationMs: number }
  | { type: 'fault'; t: number; fault: LungeFault };

export interface LungeSnapshot {
  reps: number;
  /** Reps by the front leg. */
  left: number;
  right: number;
  partials: number;
  phase: 'up' | 'down' | 'unknown';
  /** The front leg of the lunge in progress, null while standing. */
  front: Side | null;
  /** Smoothed knee angles, degrees, 180 = straight. */
  kneeAngles: Record<Side, number | null>;
  faults: Record<LungeFault, number>;
  lastRepMs: number | null;
}

/** Knee angle above which both legs count as straight: standing between lunges. */
export const LUNGE_UP = 160;
/** Front knee angle at or below which the lunge is deep enough (about a right angle). */
export const LUNGE_DOWN = 105;
/** A descent that bent the front knee past this but not to LUNGE_DOWN is a shallow lunge. */
export const LUNGE_SHALLOW = 135;
/** Rear knee height above the floor, as a share of its shin, at or below which it is down. */
export const LUNGE_KNEE_DROP = 0.5;
/**
 * How far one foot must be ahead of the other, across the hip line, as a share of the shin: the
 * split stance that makes a knee bend a lunge. In a squat, however wide, the feet stay level.
 */
export const LUNGE_SPLIT = 0.7;
/** How far the front knee may travel ahead of its ankle, as a share of the shin. */
export const LUNGE_KNEE_AHEAD = 0.3;
/** How far the front knee may cave inside the hip-ankle line, as a share of the thigh. */
export const LUNGE_VALGUS = 0.15;
/** Forward lean of the torso from vertical (degrees) above which the lunge leans. */
export const LUNGE_LEAN = 25;

interface Leg {
  side: Side;
  hip: Landmark;
  knee: Landmark;
  ankle: Landmark;
  angle: number;
  visibility: number;
}

/** One leg in world coordinates: hip, knee, ankle and the knee angle. */
export function leg(f: PoseFrame, side: Side): Leg {
  const w = f.world;
  const [hip, knee, ankle] = side === 'left'
    ? [w[LM.lHip], w[LM.lKnee], w[LM.lAnkle]]
    : [w[LM.rHip], w[LM.rKnee], w[LM.rAnkle]];
  return {
    side,
    hip,
    knee,
    ankle,
    angle: angleDeg(hip, knee, ankle),
    visibility: Math.min(visibility(hip), visibility(knee), visibility(ankle)),
  };
}

const flat = (v: Vec): Vec => ({ x: v.x, y: 0, z: v.z });

/**
 * What one picture of a lunge shows: which leg is in front (the other knee is the lower one),
 * the front knee angle, how near the floor the rear knee is, and the form measures.
 */
export function lungeShape(f: PoseFrame): {
  front: Leg;
  rear: Leg;
  /** Rear knee height above the floor (the lower ankle), as a share of its shin. */
  drop: number;
  /** One ankle ahead of the other, perpendicular to the hip line, as a share of the shin. */
  split: number;
  /** Front knee ahead of its ankle along the stride, as a share of the shin. */
  ahead: number;
  /** Front knee inside its hip-ankle line, as a share of the thigh (negative: outside). */
  valgus: number;
  /** Torso lean from vertical, degrees. */
  lean: number;
} {
  const l = leg(f, 'left');
  const r = leg(f, 'right');
  // y grows downwards: the rear knee is the lower one, near the floor.
  const [rear, front] = l.knee.y >= r.knee.y ? [l, r] : [r, l];
  const floor = Math.max(l.ankle.y, r.ankle.y);
  const drop = (floor - rear.knee.y) / (dist(rear.knee, rear.ankle) || 1);
  const step = flat(sub(front.ankle, rear.ankle));
  const stride = unit(step);
  const hips = unit(flat(sub(r.hip, l.hip)));
  const split = norm(sub(step, scale(hips, dot(step, hips))))
    / (dist(front.knee, front.ankle) || 1);
  const ahead = dot(sub(front.knee, front.ankle), stride) / (dist(front.knee, front.ankle) || 1);
  // Out is along the hip line, away from the body on the front leg's own side.
  const across = unit(sub(r.hip, l.hip));
  const out = front.side === 'left' ? scale(across, -1) : across;
  const p = sub(front.knee, front.hip);
  const d = unit(sub(front.ankle, front.hip));
  const q = sub(p, scale(d, dot(p, d)));
  const valgus = -dot(q, out) / (dist(front.hip, front.knee) || 1);
  const w = f.world;
  const torso = sub(mid(w[LM.lShoulder], w[LM.rShoulder]), mid(w[LM.lHip], w[LM.rHip]));
  const lean = (Math.acos(Math.min(1, Math.max(-1, -torso.y / (norm(torso) || 1)))) * 180)
    / Math.PI;
  return { front, rear, drop, split, ahead, valgus, lean };
}

/** The lunge analyser's thresholds: the constants above, or a laboratory's own values. */
export const LUNGE_TUNING = {
  LUNGE_UP, LUNGE_SHALLOW, LUNGE_DOWN, LUNGE_KNEE_DROP, LUNGE_SPLIT, LUNGE_KNEE_AHEAD,
  LUNGE_VALGUS, LUNGE_LEAN,
};
export type LungeTuning = typeof LUNGE_TUNING;

/**
 * Counts lunges from the knee angles. Standing, both knees are straight; a lunge bends the
 * front knee to about a right angle and lowers the rear knee towards the floor, and it counts
 * when both legs straighten again. The front leg of each rep is the side it counts for; the
 * knee's travel past the ankle, its caving in and the torso's lean are judged at the bottom,
 * while the front knee is at LUNGE_DOWN or deeper.
 */
export class LungeAnalyzer {
  constructor(readonly tuning: LungeTuning = LUNGE_TUNING) {}

  private knees: Record<Side, Ema> = { left: new Ema(0.5), right: new Ema(0.5) };
  private phase: 'up' | 'down' | 'unknown' = 'unknown';
  private reps = 0;
  private bySide: Record<Side, number> = { left: 0, right: 0 };
  private partials = 0;
  private faults: Record<LungeFault, number> = {
    lungeShallow: 0, kneeForward: 0, kneeValgus: 0, torsoLean: 0,
  };
  private front: Side | null = null;
  private minFront = 180;
  private maxSplit = 0;
  private worst = { ahead: -Infinity, valgus: -Infinity, lean: 0 };
  private repStart = 0;
  private lastRepMs: number | null = null;

  update(f: PoseFrame | null): LungeEvent[] {
    const {
      LUNGE_UP, LUNGE_SHALLOW, LUNGE_DOWN, LUNGE_KNEE_DROP, LUNGE_SPLIT, LUNGE_KNEE_AHEAD,
      LUNGE_VALGUS, LUNGE_LEAN,
    } = this.tuning;
    if (!present(f) || torsoTilt(f) >= PLANK_TILT) {
      this.lose();
      return [];
    }
    const l = leg(f, 'left');
    const r = leg(f, 'right');
    if (Math.min(l.visibility, r.visibility) < LEG_VISIBILITY) {
      this.lose();
      return [];
    }
    const k = { left: this.knees.left.next(l.angle), right: this.knees.right.next(r.angle) };
    const events: LungeEvent[] = [];
    const straight = k.left >= LUNGE_UP && k.right >= LUNGE_UP;
    if (this.phase === 'unknown') {
      if (straight) this.start(f.t);
      return events;
    }
    const shape = lungeShape(f);
    const frontKnee = k[shape.front.side];
    this.minFront = Math.min(this.minFront, frontKnee);
    this.maxSplit = Math.max(this.maxSplit, shape.split);
    if (this.phase === 'up' && frontKnee <= LUNGE_DOWN && shape.drop <= LUNGE_KNEE_DROP
      && shape.split >= LUNGE_SPLIT) {
      this.phase = 'down';
      this.front = shape.front.side;
    }
    // Form is judged at the bottom only: early in the step the stride is short and the knee
    // always sits ahead of the ankle.
    if (this.phase === 'down' && frontKnee <= LUNGE_DOWN) {
      this.worst.ahead = Math.max(this.worst.ahead, shape.ahead);
      this.worst.valgus = Math.max(this.worst.valgus, shape.valgus);
      this.worst.lean = Math.max(this.worst.lean, shape.lean);
    }
    if (!straight) return events;
    if (this.phase === 'down') {
      const side = this.front!;
      this.reps++;
      this.bySide[side]++;
      this.lastRepMs = f.t - this.repStart;
      events.push({ type: 'rep', t: f.t, side, depth: Math.round(this.minFront),
        durationMs: this.lastRepMs });
      const judged: Array<[LungeFault, boolean]> = [
        ['kneeForward', this.worst.ahead > LUNGE_KNEE_AHEAD],
        ['kneeValgus', this.worst.valgus > LUNGE_VALGUS],
        ['torsoLean', this.worst.lean > LUNGE_LEAN],
      ];
      for (const [fault, bad] of judged) if (bad) this.fault(events, f.t, fault);
    } else if (this.minFront <= LUNGE_SHALLOW && this.maxSplit >= LUNGE_SPLIT) {
      this.partials++;
      this.fault(events, f.t, 'lungeShallow');
    }
    this.start(f.t);
    return events;
  }

  private fault(events: LungeEvent[], t: number, fault: LungeFault): void {
    this.faults[fault]++;
    events.push({ type: 'fault', t, fault });
  }

  /** Standing: a new lunge may begin. */
  private start(t: number): void {
    this.phase = 'up';
    this.front = null;
    this.minFront = 180;
    this.maxSplit = 0;
    this.worst = { ahead: -Infinity, valgus: -Infinity, lean: 0 };
    this.repStart = t;
  }

  /** The legs are lost: a lunge half seen is never counted, the next one starts standing. */
  private lose(): void {
    this.phase = 'unknown';
    this.front = null;
    this.knees.left.reset();
    this.knees.right.reset();
  }

  snapshot(): LungeSnapshot {
    return {
      reps: this.reps,
      left: this.bySide.left,
      right: this.bySide.right,
      partials: this.partials,
      phase: this.phase,
      front: this.front,
      kneeAngles: { left: this.knees.left.value, right: this.knees.right.value },
      faults: { ...this.faults },
      lastRepMs: this.lastRepMs,
    };
  }
}
