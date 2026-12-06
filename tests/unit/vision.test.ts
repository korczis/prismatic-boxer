import { afterEach, describe, expect, it, vi } from 'vitest';
import { PROGRAMMES } from '../../src/demo/synth';
import { CameraSource, mapMediaError } from '../../src/vision/camera';
import { DemoSource } from '../../src/vision/demo';
import { drawPose } from '../../src/vision/draw';
import { detectorFrom, toPoseFrame, type PoseDetector } from '../../src/vision/pose';
import { FrameSourceError } from '../../src/vision/source';
import { pose } from '../../src/demo/synth';
import type { PoseFrame } from '../../src/vision/types';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('pose detector', () => {
  const frame = pose('idle', 0)!;

  it('maps the first pose of a result, or nobody', () => {
    expect(toPoseFrame({ landmarks: [frame.image], worldLandmarks: [frame.world] }, 7))
      .toEqual({ t: 7, image: frame.image, world: frame.world });
    expect(toPoseFrame({ landmarks: [], worldLandmarks: [] }, 7)).toBeNull();
    expect(toPoseFrame({ landmarks: [[]], worldLandmarks: [[]] }, 7)).toBeNull();
  });

  it('runs on the GPU when it can, and on the CPU when it cannot', async () => {
    const closed: string[] = [];
    const fake = (d: string) => ({
      detectForVideo: (_v: HTMLVideoElement, t: number) =>
        ({ landmarks: [frame.image], worldLandmarks: [frame.world], t }),
      close: () => closed.push(d),
    });
    const gpu = await detectorFrom(async (d) => fake(d));
    expect(gpu.delegate).toBe('GPU');
    expect(gpu.detect({} as HTMLVideoElement, 5)?.t).toBe(5);
    gpu.close();
    const cpu = await detectorFrom(async (d) => {
      if (d === 'GPU') throw new Error('no WebGL');
      return fake(d);
    });
    expect(cpu.delegate).toBe('CPU');
    cpu.close();
    expect(closed).toEqual(['GPU', 'CPU']);
  });
});

describe('camera errors', () => {
  it('maps each getUserMedia failure to a code the UI explains', () => {
    const code = (name: string) => mapMediaError({ name, message: 'x' }).code;
    expect(code('NotAllowedError')).toBe('denied');
    expect(code('SecurityError')).toBe('denied');
    expect(code('NotFoundError')).toBe('no-camera');
    expect(code('OverconstrainedError')).toBe('no-camera');
    expect(code('NotReadableError')).toBe('in-use');
    expect(code('AbortError')).toBe('in-use');
    expect(code('TypeError')).toBe('unsupported');
    expect(mapMediaError(null).message).toContain('null');
    expect(mapMediaError(null)).toBeInstanceOf(FrameSourceError);
  });
});

/** A fake <video>, camera stream and detector, recording what the source does. */
interface RigOptions {
  vfc: boolean;
  readyState?: number;
  detect?: (t: number) => PoseFrame | null;
}

function rig(opts: RigOptions) {
  const stopped: string[] = [];
  const callbacks: Array<() => void> = [];
  const track = { stop: () => stopped.push('track') };
  const stream = { getTracks: () => [track] } as unknown as MediaStream;
  const video = {
    readyState: opts.readyState ?? 4,
    srcObject: null as unknown,
    muted: false,
    playsInline: false,
    play: vi.fn(async () => {}),
    ...(opts.vfc
      ? {
        requestVideoFrameCallback: (cb: () => void) => callbacks.push(cb),
        cancelVideoFrameCallback: (id: number) => stopped.push(`vfc:${id}`),
      }
      : {}),
  };
  const times: number[] = [];
  const detector: PoseDetector = {
    delegate: 'CPU',
    detect: (_v, t) => {
      times.push(t);
      return opts.detect ? opts.detect(t) : null;
    },
    close: () => stopped.push('detector'),
  };
  let clock = 1000;
  const media = { getUserMedia: vi.fn(async () => stream) };
  const make = (extra: Partial<ConstructorParameters<typeof CameraSource>[0]> = {}) =>
    new CameraSource({
      video: video as unknown as HTMLVideoElement,
      assetBase: '/',
      media,
      loadDetector: async () => detector,
      now: () => clock,
      raf: (cb) => callbacks.push(cb),
      cancelRaf: (id) => stopped.push(`raf:${id}`),
      ...extra,
    });
  const step = (advance = 33) => {
    clock += advance;
    callbacks.shift()?.();
  };
  const setClock = (c: number) => (clock = c);
  return { make, step, video, media, stopped, times, callbacks, setClock };
}

describe('camera source', () => {
  it('opens the camera, loads the model and detects once per video frame', async () => {
    const r = rig({ vfc: true, detect: (t) => ({ ...pose('idle', 0)!, t }) });
    const cam = r.make();
    const got: Array<[PoseFrame | null, unknown]> = [];
    await cam.start((f, v) => got.push([f, v]));
    expect(r.media.getUserMedia).toHaveBeenCalledWith({
      audio: false,
      video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
    });
    expect(r.video.srcObject).not.toBeNull();
    expect(r.video.muted && r.video.playsInline).toBe(true);
    expect(cam.delegate).toBe('CPU');
    await cam.start(() => {});
    expect(r.media.getUserMedia).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 31; i++) r.step();
    expect(got).toHaveLength(31);
    expect(got[0][1]).toBe(r.video);
    expect(cam.fps).toBe(30);
    cam.stop();
    expect(r.stopped).toEqual(['vfc:1', 'track', 'detector']);
    expect(cam.fps).toBe(0);
    cam.stop();
    r.step();
    expect(got).toHaveLength(31);
  });

  it('keeps timestamps strictly increasing even when the clock stalls or jumps back', async () => {
    const r = rig({ vfc: false });
    const cam = r.make({ facingMode: 'environment' });
    await cam.start(() => {});
    r.step(0);
    r.step(0);
    r.setClock(10);
    r.step(0);
    expect(r.times).toEqual([1000, 1001, 1002]);
    cam.stop();
    expect(r.stopped[0]).toMatch(/^raf:/);
  });

  it('waits for video data and skips a frame while a detection runs', async () => {
    const r = rig({ vfc: true, readyState: 1 });
    let inner = 0;
    const cam = r.make();
    await cam.start(() => {
      // A frame arriving during the callback (re-entrant tick) is skipped, not queued.
      if (inner++ === 0) r.callbacks.shift()?.();
    });
    r.step();
    expect(r.times).toEqual([]);
    r.video.readyState = 4;
    r.step();
    expect(r.times).toHaveLength(1);
    cam.stop();
  });

  it('reports a browser without a camera API', async () => {
    const r = rig({ vfc: true });
    const cam = r.make({ media: {} as MediaDevices });
    await expect(cam.start(() => {})).rejects.toMatchObject({ code: 'unsupported' });
    vi.stubGlobal('navigator', {});
    const bare = new CameraSource({ video: {} as HTMLVideoElement, assetBase: '/' });
    await expect(bare.start(() => {})).rejects.toMatchObject({ code: 'unsupported' });
  });

  it('reports a refused camera and releases the model loaded meanwhile', async () => {
    const r = rig({ vfc: true });
    const cam = r.make({
      media: { getUserMedia: async () => Promise.reject({ name: 'NotAllowedError' }) },
    });
    await expect(cam.start(() => {})).rejects.toMatchObject({ code: 'denied' });
    await new Promise((ok) => setTimeout(ok, 0));
    expect(r.stopped).toEqual(['detector']);
  });

  it('reports a model that fails to load and releases the camera', async () => {
    const r = rig({ vfc: true });
    const cam = r.make({ loadDetector: async () => Promise.reject(new Error('404')) });
    await expect(cam.start(() => {})).rejects.toMatchObject({ code: 'model-failed' });
    expect(r.stopped).toEqual(['track']);
  });
});

describe('demo source', () => {
  it('plays the programme at its fps, in programme time, until stopped', async () => {
    vi.useFakeTimers();
    let now = 0;
    const demo = new DemoSource(PROGRAMMES.pushups, { now: () => now, fps: 10, speed: 2 });
    const frames: Array<PoseFrame | null> = [];
    await demo.start((f, v) => {
      expect(v).toBeNull();
      frames.push(f);
    });
    await demo.start(() => frames.push(null));
    for (let i = 0; i < 5; i++) {
      now += 100;
      vi.advanceTimersByTime(100);
    }
    expect(frames.map((f) => f?.t)).toEqual([0, 200, 400, 600, 800, 1000]);
    demo.stop();
    demo.stop();
    vi.advanceTimersByTime(1000);
    expect(frames).toHaveLength(6);
    expect(demo.kind).toBe('demo');
  });

  it('defaults to real time at 30 fps', async () => {
    vi.useFakeTimers();
    const demo = new DemoSource([{ motion: 'absent', ms: 1000 }]);
    const frames: Array<PoseFrame | null> = [];
    await demo.start((f) => frames.push(f));
    vi.advanceTimersByTime(1000);
    expect(frames.length).toBeGreaterThanOrEqual(30);
    expect(frames.every((f) => f === null)).toBe(true);
    demo.stop();
  });
});

describe('drawing', () => {
  function canvas() {
    const calls: string[] = [];
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (target, key: string) =>
        key in target ? target[key] : (...args: unknown[]) => calls.push(`${key}(${args.length})`),
      set: (target, key: string, value) => {
        target[key] = value;
        calls.push(`${key}=${value}`);
        return true;
      },
    });
    return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
  }

  it('clears and stops when nobody is in view', () => {
    const { ctx, calls } = canvas();
    drawPose(ctx, null, { width: 640, height: 360, mirror: false, accent: '#d4ff3f' });
    expect(calls).toEqual(['clearRect(4)']);
  });

  it('draws bones and joints, mirrored, with highlighted joints in white', () => {
    const { ctx, calls } = canvas();
    const f = structuredClone(pose('idle', 0)!);
    delete f.image[0].visibility;
    f.image[11].visibility = 2;
    const opts = { width: 1280, height: 720, mirror: true, accent: '#d4ff3f', highlight: [13] };
    drawPose(ctx, f, opts);
    expect(calls.filter((c) => c === 'stroke(0)')).toHaveLength(14);
    expect(calls.filter((c) => c === 'fill(0)')).toHaveLength(13);
    expect(calls).toContain('fillStyle=#ffffff');
    expect(calls).toContain('lineWidth=8');
    expect(calls.at(-1)).toBe('globalAlpha=1');
  });

  it('draws unmirrored with default highlights', () => {
    const { ctx, calls } = canvas();
    drawPose(ctx, pose('idle', 0), { width: 320, height: 240, mirror: false, accent: '#fff' });
    expect(calls).toContain('lineWidth=4');
    expect(calls).not.toContain('fillStyle=#ffffff');
  });
});
