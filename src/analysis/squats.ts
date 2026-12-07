import { LM, type PoseFrame } from '../vision/types';
import { footSplit, present, torsoTilt } from './body';
import { angleDeg, Ema, visibility } from './geometry';
import { PLANK_TILT } from './pushups';

export type SquatFault = 'shallowSquat';

export type SquatEvent =
  | { type: 'rep'; t: number; depth: number; durationMs: number }
  | { type: 'fault'; t: number; fault: SquatFault };

export interface SquatSnapshot {
  reps: number;
  partials: number;
  phase: 'up' | 'down' | 'unknown';
  kneeAngle: number | null;
  faults: Record<SquatFault, number>;
  lastRepMs: number | null;
}

/** Knee angle (hip-knee-ankle) above which the person stands, and below which a squat is deep:
 *  thighs about parallel to the floor. */
export const SQUAT_UP = 160;
export const SQUAT_DOWN = 100;
/** A descent that passed this angle but not SQUAT_DOWN is a shallow squat. */
export const SQUAT_SHALLOW = 135;
/** Landmark confidence below which a leg is not judged at all. */
export const LEG_VISIBILITY = 0.5;
/**
 * How far one foot must be ahead of the other, across the hip line, as a share of the shin: the
 * split stance that makes a knee bend a lunge. In a squat, however wide, the feet stay level.
 */
export const LUNGE_SPLIT = 0.7;

/**
 * The knee angle of the leg the camera sees better, or null when neither hip, knee and ankle is
 * seen with confidence: a camera at a desk sees no legs, and a guessed knee would count squats
 * nobody did.
 */
export function kneeAngle(f: PoseFrame): number | null {
  const left = [LM.lHip, LM.lKnee, LM.lAnkle];
  const right = [LM.rHip, LM.rKnee, LM.rAnkle];
  const seen = (ids: number[]) => Math.min(...ids.map((k) => visibility(f.world[k])));
  const ids = seen(left) >= seen(right) ? left : right;
  if (seen(ids) < LEG_VISIBILITY) return null;
  const [h, k, a] = ids.map((id) => f.world[id]);
  return angleDeg(h, k, a);
}

/** Counts squats from the knee angle and judges their depth. */
/** The squat analyser's thresholds: the constants above, or a laboratory's own values. */
export const SQUAT_TUNING = { SQUAT_UP, SQUAT_DOWN, SQUAT_SHALLOW };
export type SquatTuning = typeof SQUAT_TUNING;

export class SquatAnalyzer {
  constructor(readonly tuning: SquatTuning = SQUAT_TUNING) {}

  private knee = new Ema(0.5);
  private phase: 'up' | 'down' | 'unknown' = 'unknown';
  private reps = 0;
  private partials = 0;
  private faults: Record<SquatFault, number> = { shallowSquat: 0 };
  private minKnee = 180;
  /** Pictures of the bend in progress, and those of them with one foot ahead. */
  private bent = 0;
  private split = 0;
  private repStart = 0;
  private lastRepMs: number | null = null;

  update(f: PoseFrame | null): SquatEvent[] {
    const t = this.tuning;
    // Lying down (a plank) is not a squat, whatever the knees do.
    if (!present(f) || torsoTilt(f) >= PLANK_TILT) return [];
    const raw = kneeAngle(f);
    if (raw === null) return [];
    const a = this.knee.next(raw);
    const events: SquatEvent[] = [];
    if (this.phase === 'unknown') {
      if (a >= t.SQUAT_UP) this.phase = 'up';
      this.repStart = f.t;
      return events;
    }
    this.minKnee = Math.min(this.minKnee, a);
    if (a <= t.SQUAT_SHALLOW) {
      this.bent++;
      if (footSplit(f) >= LUNGE_SPLIT) this.split++;
    }
    if (this.phase === 'up' && a <= t.SQUAT_DOWN) {
      this.phase = 'down';
    } else if (a >= t.SQUAT_UP) {
      // A bend in a split stance is a lunge (or a step), also when the far leg is badly seen and
      // the lunge analyser counts nothing.
      const squat = this.split * 2 <= this.bent;
      if (squat && this.phase === 'down') {
        this.reps++;
        this.lastRepMs = f.t - this.repStart;
        events.push({ type: 'rep', t: f.t, depth: Math.round(this.minKnee),
          durationMs: this.lastRepMs });
      } else if (squat && this.minKnee <= t.SQUAT_SHALLOW) {
        this.partials++;
        this.faults.shallowSquat++;
        events.push({ type: 'fault', t: f.t, fault: 'shallowSquat' });
      }
      this.phase = 'up';
      this.minKnee = 180;
      this.bent = 0;
      this.split = 0;
      this.repStart = f.t;
    }
    return events;
  }

  snapshot(): SquatSnapshot {
    return {
      reps: this.reps,
      partials: this.partials,
      phase: this.phase,
      kneeAngle: this.knee.value,
      faults: { ...this.faults },
      lastRepMs: this.lastRepMs,
    };
  }
}
