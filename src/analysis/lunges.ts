import { exercise, threshold, thresholds } from '../content';
import {
  EVENT, failScripts, scripts, type ScriptFrame, type ScriptInstance,
} from '../kernel/scripts';
import { LM, type Landmark, type PoseFrame } from '../vision/types';
import { footSplit, present, torsoTilt, type Side } from './body';
import { angleDeg, dist, dot, mid, norm, scale, sub, unit, visibility, type Vec } from './geometry';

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

/**
 * The lunge definition (ADR 0012, I044): its logic is content/exercises/lunges.rhai, run by the
 * WebAssembly kernel with its window of the bottom's frames; its interface
 * content/exercises/lunges.json; every number it decides by a file under content/thresholds/.
 * This module reads the signals the script needs from a frame and keeps the counts by side.
 */
export const LUNGES = exercise('lunges');

/** The thresholds by name, each read from its file under content/thresholds/ (LUNGE_SPLIT is
 *  read by the squat script too). */
export const {
  LUNGE_UP, LUNGE_DOWN, LUNGE_SHALLOW, LUNGE_KNEE_DROP, LUNGE_SPLIT, LUNGE_KNEE_AHEAD,
  LUNGE_VALGUS, LUNGE_LEAN, LUNGE_HIPS, LUNGE_LOW_MS, LUNGE_MAX_MS, LUNGE_FACING,
} = thresholds(['LUNGE_UP', 'LUNGE_DOWN', 'LUNGE_SHALLOW', 'LUNGE_KNEE_DROP', 'LUNGE_SPLIT',
  'LUNGE_KNEE_AHEAD', 'LUNGE_VALGUS', 'LUNGE_LEAN', 'LUNGE_HIPS', 'LUNGE_LOW_MS', 'LUNGE_MAX_MS',
  'LUNGE_FACING'] as const);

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
  /** Hip height above the floor, as a share of the front leg. */
  height: number;
  /** Share of the hip line across the picture: 1 facing the camera, 0 side on. */
  facing: number;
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
  const height = (floor - mid(l.hip, r.hip).y)
    / (dist(front.hip, front.knee) + dist(front.knee, front.ankle) || 1);
  const split = footSplit(f);
  const stride = unit(flat(sub(front.ankle, rear.ankle)));
  const ahead = dot(sub(front.knee, front.ankle), stride) / (dist(front.knee, front.ankle) || 1);
  // Out is along the hip line, away from the body on the front leg's own side.
  const across = unit(sub(r.hip, l.hip));
  const facing = Math.abs(across.x);
  const out = front.side === 'left' ? scale(across, -1) : across;
  const p = sub(front.knee, front.hip);
  const d = unit(sub(front.ankle, front.hip));
  const q = sub(p, scale(d, dot(p, d)));
  const valgus = -dot(q, out) / (dist(front.hip, front.knee) || 1);
  const w = f.world;
  const torso = sub(mid(w[LM.lShoulder], w[LM.rShoulder]), mid(w[LM.lHip], w[LM.rHip]));
  const lean = (Math.acos(Math.min(1, Math.max(-1, -torso.y / (norm(torso) || 1)))) * 180)
    / Math.PI;
  return { front, rear, drop, height, facing, split, ahead, valgus, lean };
}

/** The lunge analyser's thresholds: the constants above, or a laboratory's own values. */
export const LUNGE_TUNING = {
  LUNGE_UP, LUNGE_SHALLOW, LUNGE_DOWN, LUNGE_KNEE_DROP, LUNGE_SPLIT, LUNGE_KNEE_AHEAD,
  LUNGE_VALGUS, LUNGE_LEAN,
};
export type LungeTuning = typeof LUNGE_TUNING;

/**
 * The signals of one frame, by the names of the interface: whether a shoulder is seen, the
 * torso's tilt, each knee's angle and its leg's confidence, and the shape of the lunge
 * (lungeShape): the front leg (1 left), the rear knee's drop, the hips' height, the facing, the
 * split, the front knee ahead and inside, the lean.
 */
export function signals(f: PoseFrame | null): Record<string, number> {
  if (!present(f)) {
    return Object.fromEntries(LUNGES.signals.map((n) => [n, n === 'present' ? 0 : Number.NaN]));
  }
  const l = leg(f, 'left');
  const r = leg(f, 'right');
  const shape = lungeShape(f);
  return { present: 1, tilt: torsoTilt(f), leftKnee: l.angle, leftSeen: l.visibility,
    rightKnee: r.angle, rightSeen: r.visibility, frontLeft: shape.front.side === 'left' ? 1 : 0,
    drop: shape.drop, height: shape.height, facing: shape.facing, split: shape.split,
    ahead: shape.ahead, valgus: shape.valgus, lean: shape.lean };
}

const PHASES = LUNGES.phases as Array<LungeSnapshot['phase']>;
const FAULTS = LUNGES.faults as LungeFault[];
const KNEES = {
  left: LUNGES.gauges.indexOf('kneeLeft'), right: LUNGES.gauges.indexOf('kneeRight'),
};
/** The gauge of the front leg: 1 left, 0 right, none while standing. */
const FRONT = LUNGES.gauges.indexOf('front');

/**
 * Counts lunges from the knee angles. Standing, both knees are straight; a lunge bends the
 * front knee to about a right angle and lowers the rear knee towards the floor, and it counts
 * when both legs straighten again. The front leg of each rep is the side it counts for; the
 * knee's travel past the ankle, its caving in (only facing the camera) and the torso's lean are
 * the median over the deeper half of the bottom, so one noisy picture names no fault.
 */
export class LungeAnalyzer {
  /** Opened on the first frame, so that building an analyser needs no kernel. */
  private script: ScriptInstance | null = null;
  /** The script failed on a frame: this analyser counts no more, and the page says so. */
  private off = false;
  private phase = PHASES[0];
  private reps = 0;
  private bySide: Record<Side, number> = { left: 0, right: 0 };
  private partials = 0;
  private faults = Object.fromEntries(FAULTS.map((k) => [k, 0])) as Record<LungeFault, number>;
  private knees: Record<Side, number | null> = { left: null, right: null };
  private front: Side | null = null;
  private lastRepMs: number | null = null;

  constructor(readonly tuning: LungeTuning = LUNGE_TUNING) {}

  update(f: PoseFrame | null): LungeEvent[] {
    const t = f?.t ?? 0;
    const frame = this.step(f, t);
    if (!frame) return [];
    // A rep stands the legs up in its own frame: its side is the front leg of the frame before.
    const side = this.front;
    this.phase = PHASES[frame.phase];
    const front = frame.gauges[FRONT];
    this.front = Number.isNaN(front) ? null : front === 1 ? 'left' : 'right';
    for (const s of ['left', 'right'] as const) {
      const v = frame.gauges[KNEES[s]];
      this.knees[s] = Number.isNaN(v) ? null : v;
    }
    const events: LungeEvent[] = [];
    for (const e of frame.events) {
      if (e.kind === EVENT.rep && side) {
        this.reps++;
        this.bySide[side]++;
        this.lastRepMs = e.b;
        events.push({ type: 'rep', t, side, depth: Math.round(e.a), durationMs: e.b });
      } else if (e.kind === EVENT.partial) {
        this.partials++;
      } else if (e.kind === EVENT.fault) {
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
      this.script ??= host.open(LUNGES.id,
        LUNGES.constants.map((n) => this.tuning[n as keyof LungeTuning] ?? threshold(n)));
      return this.script.step(LUNGES.signals.map((n) => s[n]), t, LUNGES.gauges.length);
    } catch (e) {
      this.off = true;
      this.phase = PHASES[0];
      this.knees = { left: null, right: null };
      this.front = null;
      failScripts(e);
      return null;
    }
  }

  snapshot(): LungeSnapshot {
    return {
      reps: this.reps,
      left: this.bySide.left,
      right: this.bySide.right,
      partials: this.partials,
      phase: this.phase,
      front: this.front,
      kneeAngles: { ...this.knees },
      faults: { ...this.faults },
      lastRepMs: this.lastRepMs,
    };
  }
}
