import { LM, type PoseFrame } from '../vision/types';
import { arm, bestSide, onForearm, present, torsoTilt } from './body';
import { angleDeg, Ema, visibility } from './geometry';

export type PushupFault = 'shallow' | 'hipsSag' | 'hipsPike';

export type PushupEvent =
  | { type: 'rep'; t: number; depth: number; durationMs: number }
  | { type: 'fault'; t: number; fault: PushupFault };

export interface PushupSnapshot {
  reps: number;
  partials: number;
  phase: 'up' | 'down' | 'unknown';
  elbowAngle: number | null;
  bodyLine: number | null;
  faults: Record<PushupFault, number>;
  lastRepMs: number | null;
}

/** Elbow angle above which the arms count as locked out, and below which a rep is deep. */
export const PUSHUP_UP = 150;
export const PUSHUP_DOWN = 100;
/** A descent that passed this angle but not PUSHUP_DOWN is a shallow rep. */
export const PUSHUP_SHALLOW = 130;
/** Shoulder-hip-ankle angle under which the body is no longer a straight plank. */
export const PUSHUP_LINE = 165;
/** Landmark confidence below which the body line is not judged at all. */
export const LINE_VISIBILITY = 0.5;
/** Torso tilt from vertical that counts as lying in a plank. */
export const PLANK_TILT = 55;
/** How long (ms) the forearm may lie on the floor before it is a forearm plank, not a push-up. */
export const FOREARM_HOLD = 500;

/** Counts push-ups from the elbow angle and judges depth and the body line. */
/** The push-up analyser's thresholds: the constants above, or a laboratory's own values. */
export const PUSHUP_TUNING = { PUSHUP_UP, PUSHUP_DOWN, PUSHUP_SHALLOW, PUSHUP_LINE };
export type PushupTuning = typeof PUSHUP_TUNING;

export class PushupAnalyzer {
  constructor(readonly tuning: PushupTuning = PUSHUP_TUNING) {}

  private elbow = new Ema(0.5);
  private phase: 'up' | 'down' | 'unknown' = 'unknown';
  private reps = 0;
  private partials = 0;
  private faults: Record<PushupFault, number> = { shallow: 0, hipsSag: 0, hipsPike: 0 };
  private minElbow = 180;
  private minLine = 180;
  private lineSign = 0;
  private repStart = 0;
  private lastRepMs: number | null = null;
  private line: number | null = null;
  private forearmSince: number | null = null;

  update(f: PoseFrame | null): PushupEvent[] {
    const t = this.tuning;
    if (!present(f) || torsoTilt(f) < PLANK_TILT) {
      this.resetTracking();
      return [];
    }
    const observedArm = arm(f, bestSide(f));
    if (observedArm.visibility < LINE_VISIBILITY) {
      // Do not advance a repetition from a model-guessed elbow or wrist. Reacquire from the
      // extended phase so a dropout cannot complete a cycle across missing evidence.
      this.resetTracking();
      return [];
    }
    // Going down to the forearms and back up bends the elbows like a push-up; it is a plank's
    // change of arms, so a rep in progress is dropped.
    this.forearmSince = onForearm(observedArm) ? this.forearmSince ?? f.t : null;
    if (this.forearmSince !== null && f.t - this.forearmSince >= FOREARM_HOLD) {
      const since = this.forearmSince;
      this.resetTracking();
      this.forearmSince = since;
      return [];
    }
    const events: PushupEvent[] = [];
    const a = this.elbow.next(observedArm.elbowAngle);
    const line = bodyLine(f);
    this.line = line?.angle ?? null;

    if (this.phase === 'unknown') {
      if (a >= t.PUSHUP_UP) this.phase = 'up';
      this.repStart = f.t;
      return events;
    }
    this.minElbow = Math.min(this.minElbow, a);
    if (line && line.angle < this.minLine) {
      this.minLine = line.angle;
      this.lineSign = line.sign;
    }
    if (this.phase === 'up' && a <= t.PUSHUP_DOWN) {
      this.phase = 'down';
    } else if (a >= t.PUSHUP_UP) {
      if (this.phase === 'down') {
        this.reps++;
        this.lastRepMs = f.t - this.repStart;
        const depth = Math.round(this.minElbow);
        events.push({ type: 'rep', t: f.t, depth, durationMs: this.lastRepMs });
        if (this.minLine < t.PUSHUP_LINE) {
          const fault: PushupFault = this.lineSign > 0 ? 'hipsSag' : 'hipsPike';
          this.faults[fault]++;
          events.push({ type: 'fault', t: f.t, fault });
        }
      } else if (this.minElbow <= t.PUSHUP_SHALLOW) {
        this.partials++;
        this.faults.shallow++;
        events.push({ type: 'fault', t: f.t, fault: 'shallow' });
      }
      this.phase = 'up';
      this.minElbow = 180;
      this.minLine = 180;
      this.repStart = f.t;
    }
    return events;
  }

  /** A repetition cannot be completed from phases separated by an unobserved interval. */
  private resetTracking(): void {
    this.elbow.reset();
    this.phase = 'unknown';
    this.minElbow = 180;
    this.minLine = 180;
    this.lineSign = 0;
    this.repStart = 0;
    this.line = null;
    this.forearmSince = null;
  }

  snapshot(): PushupSnapshot {
    return {
      reps: this.reps,
      partials: this.partials,
      phase: this.phase,
      elbowAngle: this.elbow.value,
      bodyLine: this.line,
      faults: { ...this.faults },
      lastRepMs: this.lastRepMs,
    };
  }
}

/**
 * Shoulder-hip-ankle angle of the side the camera sees best, and whether the hips sit below (+1)
 * or above (-1) the line; null when that side's landmarks are not confident. Side-on, the far
 * side is guessed by the model, and averaging it in invents a bent body (Codex review,
 * 2026-12-06).
 */
export function bodyLine(f: PoseFrame): { angle: number; sign: number } | null {
  const left = [LM.lShoulder, LM.lHip, LM.lAnkle];
  const right = [LM.rShoulder, LM.rHip, LM.rAnkle];
  const seen = (ids: number[]) => Math.min(...ids.map((k) => visibility(f.world[k])));
  const ids = seen(left) >= seen(right) ? left : right;
  if (seen(ids) < LINE_VISIBILITY) return null;
  const [s, h, k] = ids.map((id) => f.world[id]);
  const angle = angleDeg(s, h, k);
  // In the image, y grows downwards: a hip below the shoulder-ankle line sags.
  const [si, hi, ki] = ids.map((id) => f.image[id]);
  const span = ki.x - si.x;
  const lineY = span === 0 ? (si.y + ki.y) / 2 : si.y + ((hi.x - si.x) / span) * (ki.y - si.y);
  return { angle, sign: hi.y >= lineY ? 1 : -1 };
}
