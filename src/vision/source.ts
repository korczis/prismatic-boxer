import type { PoseFrame } from './types';

/**
 * What a source hands on per frame: the pose (null when nobody is in view), the video it came
 * from, and the frame's time in the source's own clock — a frame without a pose has a time too,
 * so whoever keeps time never has to guess it. A source that filters its poses also hands on
 * the pose before the filter, which the punches are read from.
 */
export type FrameCallback = (
  frame: PoseFrame | null,
  video: HTMLVideoElement | null,
  t: number,
  raw?: PoseFrame | null,
) => void;

/** Anything that yields poses: the camera with the pose model, or the demo athlete. */
export interface FrameSource {
  readonly kind: 'camera' | 'demo';
  /** Starts producing. Rejects with a FrameSourceError. */
  start(onFrame: FrameCallback): Promise<void>;
  stop(): void;
}

export type FrameSourceErrorCode =
  | 'unsupported' | 'denied' | 'no-camera' | 'model-failed' | 'in-use' | 'lost';

export class FrameSourceError extends Error {
  constructor(readonly code: FrameSourceErrorCode, message: string) {
    super(message);
  }
}
