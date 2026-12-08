import type { Landmark } from '../vision/types';

export interface Vec {
  x: number;
  y: number;
  z: number;
}

export const sub = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
export const add = (a: Vec, b: Vec): Vec => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
export const scale = (a: Vec, k: number): Vec => ({ x: a.x * k, y: a.y * k, z: a.z * k });
export const dot = (a: Vec, b: Vec): number => a.x * b.x + a.y * b.y + a.z * b.z;
export const norm = (a: Vec): number => Math.sqrt(dot(a, a));
export const dist = (a: Vec, b: Vec): number => norm(sub(a, b));
export const mid = (a: Vec, b: Vec): Vec => scale(add(a, b), 0.5);

export function unit(a: Vec): Vec {
  const n = norm(a);
  return n === 0 ? { x: 0, y: 0, z: 0 } : scale(a, 1 / n);
}

/** The angle at b between the rays b->a and b->c, in degrees (0..180). */
export function angleDeg(a: Vec, b: Vec, c: Vec): number {
  const u = sub(a, b);
  const v = sub(c, b);
  const n = norm(u) * norm(v);
  if (n === 0) return 0;
  const cos = Math.min(1, Math.max(-1, dot(u, v) / n));
  return (Math.acos(cos) * 180) / Math.PI;
}

/** Wraps an angle difference into (-PI, PI]. */
export function wrapPi(d: number): number {
  let r = d % (2 * Math.PI);
  if (r > Math.PI) r -= 2 * Math.PI;
  if (r <= -Math.PI) r += 2 * Math.PI;
  return r;
}

/** Missing or malformed confidence is unknown, never evidence that a joint is visible. */
export const visibility = (l: Landmark | undefined): number => {
  const confidence = l?.visibility;
  return l && Number.isFinite(l.x) && Number.isFinite(l.y) && Number.isFinite(l.z)
    && typeof confidence === 'number' && Number.isFinite(confidence)
    ? Math.max(0, Math.min(1, confidence))
    : 0;
};

/**
 * An exponential average per time, not per frame: `alpha` is the weight of a sample 1/30 s after
 * the last, so a slow phone's few frames are smoothed over the same span as a fast one's many.
 */
export class TimedEma {
  private v: number | null = null;
  private t = 0;
  constructor(private readonly alpha: number) {}
  next(x: number, t: number): number {
    const k = 1 - (1 - this.alpha) ** (Math.max(0, t - this.t) / (1000 / 30));
    this.v = this.v === null ? x : this.v + k * (x - this.v);
    this.t = t;
    return this.v;
  }
  get value(): number | null {
    return this.v;
  }
  reset(): void {
    this.v = null;
  }
}

/** The value a share `q` (0..1) of the samples lies below; the samples must not be empty. */
export function quantile(xs: readonly number[], q: number): number {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.round((s.length - 1) * q)];
}

/** Exponential moving average; the first sample sets the value. */
export class Ema {
  private v: number | null = null;
  constructor(private readonly alpha: number) {}
  next(x: number): number {
    this.v = this.v === null ? x : this.v + this.alpha * (x - this.v);
    return this.v;
  }
  get value(): number | null {
    return this.v;
  }
  reset(): void {
    this.v = null;
  }
}
