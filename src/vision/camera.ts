import { createPoseDetector, type Delegate, type PoseDetector } from './pose';
import {
  FrameSourceError, type FrameCallback, type FrameSource, type FrameSourceErrorCode,
} from './source';
import type { PoseFrame } from './types';

/** What requestVideoFrameCallback says about a frame: its place in the stream (s). */
type FrameMeta = { mediaTime?: number };

type VideoWithFrames = HTMLVideoElement & {
  requestVideoFrameCallback?: (cb: (now?: number, meta?: FrameMeta) => void) => number;
  cancelVideoFrameCallback?: (id: number) => void;
};

export interface CameraOptions {
  video: HTMLVideoElement;
  /** Where public/ is served, ending with a slash (import.meta.env.BASE_URL). */
  assetBase: string;
  facingMode?: 'user' | 'environment';
  /** Defaults to navigator.mediaDevices; tests pass a fake. */
  media?: Pick<MediaDevices, 'getUserMedia'>;
  /** Defaults to the MediaPipe detector. */
  loadDetector?: (assetBase: string) => Promise<PoseDetector>;
  /** Applied to every detected pose before it is handed on (the WASM One Euro filter). */
  smooth?: (frame: PoseFrame) => PoseFrame;
  /** Told when the running camera fails (frames threw, or it went away); it has stopped by then. */
  onError?: (error: FrameSourceError) => void;
  /**
   * How fast the picture plays the movement: 1 for a person in front of the camera, 0.1 for a
   * film that shows it ten times slowed (the fake camera's synthetic athlete in the tests). The
   * frames are handed on in the movement's own time, as the demo's are, so a slow pose model
   * samples a slowed film as finely as a fast one samples the real movement.
   */
  speed?: number;
  now?: () => number;
  raf?: (cb: () => void) => number;
  cancelRaf?: (id: number) => void;
}

/** Frames in a row that may fail before the camera gives up (a third of a second at 30 fps). */
export const MAX_FRAME_FAILURES = 10;

/** A moderate camera input size keeps inference responsive while preserving hand landmarks. */
export const CAMERA_WIDTH = 640;
export const CAMERA_HEIGHT = 480;
export const CAMERA_FPS = 30;

/** A frame later than this against the stream's clock (ms) means the stream's clock moved. */
export const MAX_LATE_MS = 250;
/** How far the two clocks may drift apart per frame (ms). */
const DRIFT_MS = 0.02;

/**
 * Frame times on the page's clock, spaced as the camera spaced the frames. A busy page calls back
 * late by a different amount each time, and a speed over one frame would inherit that error.
 */
export class FrameClock {
  /** The page's clock minus the stream's, as the promptest callback showed it. */
  private offset: number | null = null;
  private media = -Infinity;

  at(now: number, mediaTime?: number): number {
    const ms = (mediaTime ?? Number.NaN) * 1000;
    if (!(ms > this.media)) {
      // No stream clock, or one that stands still or starts over.
      this.offset = null;
      this.media = Number.isFinite(ms) ? ms : -Infinity;
      return now;
    }
    this.media = ms;
    const late = now - ms;
    this.offset = this.offset === null || late - this.offset > MAX_LATE_MS ? late
      : Math.min(late, this.offset + DRIFT_MS);
    return ms + this.offset;
  }
}

/** Maps a getUserMedia failure to the code the UI explains. */
export function mapMediaError(err: unknown): FrameSourceError {
  const name = (err as { name?: string } | null)?.name ?? '';
  const msg = (err as { message?: string } | null)?.message ?? String(err);
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return new FrameSourceError('denied', `camera permission denied: ${msg}`);
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') {
    return new FrameSourceError('no-camera', `no camera found: ${msg}`);
  }
  if (name === 'NotReadableError' || name === 'AbortError') {
    return new FrameSourceError('in-use', `camera is in use or unreadable: ${msg}`);
  }
  return new FrameSourceError('unsupported', `camera unavailable: ${msg}`);
}

/** The camera with the pose model: one PoseFrame (or null) per video frame. */
export class CameraSource implements FrameSource {
  readonly kind = 'camera' as const;
  delegate: Delegate | null = null;
  /** Detections per second over the last frames. */
  fps = 0;
  /** How long the last detection took (ms): the pose model's latency. */
  detectMs = 0;
  private readonly video: VideoWithFrames;
  private stream: MediaStream | null = null;
  private detector: PoseDetector | null = null;
  private running = false;
  /** Bumped by every start and stop: a start that finds it changed after an await gives up. */
  private gen = 0;
  private busy = false;
  /** The video's frame count at the last detection: a picture seen twice is not analysed twice. */
  private shown = 0;
  /** Frames in a row that threw. */
  private failures = 0;
  private lastT = 0;
  /** The page's time of the first frame: the movement's time starts there. */
  private origin: number | null = null;
  private clock = new FrameClock();
  private handle: { vfc: boolean; id: number } | null = null;
  private stamps: number[] = [];
  private onFrame!: FrameCallback;

  /** Actual negotiated capture dimensions; zero until the browser has a camera frame. */
  get videoWidth(): number {
    return this.video.videoWidth;
  }

  get videoHeight(): number {
    return this.video.videoHeight;
  }

  /** Negotiated camera frame rate, when the browser exposes it (never the inferred pose rate). */
  get videoFrameRate(): number | undefined {
    return this.stream?.getVideoTracks()[0]?.getSettings().frameRate;
  }

  constructor(private readonly opts: CameraOptions) {
    this.video = opts.video as VideoWithFrames;
  }

  async start(onFrame: FrameCallback): Promise<void> {
    if (this.running) return;
    // stop() during any await below bumps the generation: what was opened meanwhile is closed.
    const gen = ++this.gen;
    const media = this.opts.media ?? globalThis.navigator?.mediaDevices;
    if (!media || typeof media.getUserMedia !== 'function') {
      throw new FrameSourceError('unsupported', 'this browser cannot open a camera');
    }
    const load = this.opts.loadDetector ?? createPoseDetector;
    // The model loads while the person answers the permission prompt.
    const loading = load(this.opts.assetBase).then(
      (d) => ({ ok: true as const, d }),
      (e: unknown) => ({ ok: false as const, e }),
    );
    const closeModel = () => void loading.then((r) => r.ok && r.d.close());
    let stream: MediaStream;
    try {
      stream = await media.getUserMedia({
        audio: false,
        video: {
          facingMode: this.opts.facingMode ?? 'user',
          width: { ideal: CAMERA_WIDTH },
          height: { ideal: CAMERA_HEIGHT },
          frameRate: { ideal: CAMERA_FPS, max: CAMERA_FPS },
        },
      });
    } catch (e) {
      closeModel();
      throw mapMediaError(e);
    }
    const release = () => {
      stream.getTracks().forEach((track) => track.stop());
      if (this.video.srcObject === stream) this.video.srcObject = null;
    };
    if (gen !== this.gen) {
      release();
      closeModel();
      return;
    }
    // Unplugged, or its permission taken back: no frame comes any more, so none can fail. It may
    // happen before the first frame too, and play() may then never answer.
    let away = false;
    const lost = new Promise<void>((ok) => {
      for (const track of stream.getTracks()) {
        track.addEventListener('ended', () => {
          away = true;
          ok();
          if (this.stream === stream) this.fail('lost', 'the camera went away');
        });
      }
    });
    const loaded = await loading;
    if (!loaded.ok) {
      release();
      throw new FrameSourceError('model-failed', `pose model failed to load: ${String(loaded.e)}`);
    }
    if (gen !== this.gen) {
      release();
      loaded.d.close();
      return;
    }
    this.video.srcObject = stream;
    this.video.muted = true;
    this.video.playsInline = true;
    try {
      await Promise.race([this.video.play(), lost]);
    } catch (e) {
      release();
      loaded.d.close();
      if (gen !== this.gen) return;
      throw mapMediaError(e);
    }
    if (gen !== this.gen) {
      release();
      loaded.d.close();
      return;
    }
    if (away) {
      release();
      loaded.d.close();
      throw new FrameSourceError('lost', 'the camera went away before its first frame');
    }
    this.stream = stream;
    this.detector = loaded.d;
    this.delegate = loaded.d.delegate;
    this.onFrame = onFrame;
    this.running = true;
    this.schedule();
  }

  stop(): void {
    this.gen++;
    this.running = false;
    if (this.handle) {
      if (this.handle.vfc) this.video.cancelVideoFrameCallback?.(this.handle.id);
      else (this.opts.cancelRaf ?? globalThis.cancelAnimationFrame)(this.handle.id);
      this.handle = null;
    }
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
    this.video.srcObject = null;
    this.detector?.close();
    this.detector = null;
    this.stamps = [];
    this.fps = 0;
    this.shown = 0;
    this.origin = null;
  }

  /** How long ago (ms) the last frame was taken: its latency, once the analysers are done. */
  age(): number {
    return (this.opts.now ?? (() => performance.now()))() - this.lastT;
  }

  /** A page time (ms) as the movement's own time: the same, unless the picture is slowed. */
  private own(t: number): number {
    const speed = this.opts.speed ?? 1;
    if (speed === 1) return t;
    this.origin ??= t;
    return this.origin + (t - this.origin) * speed;
  }

  private fail(code: FrameSourceErrorCode, message: string): void {
    this.stop();
    this.opts.onError?.(new FrameSourceError(code, message));
  }

  private schedule(): void {
    if (typeof this.video.requestVideoFrameCallback === 'function') {
      this.handle = { vfc: true, id: this.video.requestVideoFrameCallback(
        (_now, meta) => this.tick(meta?.mediaTime)) };
    } else {
      const raf = this.opts.raf ?? globalThis.requestAnimationFrame;
      this.handle = { vfc: false, id: raf(() => this.tick()) };
    }
  }

  private tick(mediaTime?: number): void {
    if (!this.running || !this.detector) return;
    // HAVE_CURRENT_DATA: a frame to read. Skip while a detection is still running.
    // Without requestVideoFrameCallback the screen's rate drives this, often twice the camera's.
    const shown = this.handle?.vfc ? 0
      : this.video.getVideoPlaybackQuality?.().totalVideoFrames ?? 0;
    const repeated = shown > 0 && shown === this.shown;
    if (!this.busy && !repeated && this.video.readyState >= 2) {
      this.shown = shown;
      this.busy = true;
      try {
        // MediaPipe's VIDEO mode needs strictly increasing timestamps.
        const now = (this.opts.now ?? (() => performance.now()))();
        const t = Math.max(this.clock.at(now, mediaTime), this.lastT + 1);
        this.lastT = t;
        const d0 = performance.now();
        const found = this.detector.detect(this.video, t);
        this.detectMs = performance.now() - d0;
        const at = this.own(t);
        const raw = found && at !== t ? { ...found, t: at } : found;
        const frame = raw && this.opts.smooth ? this.opts.smooth(raw) : raw;
        this.measure(t);
        this.onFrame(frame, this.video, at, raw);
        this.failures = 0;
      } catch (e) {
        // One frame that throws is skipped (a busy GPU can drop one); a run of them stops the
        // camera cleanly and says so, instead of a loop that silently dies with the camera on.
        if (++this.failures >= MAX_FRAME_FAILURES) {
          this.fail('model-failed', `frames failed: ${String(e)}`);
          return;
        }
      } finally {
        this.busy = false;
      }
    }
    if (this.running) this.schedule();
  }

  private measure(t: number): void {
    this.stamps.push(t);
    if (this.stamps.length > 30) this.stamps.shift();
    const n = this.stamps.length;
    if (n >= 2) this.fps = Math.round((1000 * (n - 1)) / (this.stamps[n - 1] - this.stamps[0]));
  }
}
