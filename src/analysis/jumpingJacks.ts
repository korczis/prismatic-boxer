import { exercise, threshold, thresholds } from '../content';
import {
  EVENT, failScripts, scripts, type ScriptFrame, type ScriptInstance,
} from '../kernel/scripts';
import { LM, type PoseFrame } from '../vision/types';
import { ARM_VISIBILITY } from './armCircles';
import { arm, present, type Side, torsoTilt } from './body';
import { angleDeg, dist, dot, sub, unit, visibility } from './geometry';
import { LEG_VISIBILITY } from './squats';

const SIDES = ['left', 'right'] as const satisfies readonly Side[];

export type JackFault = 'armsLow' | 'feetNarrow';

export type JackEvent =
  | { type: 'rep'; t: number; durationMs: number }
  | { type: 'fault'; t: number; fault: JackFault };

export interface JackSnapshot {
  reps: number;
  partials: number;
  phase: 'in' | 'out' | 'unknown';
  /** Arm elevation, degrees from hanging down (0) to straight up (180); the lower arm. */
  arms: number | null;
  /** Ankles apart across the body, in hip widths. */
  feet: number | null;
  /** Jumping jacks per minute over the last few. */
  perMinute: number | null;
  faults: Record<JackFault, number>;
  lastRepMs: number | null;
}

/**
 * The jumping-jack definition (ADR 0012, I045): its logic is content/exercises/jumpingJacks.rhai,
 * run by the WebAssembly kernel; its interface content/exercises/jumpingJacks.json; every number
 * it decides by a file under content/thresholds/. This module reads the signals the script needs
 * from a frame and keeps the counts and the tempo of what the script reports.
 */
export const JUMPING_JACKS = exercise('jumpingJacks');

/** The thresholds by name, each read from its file under content/thresholds/. */
export const {
  JACK_ARMS_UP, JACK_ARMS_DOWN, JACK_ARMS_HALF, JACK_FEET_OPEN, JACK_FEET_CLOSED, JACK_MAX_MS,
} = thresholds(['JACK_ARMS_UP', 'JACK_ARMS_DOWN', 'JACK_ARMS_HALF', 'JACK_FEET_OPEN',
  'JACK_FEET_CLOSED', 'JACK_MAX_MS'] as const);

const DOWN = { x: 0, y: 1, z: 0 };

/** One arm's elevation from hanging down, degrees, and the confidence of its worst joint. */
function elevation(f: PoseFrame, side: Side): { angle: number; seen: number } {
  const a = arm(f, side);
  const hanging = { x: a.shoulder.x + DOWN.x, y: a.shoulder.y + DOWN.y, z: a.shoulder.z + DOWN.z };
  return { angle: angleDeg(hanging, a.shoulder, a.wrist), seen: a.visibility };
}

/** The hips and ankles: the worst one's confidence, the hip width, and the ankles apart along
 *  the hip line (m). */
function stance(f: PoseFrame): { seen: number; hips: number; across: number } {
  const w = f.world;
  const ids = [LM.lHip, LM.rHip, LM.lAnkle, LM.rAnkle];
  const hips = dist(w[LM.lHip], w[LM.rHip]);
  const line = unit(sub(w[LM.rHip], w[LM.lHip]));
  return { seen: Math.min(...ids.map((i) => visibility(w[i]))), hips,
    across: Math.abs(dot(sub(w[LM.rAnkle], w[LM.lAnkle]), line)) };
}

/** Arm elevation from hanging down, degrees; the lower of the arms seen, null when none is. */
export function armElevation(f: PoseFrame): number | null {
  const seen = SIDES.map((side) => elevation(f, side)).filter((a) => a.seen >= ARM_VISIBILITY);
  return seen.length === 0 ? null : Math.min(...seen.map((a) => a.angle));
}

/** Ankles apart across the body (along the hip line), in hip widths; null without legs. */
export function feetApart(f: PoseFrame): number | null {
  const { seen, hips, across } = stance(f);
  return seen < LEG_VISIBILITY || hips === 0 ? null : across / hips;
}

/** The jumping-jack analyser's thresholds: the constants above, or a laboratory's own values. */
export const JACK_TUNING = {
  JACK_ARMS_UP, JACK_ARMS_HALF, JACK_ARMS_DOWN, JACK_FEET_OPEN, JACK_FEET_CLOSED,
};
export type JackTuning = typeof JACK_TUNING;

/**
 * The signals of one frame, by the names of the interface: whether a shoulder is seen, the
 * torso's tilt, each arm's elevation from hanging down and the confidence of its worst joint, the
 * confidence of the worst of the hips and ankles, the hip width, and the ankles apart along the
 * hip line.
 */
export function signals(f: PoseFrame | null): Record<string, number> {
  if (!present(f)) {
    return { present: 0, tilt: Number.NaN, leftArm: Number.NaN, leftSeen: Number.NaN,
      rightArm: Number.NaN, rightSeen: Number.NaN, legsSeen: Number.NaN, hips: Number.NaN,
      across: Number.NaN };
  }
  const [l, r] = SIDES.map((side) => elevation(f, side));
  const { seen, hips, across } = stance(f);
  return { present: 1, tilt: torsoTilt(f), leftArm: l.angle, leftSeen: l.seen, rightArm: r.angle,
    rightSeen: r.seen, legsSeen: seen, hips, across };
}

const PHASES = JUMPING_JACKS.phases as Array<JackSnapshot['phase']>;
const FAULTS = JUMPING_JACKS.faults as JackFault[];
const ARMS = JUMPING_JACKS.gauges.indexOf('arms');
const FEET = JUMPING_JACKS.gauges.indexOf('feet');
/** The reps the tempo is measured over. */
const TEMPO_REPS = 5;

/**
 * Counts jumping jacks: arms up over the head with the feet apart, then arms down with the feet
 * together is one. A jack whose arms rose past JACK_ARMS_HALF while the feet left the closed
 * stance, but that never reached both ends at once, is incomplete: not counted, and it names what
 * was missing (the arms, the feet, or both). Arms raised with the feet together (arm circles,
 * a stretch) are no attempt at a jack, and neither is anything slower than JACK_MAX_MS.
 */
export class JumpingJackAnalyzer {
  /** Opened on the first frame, so that building an analyser needs no kernel. */
  private script: ScriptInstance | null = null;
  /** The script failed on a frame: this analyser counts no more, and the page says so. */
  private off = false;
  private phase: JackSnapshot['phase'] = 'unknown';
  private reps = 0;
  private partials = 0;
  private faults = Object.fromEntries(FAULTS.map((k) => [k, 0])) as Record<JackFault, number>;
  private arms: number | null = null;
  private feet: number | null = null;
  private times: number[] = [];
  private lastRepMs: number | null = null;

  constructor(readonly tuning: JackTuning = JACK_TUNING) {}

  update(f: PoseFrame | null): JackEvent[] {
    const t = f?.t ?? 0;
    const frame = this.step(f, t);
    if (!frame) return [];
    this.phase = PHASES[frame.phase];
    const arms = frame.gauges[ARMS];
    const feet = frame.gauges[FEET];
    this.arms = Number.isNaN(arms) ? null : arms;
    this.feet = Number.isNaN(feet) ? null : feet;
    const events: JackEvent[] = [];
    for (const e of frame.events) {
      if (e.kind === EVENT.rep) {
        this.reps++;
        this.lastRepMs = e.b;
        this.times.push(t);
        if (this.times.length > TEMPO_REPS) this.times.shift();
        events.push({ type: 'rep', t, durationMs: e.b });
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
      this.script ??= host.open(JUMPING_JACKS.id, JUMPING_JACKS.constants
        .map((n) => this.tuning[n as keyof JackTuning] ?? threshold(n)));
      return this.script.step(JUMPING_JACKS.signals.map((n) => s[n]), t,
        JUMPING_JACKS.gauges.length);
    } catch (e) {
      this.off = true;
      this.phase = 'unknown';
      this.arms = null;
      this.feet = null;
      failScripts(e);
      return null;
    }
  }

  snapshot(): JackSnapshot {
    const n = this.times.length;
    return {
      reps: this.reps,
      partials: this.partials,
      phase: this.phase,
      arms: this.arms,
      feet: this.feet,
      perMinute: n >= 2
        ? Math.round((60000 * (n - 1)) / (this.times[n - 1] - this.times[0])) : null,
      faults: { ...this.faults },
      lastRepMs: this.lastRepMs,
    };
  }
}
