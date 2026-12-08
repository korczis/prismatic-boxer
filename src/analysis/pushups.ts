import { exercise, threshold, thresholds } from '../content';
import {
  EVENT, failScripts, scripts, type ScriptFrame, type ScriptInstance,
} from '../kernel/scripts';
import { LM, type PoseFrame } from '../vision/types';
import { arm, bestSide, onForearm, present, torsoTilt } from './body';
import { angleDeg, visibility } from './geometry';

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

/**
 * The push-up definition (ADR 0012): its logic is content/exercises/pushups.rhai, run by the
 * WebAssembly kernel; its interface content/exercises/pushups.json; every number it decides by
 * a file under content/thresholds/. This module reads the signals the script needs from a frame
 * and keeps the counts of what the script reports.
 */
export const PUSHUPS = exercise('pushups');

/** The thresholds by name, each read from its file under content/thresholds/. */
export const {
  PUSHUP_UP, PUSHUP_DOWN, PUSHUP_SHALLOW, PUSHUP_LINE, LINE_VISIBILITY, PLANK_TILT,
} = thresholds(['PUSHUP_UP', 'PUSHUP_DOWN', 'PUSHUP_SHALLOW', 'PUSHUP_LINE', 'LINE_VISIBILITY',
  'PLANK_TILT'] as const);

/** The thresholds an analyser may be given in place of the files' (the script's parameters). */
export const PUSHUP_TUNING = { PUSHUP_UP, PUSHUP_DOWN, PUSHUP_SHALLOW, PUSHUP_LINE };
export type PushupTuning = typeof PUSHUP_TUNING;

/**
 * The signals of one frame, by the names of the interface: whether a shoulder is seen, the
 * torso's tilt, the confidence and the elbow angle of the arm the camera sees best, whether its
 * forearm lies on the floor, and the body line with the side of it the hips are on (0 when the
 * line is not judged).
 */
export function signals(f: PoseFrame | null): Record<string, number> {
  if (!present(f)) {
    return { present: 0, tilt: Number.NaN, armVisibility: Number.NaN, elbow: Number.NaN,
      forearm: 0, line: Number.NaN, lineSign: 0 };
  }
  const a = arm(f, bestSide(f));
  const line = bodyLine(f);
  return {
    present: 1, tilt: torsoTilt(f), armVisibility: a.visibility, elbow: a.elbowAngle,
    forearm: onForearm(a) ? 1 : 0, line: line?.angle ?? Number.NaN, lineSign: line?.sign ?? 0,
  };
}

const PHASES = PUSHUPS.phases as Array<PushupSnapshot['phase']>;
const FAULTS = PUSHUPS.faults as PushupFault[];
const ELBOW = PUSHUPS.gauges.indexOf('elbowAngle');
const LINE = PUSHUPS.gauges.indexOf('bodyLine');
const shown = (v: number): number | null => (Number.isNaN(v) ? null : v);

/** Counts push-ups from the elbow angle and judges depth and the body line. */
export class PushupAnalyzer {
  /** Opened on the first frame, so that building an analyser needs no kernel. */
  private script: ScriptInstance | null = null;
  /** The script failed on a frame: this analyser counts no more, and the page says so. */
  private off = false;
  private reps = 0;
  private partials = 0;
  private faults = Object.fromEntries(FAULTS.map((k) => [k, 0])) as Record<PushupFault, number>;
  private lastRepMs: number | null = null;
  private phase: PushupSnapshot['phase'] = 'unknown';
  private elbow: number | null = null;
  private line: number | null = null;

  constructor(readonly tuning: PushupTuning = PUSHUP_TUNING) {}

  update(f: PoseFrame | null): PushupEvent[] {
    const t = f?.t ?? 0;
    const frame = this.step(f, t);
    if (!frame) return [];
    this.phase = PHASES[frame.phase];
    this.elbow = shown(frame.gauges[ELBOW]);
    this.line = shown(frame.gauges[LINE]);
    const events: PushupEvent[] = [];
    for (const e of frame.events) {
      if (e.kind === EVENT.rep) {
        this.reps++;
        this.lastRepMs = e.b;
        events.push({ type: 'rep', t, depth: Math.round(e.a), durationMs: e.b });
      } else if (e.kind === EVENT.partial) {
        this.partials++;
      } else {
        const fault = FAULTS[e.a];
        this.faults[fault]++;
        events.push({ type: 'fault', t, fault });
      }
    }
    return events;
  }

  /** One frame of the script; null while the kernel loads and once the script has failed. */
  private step(f: PoseFrame | null, t: number): ScriptFrame | null {
    const host = this.off ? null : scripts();
    if (!host) return null;
    const s = signals(f);
    try {
      this.script ??= host.open(PUSHUPS.id,
        PUSHUPS.constants.map((n) => this.tuning[n as keyof PushupTuning] ?? threshold(n)));
      return this.script.step(PUSHUPS.signals.map((n) => s[n]), t, PUSHUPS.gauges.length);
    } catch (e) {
      this.off = true;
      this.phase = 'unknown';
      this.elbow = this.line = null;
      failScripts(e);
      return null;
    }
  }

  snapshot(): PushupSnapshot {
    return {
      reps: this.reps,
      partials: this.partials,
      phase: this.phase,
      elbowAngle: this.elbow,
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
