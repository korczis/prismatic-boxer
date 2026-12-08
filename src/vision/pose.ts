import { refuseMetrics } from '../privacy/metrics';
import type { Landmark, PoseFrame } from './types';

export type Delegate = 'GPU' | 'CPU';

export interface PoseDetector {
  readonly delegate: Delegate;
  /** The pose in the video at t (ms); t must increase strictly between calls. */
  detect(video: HTMLVideoElement, t: number): PoseFrame | null;
  close(): void;
}

/** The part of a MediaPipe PoseLandmarkerResult this app reads. */
export interface PoseResult {
  landmarks: Landmark[][];
  worldLandmarks: Landmark[][];
}

/** The first pose of a result as a PoseFrame, or null when nobody was found. */
export function toPoseFrame(result: PoseResult, t: number): PoseFrame | null {
  const image = result.landmarks[0];
  const world = result.worldLandmarks[0];
  if (!image?.length || !world?.length) return null;
  return { t, image, world };
}

/** Anything with the PoseLandmarker surface this module uses; the tests pass a fake. */
interface Landmarker {
  detectForVideo(video: HTMLVideoElement, t: number): PoseResult;
  close(): void;
}

export type LandmarkerFactory = (delegate: Delegate) => Promise<Landmarker>;

/** Creates a detector on the GPU, or on the CPU when the GPU delegate cannot start. */
export async function detectorFrom(factory: LandmarkerFactory): Promise<PoseDetector> {
  let delegate: Delegate = 'GPU';
  let landmarker: Landmarker;
  try {
    landmarker = await factory('GPU');
  } catch {
    delegate = 'CPU';
    landmarker = await factory('CPU');
  }
  return {
    delegate,
    detect: (video, t) => toPoseFrame(landmarker.detectForVideo(video, t), t),
    close: () => landmarker.close(),
  };
}

/**
 * Loads MediaPipe Pose Landmarker (full model) from the site's own assets. The library is
 * imported on demand, so pages that never open the camera never download it.
 */
export async function createPoseDetector(assetBase: string): Promise<PoseDetector> {
  refuseMetrics();
  // Needs WebAssembly (and WebGL for the GPU) in a real browser: the e2e suite runs this path.
  const { FilesetResolver, PoseLandmarker } = await import('@mediapipe/tasks-vision');
  const fileset = await FilesetResolver.forVisionTasks(`${assetBase}mediapipe/wasm`);
  return detectorFrom((delegate) => PoseLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: `${assetBase}models/pose_landmarker_full.task`, delegate },
    runningMode: 'VIDEO',
    numPoses: 1,
    minPoseDetectionConfidence: 0.5,
    minPosePresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
  }));
}
