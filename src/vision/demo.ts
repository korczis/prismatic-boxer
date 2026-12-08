import { programmeAt, type Segment } from '../demo/synth';
import type { FrameCallback, FrameSource } from './source';
import type { PoseFrame } from './types';

export interface DemoOptions {
  /** Playback speed: 2 plays the programme twice as fast (frame times advance twice as fast). */
  speed?: number;
  now?: () => number;
  fps?: number;
}

/** The synthetic athlete as a frame source: training without a camera. It plays a programme of
 *  segments, or any pose of time it is given (the AR pads' sparring partner). */
export class DemoSource implements FrameSource {
  readonly kind = 'demo' as const;
  private timer: ReturnType<typeof setInterval> | null = null;
  private readonly speed: number;
  private readonly now: () => number;
  private readonly fps: number;
  private readonly at: (t: number) => PoseFrame | null;

  constructor(programme: Segment[] | ((t: number) => PoseFrame | null), opts: DemoOptions = {}) {
    const p = programme;
    this.at = typeof p === 'function' ? p : (t) => programmeAt(p, t);
    this.speed = opts.speed ?? 1;
    this.now = opts.now ?? (() => performance.now());
    this.fps = opts.fps ?? 30;
  }

  async start(onFrame: FrameCallback) {
    if (this.timer) return;
    const origin = this.now();
    const emit = () => {
      // Frames carry the athlete's own time, so a faster playback is the same movement, sooner.
      const t = (this.now() - origin) * this.speed;
      onFrame(this.at(t), null, t);
    };
    emit();
    this.timer = setInterval(emit, 1000 / this.fps);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}
