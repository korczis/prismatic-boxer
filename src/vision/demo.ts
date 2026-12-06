import { programmeAt, type Segment } from '../demo/synth';
import type { FrameSource } from './source';
import type { PoseFrame } from './types';

export interface DemoOptions {
  /** Playback speed: 2 plays the programme twice as fast (frame times advance twice as fast). */
  speed?: number;
  now?: () => number;
  fps?: number;
}

/** The synthetic athlete as a frame source: training without a camera. */
export class DemoSource implements FrameSource {
  readonly kind = 'demo' as const;
  private timer: ReturnType<typeof setInterval> | null = null;
  private readonly speed: number;
  private readonly now: () => number;
  private readonly fps: number;

  constructor(private readonly programme: Segment[], opts: DemoOptions = {}) {
    this.speed = opts.speed ?? 1;
    this.now = opts.now ?? (() => performance.now());
    this.fps = opts.fps ?? 30;
  }

  async start(onFrame: (frame: PoseFrame | null, video: HTMLVideoElement | null) => void) {
    if (this.timer) return;
    const origin = this.now();
    const emit = () => {
      // Frames carry the athlete's own time, so a faster playback is the same movement, sooner.
      onFrame(programmeAt(this.programme, (this.now() - origin) * this.speed), null);
    };
    emit();
    this.timer = setInterval(emit, 1000 / this.fps);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}
