import { LM, type PoseFrame } from '../vision/types';
import { arm, present, torsoTilt, type Arm, type Side } from './body';
import { dot, Ema, mid, sub, unit, wrapPi, type Vec } from './geometry';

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
  /** The plane of the body the arms turn in. */
  plane: Plane;
  faults: Record<ArmCircleFault, number>;
}

/** Elbow angle under which the arms count as bent. */
export const ARMS_STRAIGHT = 145;
/** Wrist distance from the shoulder, as a share of arm length, under which a circle is small. */
export const CIRCLE_RADIUS = 0.6;
/** Torso tilt (degrees) beyond which the person is not standing, so not circling arms. */
export const UPRIGHT_TILT = 35;
/** Angular speed (rad/s) above which the arms count as circling. */
export const CIRCLING_SPEED = 2;
/**
 * Angular speed (rad/s) under which the arms rest and a circle in progress is forgotten: the
 * loops of separate punches would otherwise add up to a circle over a round.
 */
export const CIRCLE_REST = 0.5;
/**
 * In-plane reach, as a share of arm length, under which an arm's angle in that plane is noise:
 * the wrist then sits near the plane's centre and a millimetre swings the angle by half a turn.
 */
export const PLANE_REACH = 0.25;

export type Plane = 'sagittal' | 'frontal';
const PLANES: Plane[] = ['sagittal', 'frontal'];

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

/**
 * How long (ms) an arm may be unreadable in a plane before its turn is no longer joined up. A
 * wrist that crosses the chest passes close to its shoulder as the camera sees it, so each circle
 * has a short stretch with no angle.
 */
export const BRIDGE_MS = 400;
/** The largest turn (radians) joined up over such a stretch: near half a turn has no direction. */
export const BRIDGE_TURN = 2.5;
/** How far (radians) the arms must turn back before it is a change of direction, not noise. */
export const TURN_BACK = 1.2;

/** The winding of the arms in one plane. */
class Winding {
  acc = 0;
  speed = new Ema(0.25);
  /** The furthest the arms got in the current direction. */
  private peak = 0;
  /** Each arm's last readable sample. */
  private prev = new Map<Side, PlaneSample & { t: number }>();
  /** The time of the last picture. */
  private last: number | null = null;

  /** Adds the mean angle turned by the arms read well in this plane. */
  step(arms: ArmSample[], plane: Plane, t: number): void {
    let turned = 0;
    let speed = 0;
    let n = 0;
    for (const a of arms) {
      const now = a[plane];
      if (now.radius < PLANE_REACH) continue;
      const before = this.prev.get(a.side);
      this.prev.set(a.side, { ...now, t });
      if (!before || t <= before.t) continue;
      const d = wrapPi(now.theta - before.theta);
      // Neighbouring pictures always join up, however slow the camera.
      const neighbours = before.t === this.last;
      if (!neighbours && (t - before.t > BRIDGE_MS || Math.abs(d) > BRIDGE_TURN)) continue;
      turned += d;
      speed += (d / (t - before.t)) * 1000;
      n++;
    }
    this.last = t;
    if (n === 0) return;
    if (Math.abs(this.speed.next(speed / n)) < CIRCLE_REST) {
      this.take();
      return;
    }
    this.acc += turned / n;
    // Turning back starts a new circle: what was turned the other way is dropped.
    if (this.peak === 0 || (this.acc - this.peak) * Math.sign(this.peak) > 0) this.peak = this.acc;
    else if (Math.abs(this.acc - this.peak) > TURN_BACK) {
      this.acc -= this.peak;
      this.peak = this.acc;
    }
  }

  /** Takes a counted circle off, or starts over. */
  take(circle = this.acc): void {
    this.acc -= circle;
    this.peak = this.acc;
  }

  reset(): void {
    this.prev.clear();
    this.last = null;
  }
}

/**
 * Counts arm circles and their direction. Each wrist's position around its shoulder is read in
 * two planes of the body. In the sagittal plane 0 points down, PI/2 forward and PI up, so forward
 * circles turn the angle up and backward circles down, whichever way the person faces the
 * camera. In the frontal plane 0 points down and PI/2 out to the arm's own side, so windmills
 * that rise on the outside count as forward. An arm is read in a plane only while its wrist
 * reaches out in that plane, and the arms' turns are averaged, never their positions, so arms
 * circling out of step add up instead of cancelling. A circle is counted in whichever plane
 * completes a turn first.
 */
/** The arm-circle analyser's thresholds: the constants above, or a laboratory's own values. */
export const CIRCLE_TUNING = { ARMS_STRAIGHT, CIRCLE_RADIUS, CIRCLING_SPEED };
export type CircleTuning = typeof CIRCLE_TUNING;

export class ArmCircleAnalyzer {
  constructor(readonly tuning: CircleTuning = CIRCLE_TUNING) {}

  private windings: Record<Plane, Winding> = { sagittal: new Winding(), frontal: new Winding() };
  private forward = 0;
  private backward = 0;
  private times: number[] = [];
  private faults: Record<ArmCircleFault, number> = { bentArms: 0, smallCircles: 0 };
  private bentFrames = 0;
  private smallFrames = 0;
  private frames = 0;

  update(f: PoseFrame | null): ArmCircleEvent[] {
    const t = this.tuning;
    if (!present(f) || torsoTilt(f) > UPRIGHT_TILT) {
      for (const p of PLANES) this.windings[p].reset();
      return [];
    }
    const arms = armSamples(f);
    if (arms.length === 0) return [];
    for (const p of PLANES) this.windings[p].step(arms, p, f.t);

    const plane = this.plane();
    if (Math.abs(this.windings[plane].speed.value ?? 0) >= t.CIRCLING_SPEED) {
      this.frames++;
      const radius = arms.reduce((s, a) => s + a[plane].radius, 0) / arms.length;
      const elbowAngle = arms.reduce((s, a) => s + a.elbowAngle, 0) / arms.length;
      if (elbowAngle < t.ARMS_STRAIGHT) this.bentFrames++;
      if (radius < t.CIRCLE_RADIUS) this.smallFrames++;
    }

    const events: ArmCircleEvent[] = [];
    for (;;) {
      const done = PLANES.find((p) => Math.abs(this.windings[p].acc) >= 2 * Math.PI);
      if (!done) break;
      const w = this.windings[done];
      const direction: Direction = w.acc > 0 ? 'forward' : 'backward';
      w.take(Math.sign(w.acc) * 2 * Math.PI);
      // The other plane saw the same circle from the side: it starts over, so no circle counts
      // twice.
      for (const p of PLANES) if (p !== done) this.windings[p].take();
      if (direction === 'forward') this.forward++;
      else this.backward++;
      this.times.push(f.t);
      if (this.times.length > 5) this.times.shift();
      events.push({ type: 'circle', t: f.t, direction });
      // Judge form once per circle, from the frames of that circle.
      if (this.frames > 0 && this.bentFrames / this.frames > 0.5) {
        this.faults.bentArms++;
        events.push({ type: 'fault', t: f.t, fault: 'bentArms' });
      } else if (this.frames > 0 && this.smallFrames / this.frames > 0.5) {
        this.faults.smallCircles++;
        events.push({ type: 'fault', t: f.t, fault: 'smallCircles' });
      }
      this.frames = 0;
      this.bentFrames = 0;
      this.smallFrames = 0;
    }
    return events;
  }

  /** The plane the arms turn fastest in. */
  private plane(): Plane {
    const speed = (p: Plane) => Math.abs(this.windings[p].speed.value ?? 0);
    return speed('frontal') > speed('sagittal') ? 'frontal' : 'sagittal';
  }

  snapshot(): ArmCircleSnapshot {
    const plane = this.plane();
    const s = this.windings[plane].speed.value ?? 0;
    const n = this.times.length;
    return {
      forward: this.forward,
      backward: this.backward,
      direction: Math.abs(s) < this.tuning.CIRCLING_SPEED ? null : s > 0 ? 'forward' : 'backward',
      rpm: n >= 2 ? Math.round((60000 * (n - 1)) / (this.times[n - 1] - this.times[0])) : null,
      speed: s,
      plane,
      faults: { ...this.faults },
    };
  }
}

/** The body's level axes in the world: forward, and along the shoulder line to its right. */
export function bodyAxes(f: PoseFrame): { fwd: Vec; right: Vec } {
  const w = f.world;
  const across = sub(w[LM.rShoulder], w[LM.lShoulder]);
  // Forward is perpendicular to the shoulder line in the horizontal plane, towards the nose.
  let fwd: Vec = unit({ x: -across.z, y: 0, z: across.x });
  const nose = sub(w[LM.nose], mid(w[LM.lShoulder], w[LM.rShoulder]));
  if (dot(nose, fwd) < 0) fwd = { x: -fwd.x, y: 0, z: -fwd.z };
  // Out is along the shoulder line, away from the body: to the left for the left arm.
  return { fwd, right: unit({ x: across.x, y: 0, z: across.z }) };
}

/** Every arm seen well enough, read in the sagittal and the frontal plane of the body. */
export function armSamples(f: PoseFrame): ArmSample[] {
  const { fwd, right } = bodyAxes(f);
  const out: ArmSample[] = [];
  for (const side of ['left', 'right'] as const) {
    const a = arm(f, side);
    if (a.visibility < 0.5) continue;
    const r = reach(a);
    const len = a.length || 1;
    const front = dot(r, fwd) / len;
    const outward = (side === 'left' ? -1 : 1) * dot(r, right) / len;
    const down = r.y / len;
    out.push({
      side,
      sagittal: { theta: Math.atan2(front, down), radius: Math.hypot(front, down) },
      frontal: { theta: Math.atan2(outward, down), radius: Math.hypot(outward, down) },
      elbowAngle: a.elbowAngle,
    });
  }
  return out;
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
