import { LM, type PoseFrame } from '../vision/types';
import { arm, bestSide, present, torsoTilt } from './body';
import { angleDeg, Ema, mid } from './geometry';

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
/** Torso tilt from vertical that counts as lying in a plank. */
export const PLANK_TILT = 55;

/** Counts push-ups from the elbow angle and judges depth and the body line. */
export class PushupAnalyzer {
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

  update(f: PoseFrame | null): PushupEvent[] {
    if (!present(f) || torsoTilt(f) < PLANK_TILT) return [];
    const events: PushupEvent[] = [];
    const a = this.elbow.next(arm(f, bestSide(f)).elbowAngle);
    const { angle, sign } = bodyLine(f);
    this.line = angle;

    if (this.phase === 'unknown') {
      if (a >= PUSHUP_UP) this.phase = 'up';
      this.repStart = f.t;
      return events;
    }
    this.minElbow = Math.min(this.minElbow, a);
    if (angle < this.minLine) {
      this.minLine = angle;
      this.lineSign = sign;
    }
    if (this.phase === 'up' && a <= PUSHUP_DOWN) {
      this.phase = 'down';
    } else if (a >= PUSHUP_UP) {
      if (this.phase === 'down') {
        this.reps++;
        this.lastRepMs = f.t - this.repStart;
        const depth = Math.round(this.minElbow);
        events.push({ type: 'rep', t: f.t, depth, durationMs: this.lastRepMs });
        if (this.minLine < PUSHUP_LINE) {
          const fault: PushupFault = this.lineSign > 0 ? 'hipsSag' : 'hipsPike';
          this.faults[fault]++;
          events.push({ type: 'fault', t: f.t, fault });
        }
      } else if (this.minElbow <= PUSHUP_SHALLOW) {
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

/** Shoulder-hip-ankle angle and whether the hips sit below (+1) or above (-1) the line. */
export function bodyLine(f: PoseFrame): { angle: number; sign: number } {
  const w = f.world;
  const i = f.image;
  const angle = angleDeg(
    mid(w[LM.lShoulder], w[LM.rShoulder]),
    mid(w[LM.lHip], w[LM.rHip]),
    mid(w[LM.lAnkle], w[LM.rAnkle]),
  );
  // In the image, y grows downwards: a hip below the shoulder-ankle line sags.
  const s = mid(i[LM.lShoulder], i[LM.rShoulder]);
  const h = mid(i[LM.lHip], i[LM.rHip]);
  const k = mid(i[LM.lAnkle], i[LM.rAnkle]);
  const span = k.x - s.x;
  const lineY = span === 0 ? (s.y + k.y) / 2 : s.y + ((h.x - s.x) / span) * (k.y - s.y);
  return { angle, sign: h.y >= lineY ? 1 : -1 };
}
