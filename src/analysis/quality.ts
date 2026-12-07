/**
 * Whether the input can carry a technique score (roadmap R09). A fist is out and back within a
 * few frames: at a low frame rate the peak falls between them, and a late pose means a starved
 * device. Punches are still counted then; their score, and so the rank, is not.
 */

/** The fewest poses per second a technique score is given at. */
export const SCORE_MIN_FPS = 24;
/** The highest 95th percentile of pose latency (ms) a technique score is given at. */
export const SCORE_MAX_LATENCY = 100;
/** Frames the signal is judged over, and how many it takes before it is judged at all. */
export const SIGNAL_FRAMES = 60;
export const SIGNAL_WARMUP = 15;

export interface Signal {
  fps: number;
  /** 95th percentile of the pose latency (ms). */
  latency: number;
  /** Whether a technique score may be given and shown; null while there is too little to judge. */
  scoreable: boolean | null;
}

/** Follows the frame rate (in the source's own time) and the latency of the poses. */
export class SignalMeter {
  private frames: Array<{ t: number; latency: number }> = [];

  push(t: number, latency: number): Signal {
    this.frames.push({ t, latency });
    if (this.frames.length > SIGNAL_FRAMES) this.frames.shift();
    return this.read();
  }

  read(): Signal {
    const n = this.frames.length;
    if (n < SIGNAL_WARMUP) return { fps: 0, latency: 0, scoreable: null };
    const span = this.frames[n - 1].t - this.frames[0].t;
    const fps = span > 0 ? Math.round((1000 * (n - 1)) / span) : 0;
    const sorted = this.frames.map((f) => f.latency).sort((a, b) => a - b);
    const latency = Math.round(sorted[Math.ceil(0.95 * n) - 1]);
    return { fps, latency, scoreable: fps >= SCORE_MIN_FPS && latency <= SCORE_MAX_LATENCY };
  }

  reset(): void {
    this.frames = [];
  }
}
