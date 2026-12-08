import { exercise, threshold, thresholds } from '../content';
import {
  EVENT, failScripts, scripts, type ScriptFrame, type ScriptInstance,
} from '../kernel/scripts';
import { LM, type PoseFrame } from '../vision/types';
import { footSplit, present, torsoTilt } from './body';
import { angleDeg, mid, visibility } from './geometry';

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

/**
 * The squat definition (ADR 0012, I042): its logic is content/exercises/squats.rhai, run by the
 * WebAssembly kernel; its interface content/exercises/squats.json; every number it decides by a
 * file under content/thresholds/. This module reads the signals the script needs from a frame and
 * keeps the counts of what the script reports.
 */
export const SQUATS = exercise('squats');

/** The thresholds by name, each read from its file under content/thresholds/. */
export const {
  SQUAT_UP, SQUAT_DOWN, SQUAT_SHALLOW, LEG_VISIBILITY, OTHER_LEG_VISIBILITY, SQUAT_DROP,
  SQUAT_DROP_SHALLOW, SQUAT_MAX_MS, SQUAT_GAP,
} = thresholds(['SQUAT_UP', 'SQUAT_DOWN', 'SQUAT_SHALLOW', 'LEG_VISIBILITY',
  'OTHER_LEG_VISIBILITY', 'SQUAT_DROP', 'SQUAT_DROP_SHALLOW', 'SQUAT_MAX_MS',
  'SQUAT_GAP'] as const);

const LEGS = [[LM.lHip, LM.lKnee, LM.lAnkle], [LM.rHip, LM.rKnee, LM.rAnkle]];

/** Both legs, the better seen first: the knee angle, and the confidence of its worst joint. */
function legs(f: PoseFrame): Array<{ angle: number; seen: number }> {
  return LEGS.map((ids) => {
    const [h, k, a] = ids.map((id) => f.world[id]);
    return { angle: angleDeg(h, k, a), seen: Math.min(...[h, k, a].map(visibility)) };
  }).sort((x, y) => y.seen - x.seen);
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

/** The thresholds an analyser may be given in place of the files' (the script's parameters). */
export const SQUAT_TUNING = { SQUAT_UP, SQUAT_DOWN, SQUAT_SHALLOW };
export type SquatTuning = typeof SQUAT_TUNING;

/**
 * The signals of one frame, by the names of the interface: whether a shoulder is seen, the
 * torso's tilt, the knee angle and confidence of the leg the camera sees better and of the other,
 * the hips' height and the torso's above them in the picture, and how far one foot is ahead of
 * the other across the hip line (body.ts footSplit).
 */
export function signals(f: PoseFrame | null): Record<string, number> {
  if (!present(f)) {
    return { present: 0, tilt: Number.NaN, knee: Number.NaN, kneeSeen: Number.NaN,
      otherKnee: Number.NaN, otherSeen: Number.NaN, hipY: Number.NaN, torso: Number.NaN,
      stride: Number.NaN };
  }
  const [a, b] = legs(f);
  const { y, torso } = hips(f);
  return { present: 1, tilt: torsoTilt(f), knee: a.angle, kneeSeen: a.seen, otherKnee: b.angle,
    otherSeen: b.seen, hipY: y, torso, stride: footSplit(f) };
}

const PHASES = SQUATS.phases as Array<SquatSnapshot['phase']>;
const FAULTS = SQUATS.faults as SquatFault[];
const KNEE = SQUATS.gauges.indexOf('kneeAngle');

/** Counts squats from the knee angle and judges their depth. */
export class SquatAnalyzer {
  /** Opened on the first frame, so that building an analyser needs no kernel. */
  private script: ScriptInstance | null = null;
  /** The script failed on a frame: this analyser counts no more, and the page says so. */
  private off = false;
  private reps = 0;
  private partials = 0;
  private faults = Object.fromEntries(FAULTS.map((k) => [k, 0])) as Record<SquatFault, number>;
  private lastRepMs: number | null = null;
  private phase: SquatSnapshot['phase'] = 'unknown';
  private knee: number | null = null;

  constructor(readonly tuning: SquatTuning = SQUAT_TUNING) {}

  update(f: PoseFrame | null): SquatEvent[] {
    const t = f?.t ?? 0;
    const frame = this.step(f, t);
    if (!frame) return [];
    this.phase = PHASES[frame.phase];
    if (!Number.isNaN(frame.gauges[KNEE])) this.knee = frame.gauges[KNEE];
    const events: SquatEvent[] = [];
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
      this.script ??= host.open(SQUATS.id,
        SQUATS.constants.map((n) => this.tuning[n as keyof SquatTuning] ?? threshold(n)));
      return this.script.step(SQUATS.signals.map((n) => s[n]), t, SQUATS.gauges.length);
    } catch (e) {
      this.off = true;
      this.phase = 'unknown';
      this.knee = null;
      failScripts(e);
      return null;
    }
  }

  snapshot(): SquatSnapshot {
    return {
      reps: this.reps,
      partials: this.partials,
      phase: this.phase,
      kneeAngle: this.knee,
      faults: { ...this.faults },
      lastRepMs: this.lastRepMs,
    };
  }
}
