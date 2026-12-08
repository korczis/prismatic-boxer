import { exercise, threshold, thresholds } from '../content';
import {
  EVENT, failScripts, scripts, type ScriptFrame, type ScriptInstance,
} from '../kernel/scripts';
import { LM, type PoseFrame } from '../vision/types';
import { arm, present, torsoTilt, type Arm, type Side } from './body';
import { dot, mid, sub, unit, type Vec } from './geometry';

export type Direction = 'forward' | 'backward';
export type ArmCircleFault = 'bentArms' | 'smallCircles';

export type ArmCircleEvent =
  | { type: 'circle'; t: number; direction: Direction }
  | { type: 'fault'; t: number; fault: ArmCircleFault };

export interface ArmCircleSnapshot {
  forward: number;
  backward: number;
  /** Direction of the current rotation, null while the arms are still. */
  direction: Direction | null;
  /** Circles per minute over the last few circles. */
  rpm: number | null;
  /** Angular speed, radians per second, signed (+ forward). */
  speed: number;
  faults: Record<ArmCircleFault, number>;
}

/**
 * The arm-circle definition (ADR 0012, I043): its logic is content/exercises/armCircles.rhai, run
 * by the WebAssembly kernel; its interface content/exercises/armCircles.json; every number it
 * decides by a file under content/thresholds/. This module reads each arm's angle and reach in
 * the two planes of the body from a frame, and keeps the counts of what the script reports.
 *
 * Each wrist's position around its shoulder is read in two planes of the body. In the sagittal
 * plane 0 points down, PI/2 forward and PI up, so forward circles turn the angle up and backward
 * circles down, whichever way the person faces the camera. In the frontal plane 0 points down and
 * PI/2 out to the arm's own side, so windmills that rise on the outside count as forward. An arm
 * is read in a plane only while its wrist reaches out in that plane, and the arms' turns are
 * averaged, never their positions, so arms circling out of step add up instead of cancelling. A
 * circle is counted in whichever plane completes a turn first.
 */
export const ARM_CIRCLES = exercise('armCircles');

/** The thresholds by name, each read from its file under content/thresholds/. */
export const {
  ARMS_STRAIGHT, CIRCLE_RADIUS, UPRIGHT_TILT, CIRCLING_SPEED, CIRCLE_REST, PLANE_REACH,
  BRIDGE_MS, BRIDGE_TURN, TURN_BACK, ARM_VISIBILITY,
} = thresholds(['ARMS_STRAIGHT', 'CIRCLE_RADIUS', 'UPRIGHT_TILT', 'CIRCLING_SPEED',
  'CIRCLE_REST', 'PLANE_REACH', 'BRIDGE_MS', 'BRIDGE_TURN', 'TURN_BACK',
  'ARM_VISIBILITY'] as const);

export type Plane = 'sagittal' | 'frontal';

/** One arm's wrist around its shoulder, in one plane: the angle and the in-plane reach. */
export interface PlaneSample {
  theta: number;
  radius: number;
}

/** One visible arm, read in both planes. */
export interface ArmSample {
  side: Side;
  sagittal: PlaneSample;
  frontal: PlaneSample;
  elbowAngle: number;
}

/** The arm-circle analyser's thresholds: the files' values, or a laboratory's own. */
export const CIRCLE_TUNING = { ARMS_STRAIGHT, CIRCLE_RADIUS, CIRCLING_SPEED };
export type CircleTuning = typeof CIRCLE_TUNING;

const SIDES = ['left', 'right'] as const;
const NOBODY = { seen: Number.NaN, sagTheta: Number.NaN, sagRadius: Number.NaN,
  froTheta: Number.NaN, froRadius: Number.NaN, elbow: Number.NaN };

/**
 * The signals of one frame, by the names of the interface: whether a shoulder is seen, the
 * torso's tilt, and for each arm the confidence of its worst joint, the wrist's angle and reach
 * around the shoulder in the sagittal and the frontal plane, and the elbow angle.
 */
export function signals(f: PoseFrame | null): Record<string, number> {
  const seen = present(f);
  const arms = seen ? readArms(f) : null;
  const out: Record<string, number> = { present: seen ? 1 : 0,
    tilt: seen ? torsoTilt(f) : Number.NaN };
  for (const side of SIDES) {
    const a = arms?.[side];
    const v = a ? { seen: a.visibility, sagTheta: a.sample.sagittal.theta,
      sagRadius: a.sample.sagittal.radius, froTheta: a.sample.frontal.theta,
      froRadius: a.sample.frontal.radius, elbow: a.sample.elbowAngle } : NOBODY;
    for (const [k, x] of Object.entries(v)) out[`${side}${k[0].toUpperCase()}${k.slice(1)}`] = x;
  }
  return out;
}

const DIRECTIONS = ARM_CIRCLES.phases;
const FAULTS = ARM_CIRCLES.faults as ArmCircleFault[];
const SPEED = ARM_CIRCLES.gauges.indexOf('speed');

/** Counts arm circles and their direction, and judges each circle's form. */
export class ArmCircleAnalyzer {
  /** Opened on the first frame, so that building an analyser needs no kernel. */
  private script: ScriptInstance | null = null;
  /** The script failed on a frame: this analyser counts no more, and the page says so. */
  private off = false;
  private forward = 0;
  private backward = 0;
  private times: number[] = [];
  private faults = Object.fromEntries(FAULTS.map((k) => [k, 0])) as Record<ArmCircleFault, number>;
  private direction: Direction | null = null;
  private speed = 0;

  constructor(readonly tuning: CircleTuning = CIRCLE_TUNING) {}

  update(f: PoseFrame | null): ArmCircleEvent[] {
    const t = f?.t ?? 0;
    const frame = this.step(f, t);
    if (!frame) return [];
    const phase = DIRECTIONS[frame.phase];
    this.direction = phase === 'forward' || phase === 'backward' ? phase : null;
    if (!Number.isNaN(frame.gauges[SPEED])) this.speed = frame.gauges[SPEED];
    const events: ArmCircleEvent[] = [];
    for (const e of frame.events) {
      if (e.kind === EVENT.rep) {
        const direction: Direction = e.a > 0 ? 'forward' : 'backward';
        this[direction]++;
        this.times.push(t);
        if (this.times.length > 5) this.times.shift();
        events.push({ type: 'circle', t, direction });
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
      this.script ??= host.open(ARM_CIRCLES.id,
        ARM_CIRCLES.constants.map((n) => this.tuning[n as keyof CircleTuning] ?? threshold(n)));
      return this.script.step(ARM_CIRCLES.signals.map((n) => s[n]), t, ARM_CIRCLES.gauges.length);
    } catch (e) {
      this.off = true;
      this.direction = null;
      this.speed = 0;
      failScripts(e);
      return null;
    }
  }

  snapshot(): ArmCircleSnapshot {
    const n = this.times.length;
    return {
      forward: this.forward,
      backward: this.backward,
      direction: this.direction,
      rpm: n >= 2 ? Math.round((60000 * (n - 1)) / (this.times[n - 1] - this.times[0])) : null,
      speed: this.speed,
      faults: { ...this.faults },
    };
  }
}

/** Both arms, read in the sagittal and the frontal plane of the body, with their confidence. */
function readArms(f: PoseFrame): Record<Side, { visibility: number; sample: ArmSample }> {
  const w = f.world;
  const across = sub(w[LM.rShoulder], w[LM.lShoulder]);
  // Forward is perpendicular to the shoulder line in the horizontal plane, towards the nose.
  let fwd: Vec = unit({ x: -across.z, y: 0, z: across.x });
  const nose = sub(w[LM.nose], mid(w[LM.lShoulder], w[LM.rShoulder]));
  if (dot(nose, fwd) < 0) fwd = { x: -fwd.x, y: 0, z: -fwd.z };
  // Out is along the shoulder line, away from the body: to the left for the left arm.
  const right = unit({ x: across.x, y: 0, z: across.z });
  const read = (side: Side) => {
    const a = arm(f, side);
    const r = reach(a);
    const len = a.length || 1;
    const front = dot(r, fwd) / len;
    const outward = (side === 'left' ? -1 : 1) * dot(r, right) / len;
    const down = r.y / len;
    return { visibility: a.visibility, sample: {
      side,
      sagittal: { theta: Math.atan2(front, down), radius: Math.hypot(front, down) },
      frontal: { theta: Math.atan2(outward, down), radius: Math.hypot(outward, down) },
      elbowAngle: a.elbowAngle,
    } };
  };
  return { left: read('left'), right: read('right') };
}

/** Every arm seen well enough, read in the sagittal and the frontal plane of the body. */
export function armSamples(f: PoseFrame): ArmSample[] {
  const arms = readArms(f);
  return SIDES.filter((s) => !(arms[s].visibility < ARM_VISIBILITY)).map((s) => arms[s].sample);
}

/** The arms' angle in the sagittal plane, their reach as a share of arm length, the elbow angle. */
export function sagittal(
  f: PoseFrame,
): { theta: number; radius: number; elbowAngle: number } | null {
  const arms = armSamples(f);
  if (arms.length === 0) return null;
  let front = 0;
  let down = 0;
  for (const a of arms) {
    front += Math.sin(a.sagittal.theta) * a.sagittal.radius;
    down += Math.cos(a.sagittal.theta) * a.sagittal.radius;
  }
  return {
    theta: Math.atan2(front, down),
    radius: arms.reduce((s, a) => s + a.sagittal.radius, 0) / arms.length,
    elbowAngle: arms.reduce((s, a) => s + a.elbowAngle, 0) / arms.length,
  };
}

const reach = (a: Arm): Vec => sub(a.wrist, a.shoulder);
