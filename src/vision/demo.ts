import { programmeAt, type Segment } from '../demo/synth';
import type { FrameCallback, FrameSource } from './source';
import type { PoseFrame } from './types';

export interface DemoOptions {
  /** Playback speed: 2 plays the programme twice as fast. The movement is still sampled `fps`
   *  times a second of its own time: a faster playback delivers more frames, not sparser ones. */
  speed?: number;
  now?: () => number;
  /** Poses a second of movement: the camera the demo stands in for. Below speed 1 the frames
   *  still come at least this often on the wall clock, so slow motion stays smooth. */
  fps?: number;
}

/** Poses a second of movement the demo delivers unless told otherwise: a phone camera's rate.
 *  Every e2e spec that expects a count from the demo relies on it being at or above the
 *  exercise's counting limit (tests/unit/gate.test.ts holds it there). */
export const DEMO_FPS = 30;

/** Frames one timer tick may catch up on after a stall (a busy page, a hidden tab, a test that
 *  jumps the clock). Past it the playback falls behind the wall clock, so the movement is never
 *  sampled sparser than the demo's rate. Half a second of movement at 30 fps. */
export const MAX_BURST = 15;

/**
 * The frame clock of the demo: frame k carries the athlete's time k · step, exactly, however
 * late the page's timer fires. `step` is one frame of movement at `fps`, shortened by a speed
 * below 1 so slow motion keeps the wall clock's rate.
 */
export function frameStep(fps: number, speed: number): number {
  return (1000 / fps) * Math.min(1, speed);
}

/** The synthetic athlete as a frame source: training without a camera. It plays a programme of
 *  segments, or any pose of time it is given (the AR pads' sparring partner). */
export class DemoSource implements FrameSource {
  readonly kind = 'demo' as const;
  private timer: ReturnType<typeof setInterval> | null = null;
  /** Bumped by every start and stop: a burst stops as soon as the source does. */
  private gen = 0;
  private readonly speed: number;
  private readonly now: () => number;
  private readonly fps: number;
  private readonly at: (t: number) => PoseFrame | null;

  constructor(programme: Segment[] | ((t: number) => PoseFrame | null), opts: DemoOptions = {}) {
    const p = programme;
    this.at = typeof p === 'function' ? p : (t) => programmeAt(p, t);
    this.speed = opts.speed && opts.speed > 0 && Number.isFinite(opts.speed) ? opts.speed : 1;
    this.now = opts.now ?? (() => performance.now());
    this.fps = opts.fps && opts.fps > 0 && Number.isFinite(opts.fps) ? opts.fps : DEMO_FPS;
  }

  async start(onFrame: FrameCallback) {
    if (this.timer) return;
    const gen = ++this.gen;
    const step = frameStep(this.fps, this.speed);
    let origin = this.now();
    let next = 0;
    const emit = () => {
      // Frames carry the athlete's own time, so a faster playback is the same movement, sooner,
      // sampled as finely: every frame whose time has come, each exactly one step on.
      let due = Math.floor(((this.now() - origin) * this.speed) / step + 1e-9);
      if (due - next >= MAX_BURST) {
        // A stall: the frames it skipped are played later, not dropped.
        origin += ((due - next - MAX_BURST + 1) * step) / this.speed;
        due = next + MAX_BURST - 1;
      }
      for (; next <= due && gen === this.gen; next++) {
        const t = next * step;
        onFrame(this.at(t), null, t);
      }
    };
    emit();
    if (gen === this.gen) this.timer = setInterval(emit, step / this.speed);
  }

  stop(): void {
    this.gen++;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}
