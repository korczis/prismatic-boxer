/**
 * The time base of one frame source: frame times are the source's own (the camera's
 * performance.now, the demo athlete's programme time); the first frame anchors them to the
 * wall clock, so a session the coach closes gets its real start time. Every frame, with a pose
 * or without one, carries its time, so the anchor is never guessed from a previous source.
 */
export interface FrameClock {
  /** Starts a new source: forgets the anchor and the last frame time. */
  reset(): void;
  /** A frame arrived at source time `t`; returns it. */
  seen(t: number): number;
  /** The last frame's source time. */
  readonly t: number;
  /** The wall-clock moment of source time `t`. */
  wallOf(t: number): Date;
}

export function createFrameClock(wall: () => number = Date.now): FrameClock {
  let offset: number | null = null;
  let last = 0;
  return {
    reset() {
      offset = null;
      last = 0;
    },
    seen(t: number) {
      last = t;
      offset ??= wall() - t;
      return t;
    },
    get t() {
      return last;
    },
    wallOf(t: number) {
      return new Date((offset ?? wall() - last) + t);
    },
  };
}
