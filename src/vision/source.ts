import type { PoseFrame } from './types';

/** Anything that yields poses: the camera with the pose model, or the demo athlete. */
export interface FrameSource {
  readonly kind: 'camera' | 'demo';
  /** Starts producing; onFrame gets null when nobody is in view.
   *  Rejects with a FrameSourceError. */
  start(onFrame: (frame: PoseFrame | null, video: HTMLVideoElement | null) => void): Promise<void>;
  stop(): void;
}

export type FrameSourceErrorCode =
  | 'unsupported' | 'denied' | 'no-camera' | 'model-failed' | 'in-use';

export class FrameSourceError extends Error {
  constructor(readonly code: FrameSourceErrorCode, message: string) {
    super(message);
  }
}
