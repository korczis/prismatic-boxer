import { armSamples } from '../analysis/armCircles';
import { present } from '../analysis/body';
import type { Coach } from '../analysis/coach';
import type { PoseFrame } from '../vision/types';

/** Percentiles of a timed step, milliseconds. */
export interface Timing {
  p50: number;
  p95: number;
  p99: number;
}

/** What the page measures around the kernel: frames, timings, the analysers' own state. */
export interface Telemetry {
  /** Frames the source delivered with a pose, and without one. */
  posed: number;
  missed: number;
  /** 1 when the analysers' present() holds, else 0. */
  present: number;
  /** 1 while the coach sees shadowboxing: only then is a fast hand a punch. */
  boxing: number;
  /** The arm-circle analyser's speed (rad/s, signed) and the arms' best in-plane reach. */
  circling: number;
  reach: number;
  detect: Timing;
  smooth: Timing;
  biomech: Timing;
  draw: Timing;
  frame: Timing;
  /** p50 of the TypeScript twin over p50 of the kernel in use, on the same frames. */
  speedup: number;
}

/** How many samples each timing keeps: eight seconds at 30 fps, four at 60. */
export const WINDOW = 240;

/** p-th percentile (0..100), nearest rank, of the first `n` values of `xs`. */
export function percentile(xs: Float64Array, n: number, p: number, scratch: Float64Array): number {
  if (n === 0) return 0;
  const s = scratch.subarray(0, n);
  s.set(xs.subarray(0, n));
  s.sort();
  return s[Math.min(n - 1, Math.max(0, Math.ceil((p / 100) * n) - 1))];
}

/** A fixed ring of durations; its percentiles are computed only when asked. */
export class Ring {
  private readonly xs = new Float64Array(WINDOW);
  private readonly scratch = new Float64Array(WINDOW);
  private head = 0;
  private n = 0;

  push(ms: number): void {
    this.xs[this.head] = ms;
    this.head = (this.head + 1) % WINDOW;
    if (this.n < WINDOW) this.n++;
  }

  get size(): number {
    return this.n;
  }

  timing(): Timing {
    const q = (p: number) => percentile(this.xs, this.n, p, this.scratch);
    return { p50: q(50), p95: q(95), p99: q(99) };
  }

  clear(): void {
    this.head = this.n = 0;
  }
}

export const TIMED = ['detect', 'smooth', 'biomech', 'draw', 'frame', 'twin'] as const;
export type Timed = (typeof TIMED)[number];

/** The page's telemetry: counters, timing rings, and a snapshot for the metric table. */
export class Recorder {
  posed = 0;
  missed = 0;
  present = 0;
  boxing = 0;
  circling = 0;
  reach = 0;
  readonly rings = Object.fromEntries(TIMED.map((k) => [k, new Ring()])) as Record<Timed, Ring>;

  time(step: Timed, ms: number): void {
    this.rings[step].push(ms);
  }

  /** Runs a step and records how long it took. */
  timed<T>(step: Timed, run: () => T): T {
    const t0 = performance.now();
    const out = run();
    this.time(step, performance.now() - t0);
    return out;
  }

  /** Reads what the analysers make of a frame, without changing them. */
  observe(frame: PoseFrame | null, coach: Coach | null): void {
    if (frame) this.posed++;
    else this.missed++;
    this.present = present(frame) ? 1 : 0;
    this.boxing = (coach?.exercise ?? coach?.detectedExercise) === 'shadowbox' ? 1 : 0;
    this.circling = coach?.armCircles.snapshot().speed ?? 0;
    let reach = 0;
    if (present(frame)) {
      for (const a of armSamples(frame)) {
        reach = Math.max(reach, a.sagittal.radius, a.frontal.radius);
      }
    }
    this.reach = reach;
  }

  snapshot(): Telemetry {
    const t = (k: Timed) => this.rings[k].timing();
    const twin = t('twin').p50;
    const kernel = t('biomech').p50;
    return {
      posed: this.posed,
      missed: this.missed,
      present: this.present,
      boxing: this.boxing,
      circling: this.circling,
      reach: this.reach,
      detect: t('detect'),
      smooth: t('smooth'),
      biomech: t('biomech'),
      draw: t('draw'),
      frame: t('frame'),
      speedup: twin > 0 && kernel > 0 ? twin / kernel : 0,
    };
  }

  reset(): void {
    this.posed = this.missed = this.present = this.boxing = this.circling = this.reach = 0;
    for (const r of Object.values(this.rings)) r.clear();
  }
}

/** A telemetry with nothing measured yet. */
export const EMPTY: Telemetry = new Recorder().snapshot();
