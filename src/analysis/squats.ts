import { LM, type PoseFrame } from '../vision/types';
import { footSplit, present, torsoTilt } from './body';
import { angleDeg, Ema, mid, visibility } from './geometry';
import { LUNGE_SPLIT } from './lunges';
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
/** Confidence from which the other leg has a say too: below it, its knee is partly a guess. */
export const OTHER_LEG_VISIBILITY = 0.7;
/** How far the hips must go down in the picture for a squat, as a share of the torso's height
 *  standing; half of it for a shallow one. Knees that bend on a chair or in a run stay above. */
export const SQUAT_DROP = 0.2;
/** Longest squat (ms), from leaving the top to standing again: longer is sitting. */
export const SQUAT_MAX_MS = 8000;
/** How long (ms) the legs may be out of sight within one squat; after more it starts over. */
export const SQUAT_GAP = 1000;

const LEGS = [[LM.lHip, LM.lKnee, LM.lAnkle], [LM.rHip, LM.rKnee, LM.rAnkle]];

/** Both legs, the better seen first: the knee angle, and the confidence of its worst joint. */
function legs(f: PoseFrame): Array<{ angle: number; seen: number }> {
  return LEGS.map((ids) => {
    const [h, k, a] = ids.map((id) => f.world[id]);
    return { angle: angleDeg(h, k, a), seen: Math.min(...[h, k, a].map(visibility)) };
  }).sort((x, y) => y.seen - x.seen);
}

/** Whether one knee is bent and the other, seen well, is not: a step, a run, a stretch. */
function oneLegged(f: PoseFrame, bent: number): boolean {
  const [a, b] = legs(f);
  return b.seen >= OTHER_LEG_VISIBILITY && Math.min(a.angle, b.angle) <= bent
    && Math.max(a.angle, b.angle) > bent;
}

/** The height of the hips in the picture, and of the torso above them (y grows downwards). */
function hips(f: PoseFrame): { y: number; torso: number } {
  const { y } = mid(f.image[LM.lHip], f.image[LM.rHip]);
  return { y, torso: y - mid(f.image[LM.lShoulder], f.image[LM.rShoulder]).y };
}

/**
 * The knee angle of the leg the camera sees better, or null when neither hip, knee and ankle is
 * seen with confidence: a camera at a desk sees no legs, and a guessed knee would count squats
 * nobody did.
 */
export function kneeAngle(f: PoseFrame): number | null {
  const [best] = legs(f);
  return best.seen < LEG_VISIBILITY ? null : best.angle;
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
  /** Pictures of the bend in progress, and those of them with only one knee bent. */
  private bent = 0;
  private oneLeg = 0;
  /** Those of them with one foot ahead of the other. */
  private split = 0;
  /** The hips at the top, and the lowest they got since. */
  private top = { y: 0, torso: 0 };
  private low = 0;
  /** The last picture the legs were seen in. */
  private lastSeen = 0;
  private repStart = 0;
  private lastRepMs: number | null = null;

  update(f: PoseFrame | null): SquatEvent[] {
    const t = this.tuning;
    // Lying down (a plank) is not a squat, whatever the knees do.
    if (!present(f) || torsoTilt(f) >= PLANK_TILT) return [];
    const raw = kneeAngle(f);
    if (raw === null) return [];
    // A squat cannot be completed across a stretch nobody saw: push-ups, or a walk out of view.
    if (f.t - this.lastSeen > SQUAT_GAP) {
      this.knee.reset();
      this.phase = 'unknown';
    }
    this.lastSeen = f.t;
    const a = this.knee.next(raw);
    const events: SquatEvent[] = [];
    if (this.phase === 'unknown') {
      if (a >= t.SQUAT_UP) this.stand(f);
      return events;
    }
    this.minKnee = Math.min(this.minKnee, a);
    const { y } = hips(f);
    this.low = Math.max(this.low, y);
    if (a <= t.SQUAT_SHALLOW) {
      this.bent++;
      if (oneLegged(f, t.SQUAT_SHALLOW)) this.oneLeg++;
      if (footSplit(f) >= LUNGE_SPLIT) this.split++;
    }
    if (this.phase === 'up' && a <= t.SQUAT_DOWN) {
      this.phase = 'down';
    } else if (a >= t.SQUAT_UP) {
      // Down from the top and up again: someone who sat down and stretched the legs stays low.
      const drop = (this.low - Math.max(this.top.y, y)) / this.top.torso;
      // A bend in a split stance is a lunge (or a step), also when the far leg is badly seen and
      // the lunge analyser counts nothing.
      const squat = Math.max(this.oneLeg, this.split) * 2 <= this.bent
        && f.t - this.repStart <= SQUAT_MAX_MS
        && drop >= (this.phase === 'down' ? SQUAT_DROP : SQUAT_DROP / 2);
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
      this.stand(f);
    }
    return events;
  }

  /** Standing: the next squat is measured from here. */
  private stand(f: PoseFrame): void {
    this.phase = 'up';
    this.minKnee = 180;
    this.bent = 0;
    this.oneLeg = 0;
    this.split = 0;
    this.top = hips(f);
    this.low = this.top.y;
    this.repStart = f.t;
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
