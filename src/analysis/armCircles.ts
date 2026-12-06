import { LM, type PoseFrame } from '../vision/types';
import { arm, present, torsoTilt, type Arm } from './body';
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
 * Counts arm circles and their direction. The wrist's position around the shoulder is read in
 * the body's sagittal plane: 0 points down, PI/2 forward, PI up. Forward circles turn the angle
 * up, backward circles down, whichever way the person faces the camera.
 */
export class ArmCircleAnalyzer {
  private acc = 0;
  private prev: { theta: number; t: number } | null = null;
  private speed = new Ema(0.25);
  private forward = 0;
  private backward = 0;
  private times: number[] = [];
  private faults: Record<ArmCircleFault, number> = { bentArms: 0, smallCircles: 0 };
  private bentFrames = 0;
  private smallFrames = 0;
  private frames = 0;

  update(f: PoseFrame | null): ArmCircleEvent[] {
    if (!present(f) || torsoTilt(f) > UPRIGHT_TILT) {
      this.prev = null;
      return [];
    }
    const sample = sagittal(f);
    if (!sample) return [];
    const events: ArmCircleEvent[] = [];
    if (this.prev && f.t > this.prev.t) {
      const d = wrapPi(sample.theta - this.prev.theta);
      const speed = this.speed.next((d / (f.t - this.prev.t)) * 1000);
      // A change of direction starts a new circle: what was turned the other way is dropped.
      const reversed = Math.sign(speed) !== Math.sign(this.acc);
      if (Math.abs(speed) >= CIRCLING_SPEED && reversed) this.acc = 0;
      this.acc += d;
    }
    this.prev = { theta: sample.theta, t: f.t };

    if (Math.abs(this.speed.value ?? 0) >= CIRCLING_SPEED) {
      this.frames++;
      if (sample.elbowAngle < ARMS_STRAIGHT) this.bentFrames++;
      if (sample.radius < CIRCLE_RADIUS) this.smallFrames++;
    }

    while (Math.abs(this.acc) >= 2 * Math.PI) {
      const direction: Direction = this.acc > 0 ? 'forward' : 'backward';
      this.acc -= Math.sign(this.acc) * 2 * Math.PI;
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

  snapshot(): ArmCircleSnapshot {
    const s = this.speed.value ?? 0;
    const n = this.times.length;
    return {
      forward: this.forward,
      backward: this.backward,
      direction: Math.abs(s) < CIRCLING_SPEED ? null : s > 0 ? 'forward' : 'backward',
      rpm: n >= 2 ? Math.round((60000 * (n - 1)) / (this.times[n - 1] - this.times[0])) : null,
      speed: s,
      faults: { ...this.faults },
    };
  }
}

/** The arms' angle in the sagittal plane, their reach as a share of arm length, the elbow angle. */
export function sagittal(
  f: PoseFrame,
): { theta: number; radius: number; elbowAngle: number } | null {
  const w = f.world;
  const shoulders = sub(w[LM.rShoulder], w[LM.lShoulder]);
  // Forward is perpendicular to the shoulder line in the horizontal plane, towards the nose.
  let fwd: Vec = unit({ x: -shoulders.z, y: 0, z: shoulders.x });
  const nose = sub(w[LM.nose], mid(w[LM.lShoulder], w[LM.rShoulder]));
  if (dot(nose, fwd) < 0) fwd = { x: -fwd.x, y: 0, z: -fwd.z };

  const arms = [arm(f, 'left'), arm(f, 'right')].filter((a) => a.visibility >= 0.5);
  if (arms.length === 0) return null;
  let front = 0;
  let down = 0;
  let radius = 0;
  let elbowAngle = 0;
  for (const a of arms) {
    const r = reach(a);
    const len = Math.hypot(dot(r, fwd), r.y) || 1;
    front += dot(r, fwd) / len;
    down += r.y / len;
    radius += len / (a.length || 1);
    elbowAngle += a.elbowAngle;
  }
  return {
    theta: Math.atan2(front, down),
    radius: radius / arms.length,
    elbowAngle: elbowAngle / arms.length,
  };
}

const reach = (a: Arm): Vec => sub(a.wrist, a.shoulder);
