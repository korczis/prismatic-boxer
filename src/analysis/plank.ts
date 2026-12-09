import { exercise, threshold, thresholds } from '../content';
import {
  EVENT, failScripts, scripts, type ScriptFrame, type ScriptInstance,
} from '../kernel/scripts';
import { LM, type PoseFrame } from '../vision/types';
import { arm, armSupports, bestSide, onForearm, present, torsoTilt } from './body';
import { angleDeg, dist, visibility } from './geometry';
import { bodyLine, LINE_VISIBILITY } from './pushups';

export type PlankFault = 'plankSag' | 'plankPike';

export type PlankEvent =
  /** One more whole second held with the body in line. */
  | { type: 'second'; t: number; heldMs: number }
  | { type: 'fault'; t: number; fault: PlankFault };

export interface PlankSnapshot {
  /** Time held with the body in line, ms; it grows only while the line holds. */
  heldMs: number;
  /** The unbroken hold in progress, ms; a wobble shorter than PLANK_GRACE does not break it. */
  runMs: number;
  /** Whether the body is carried and in line in the last picture. */
  holding: boolean;
  /** Shoulder-hip-ankle angle, degrees, null when not judged. */
  bodyLine: number | null;
  /** The elbows still over the last PLANK_STILL_MS, and the line held for PLANK_PROOF since they
   *  are: a plank, not a push-up's set-up and not lying down. */
  still: boolean;
  /** On the forearms, where no push-up rests. */
  forearm: boolean;
  /** The time held and the faults when the still stretch began: where a plank is counted from. */
  from: { heldMs: number; faults: Record<PlankFault, number> };
  faults: Record<PlankFault, number>;
}

/**
 * The plank definition (ADR 0012, I046): its logic is content/exercises/plank.rhai, run by the
 * WebAssembly kernel; its interface content/exercises/plank.json; every number it decides by a
 * file under content/thresholds/. This module reads the signals the script needs from a frame
 * and keeps the faults of what the script reports.
 */
export const PLANK = exercise('plank');

/** The thresholds by name, each read from its file under content/thresholds/. */
export const {
  PLANK_LINE, PLANK_GRACE, PLANK_STILL_MS, PLANK_STILL_RANGE, PLANK_PROOF, PLANK_KNEES,
} = thresholds(['PLANK_LINE', 'PLANK_GRACE', 'PLANK_STILL_MS', 'PLANK_STILL_RANGE',
  'PLANK_PROOF', 'PLANK_KNEES'] as const);

/** Whether the better-seen knee looks bent (degrees) and how high it is over its ankle, in shins;
 *  null when no leg is seen. */
function knee(f: PoseFrame): { angle: number; height: number } | null {
  const w = f.world;
  const legs = [[LM.lHip, LM.lKnee, LM.lAnkle], [LM.rHip, LM.rKnee, LM.rAnkle]];
  const seen = (ids: number[]) => Math.min(...ids.map((i) => visibility(w[i])));
  const ids = seen(legs[0]) >= seen(legs[1]) ? legs[0] : legs[1];
  if (seen(ids) < LINE_VISIBILITY) return null;
  const [h, k, a] = ids.map((i) => w[i]);
  return { angle: angleDeg(h, k, a), height: (a.y - k.y) / (dist(k, a) || 1) };
}

/**
 * The signals of one frame, by the names of the interface: whether a shoulder is seen, the
 * torso's tilt, the better-seen arm's confidence, whether it carries the body and rests on the
 * forearm, its elbow angle, the body line (1 when judged) and the side it bends to, the
 * better-seen knee (1 when seen), its angle and height; `restart` is the analyser's to set.
 */
export function signals(f: PoseFrame | null): Record<string, number> {
  if (!present(f)) {
    return Object.fromEntries(PLANK.signals.map((n) => [n, n === 'present' ? 0 : Number.NaN]));
  }
  const a = arm(f, bestSide(f));
  const line = bodyLine(f);
  const k = knee(f);
  return { present: 1, tilt: torsoTilt(f), armSeen: a.visibility, supports: +armSupports(a),
    elbow: a.elbowAngle, forearm: +onForearm(a), lineSeen: line ? 1 : 0,
    line: line?.angle ?? Number.NaN, lineSign: line?.sign ?? Number.NaN, kneeSeen: k ? 1 : 0,
    kneeAngle: k?.angle ?? Number.NaN, kneeHeight: k?.height ?? Number.NaN, restart: 0 };
}

/** The plank analyser's thresholds: the files' values, or a laboratory's own. */
export const PLANK_TUNING = {
  PLANK_LINE, PLANK_GRACE,
};
export type PlankTuning = typeof PLANK_TUNING;

const PHASES = PLANK.phases;
const FAULTS = PLANK.faults as PlankFault[];
const GAUGE = Object.fromEntries(PLANK.gauges.map((g, i) => [g, i]));

/**
 * Times a plank: lying (torso tilt at least PLANK_TILT), carried by the arms and off the knees,
 * the time accumulates only while the shoulder-hip-ankle line holds at PLANK_LINE or straighter.
 * A line broken for longer than PLANK_GRACE is a fault, named once per break: sagging hips below
 * the line, piked hips above it. Getting into the plank and out of it, over the knees or the
 * floor, is no fault: the line must have held first. Elbows still over PLANK_STILL_MS tell a hold
 * from push-ups, on the forearms or on straight arms alike.
 */
export class PlankAnalyzer {
  /** Opened on the first frame, so that building an analyser needs no kernel. */
  private script: ScriptInstance | null = null;
  /** The script failed on a frame: this analyser times no more, and the page says so. */
  private off = false;
  /** A new set was asked for: the script restarts the hold on its next frame. */
  private restarting = false;
  private heldMs = 0;
  private runMs = 0;
  private holding = false;
  private still = false;
  private line: number | null = null;
  private forearm = false;
  private from: PlankSnapshot['from'] = { heldMs: 0, faults: { plankSag: 0, plankPike: 0 } };
  private faults: Record<PlankFault, number> = { plankSag: 0, plankPike: 0 };

  constructor(readonly tuning: PlankTuning = PLANK_TUNING) {}

  update(f: PoseFrame | null): PlankEvent[] {
    const t = f?.t ?? 0;
    const frame = this.step(f, t);
    if (!frame) return [];
    const phase = PHASES[frame.phase];
    const g = (name: string) => frame.gauges[GAUGE[name]];
    this.holding = phase === 'hold' || phase === 'stillHold';
    this.still = phase === 'still' || phase === 'stillHold';
    this.line = Number.isNaN(g('bodyLine')) ? null : g('bodyLine');
    this.heldMs = g('heldMs');
    this.runMs = g('runMs');
    this.forearm = g('forearm') === 1;
    this.from = { heldMs: g('fromHeld'),
      faults: { plankSag: g('fromSag'), plankPike: g('fromPike') } };
    const events: PlankEvent[] = [];
    for (const e of frame.events) {
      if (e.kind === EVENT.rep) {
        events.push({ type: 'second', t, heldMs: e.a });
      } else if (e.kind === EVENT.fault) {
        const fault = FAULTS[e.a];
        this.faults[fault]++;
        events.push({ type: 'fault', t, fault });
      }
    }
    return events;
  }

  /** A new set: the unbroken hold and its whole seconds start from nothing. */
  restart(): void {
    this.restarting = true;
    this.heldMs = Math.floor(this.heldMs / 1000) * 1000;
    this.runMs = 0;
  }

  /** One frame of the script; null while the kernel loads and once the script has failed. */
  private step(f: PoseFrame | null, t: number): ScriptFrame | null {
    const host = this.off ? null : scripts();
    if (!host) return null;
    const s: Record<string, number> = { ...signals(f), restart: this.restarting ? 1 : 0 };
    try {
      this.script ??= host.open(PLANK.id,
        PLANK.constants.map((n) => this.tuning[n as keyof PlankTuning] ?? threshold(n)));
      const frame = this.script.step(PLANK.signals.map((n) => s[n]), t, PLANK.gauges.length);
      this.restarting = false;
      return frame;
    } catch (e) {
      this.off = true;
      this.holding = false;
      this.still = false;
      this.line = null;
      failScripts(e);
      return null;
    }
  }

  snapshot(): PlankSnapshot {
    return {
      heldMs: this.heldMs,
      runMs: this.runMs,
      holding: this.holding,
      bodyLine: this.line,
      still: this.still,
      forearm: this.forearm,
      from: { heldMs: this.from.heldMs, faults: { ...this.from.faults } },
      faults: { ...this.faults },
    };
  }
}
