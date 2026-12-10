import { afterEach, describe, expect, it, vi } from 'vitest';
import { PROGRAMMES } from '../../src/demo/synth';
import {
  CameraSource, FrameClock, mapMediaError, MAX_FRAME_FAILURES, MAX_LATE_MS,
} from '../../src/vision/camera';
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
  const track = Object.assign(new EventTarget(), {
    stop: () => stopped.push('track'),
    getSettings: () => ({ width: 640, height: 480, frameRate: 30 }),
  });
  const stream = { getTracks: () => [track], getVideoTracks: () => [track] } as unknown as MediaStream;
  const video = {
    readyState: opts.readyState ?? 4,
    videoWidth: 640,
    videoHeight: 480,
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
  return { make, step, track, video, media, stopped, times, callbacks, setClock };
}

describe('frame clock', () => {
  it('spaces frames as the camera did, however late the page calls back', () => {
    const c = new FrameClock();
    const late = [4, 0, 12, 7, 3, 15, 1];
    const ts = late.map((l, i) => c.at(5000 + i * 40 + l, 2 + i * 0.04));
    const gaps = ts.slice(2).map((t, i) => t - ts[i + 1]);
    for (const g of gaps) expect(Math.abs(g - 40)).toBeLessThan(0.1);
    ts.forEach((t, i) => expect(t).toBeLessThanOrEqual(5000 + i * 40 + late[i]));
  });

  it('falls back to the page when the stream has no clock, stops or starts over', () => {
    const c = new FrameClock();
    expect(c.at(100)).toBe(100);
    expect(c.at(140, 1)).toBe(140);
    expect(c.at(190, 1)).toBe(190);
    expect(c.at(230, 1.04)).toBe(230);
    expect(c.at(270, 0)).toBe(270);
    expect(c.at(310, 0.04)).toBe(310);
    // The page slept: the stream's clock is taken anew instead of dating the frame in the past.
    expect(c.at(350 + MAX_LATE_MS + 1, 0.08)).toBe(350 + MAX_LATE_MS + 1);
  });
});

describe('camera source', () => {
  it('analyses a picture once when the screen asks for it twice', async () => {
    const r = rig({ vfc: false });
    let shown = 0;
    Object.assign(r.video, { getVideoPlaybackQuality: () => ({ totalVideoFrames: shown }) });
    const cam = r.make();
    await cam.start(() => {});
    for (let i = 0; i < 10; i++) {
      shown = 1 + Math.floor(i / 2);
      r.step(17);
    }
    expect(r.times).toHaveLength(5);
    cam.stop();
  });

  it('opens the camera, loads the model and detects once per video frame', async () => {
    const r = rig({ vfc: true, detect: (t) => ({ ...pose('idle', 0)!, t }) });
    const cam = r.make();
    const got: Array<[PoseFrame | null, unknown]> = [];
    await cam.start((f, v) => got.push([f, v]));
    expect(r.media.getUserMedia).toHaveBeenCalledWith({
      audio: false,
      video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 },
        frameRate: { ideal: 30, max: 30 } },
    });
    expect(r.video.srcObject).not.toBeNull();
    expect(r.video.muted && r.video.playsInline).toBe(true);
    expect([cam.videoWidth, cam.videoHeight, cam.videoFrameRate]).toEqual([640, 480, 30]);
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

  it('stopped while the model still loads, it closes what opened meanwhile', async () => {
    const r = rig({ vfc: true });
    let loaded!: (d: PoseDetector) => void;
    const detector: PoseDetector = {
      delegate: 'GPU', detect: () => null, close: () => r.stopped.push('late-detector'),
    };
    const cam = r.make({ loadDetector: () => new Promise((ok) => { loaded = ok; }) });
    const starting = cam.start(() => {});
    await new Promise((ok) => setTimeout(ok, 0));
    cam.stop();
    loaded(detector);
    await starting;
    expect(r.stopped).toContain('track');
    expect(r.stopped).toContain('late-detector');
    expect(r.video.srcObject).toBeNull();
    expect(r.callbacks).toHaveLength(0);
  });

  it('stopped while asking for the camera, it closes the stream that arrives', async () => {
    const r = rig({ vfc: true });
    let granted!: (s: MediaStream) => void;
    const stream = { getTracks: () => [{ stop: () => r.stopped.push('late-track') }] };
    const cam = r.make({
      media: { getUserMedia: () => new Promise<MediaStream>((ok) => { granted = ok; }) },
    });
    const starting = cam.start(() => {});
    cam.stop();
    granted(stream as unknown as MediaStream);
    await starting;
    await new Promise((ok) => setTimeout(ok, 0));
    expect(r.stopped).toEqual(expect.arrayContaining(['late-track', 'detector']));
    expect(r.video.srcObject).toBeNull();
  });

  it('a video that refuses to play releases the camera and the model', async () => {
    const r = rig({ vfc: true });
    r.video.play.mockRejectedValueOnce({ name: 'NotAllowedError', message: 'autoplay' });
    const cam = r.make();
    await expect(cam.start(() => {})).rejects.toMatchObject({ code: 'denied' });
    expect(r.stopped).toEqual(['track', 'detector']);
    expect(r.video.srcObject).toBeNull();
    // Stopped while play() was pending: no error, everything released.
    const s = rig({ vfc: true });
    let played!: () => void;
    s.video.play.mockImplementationOnce(() => new Promise<void>((ok) => { played = ok; }));
    const late = s.make();
    const starting = late.start(() => {});
    await new Promise((ok) => setTimeout(ok, 0));
    late.stop();
    played();
    await starting;
    expect(s.stopped).toEqual(expect.arrayContaining(['track', 'detector']));
    expect(s.callbacks).toHaveLength(0);
    // Stopped, then play() fails: still no error, nothing left open.
    const u = rig({ vfc: true });
    let refuse!: (e: unknown) => void;
    u.video.play.mockImplementationOnce(() => new Promise<void>((_, no) => { refuse = no; }));
    const third = u.make();
    const opening = third.start(() => {});
    await new Promise((ok) => setTimeout(ok, 0));
    third.stop();
    refuse({ name: 'AbortError' });
    await expect(opening).resolves.toBeUndefined();
    expect(u.stopped).toEqual(expect.arrayContaining(['track', 'detector']));
  });

  it('frames that keep throwing stop the camera cleanly and report it', async () => {
    const r = rig({ vfc: true });
    const errors: string[] = [];
    const cam = r.make({ onError: (e) => errors.push(e.code) });
    await cam.start(() => {
      throw new Error('boom');
    });
    for (let i = 1; i < MAX_FRAME_FAILURES; i++) r.step();
    // Still running: a few dropped frames are not a failure.
    expect(errors).toEqual([]);
    expect(r.callbacks).toHaveLength(1);
    r.step();
    expect(errors).toEqual(['model-failed']);
    expect(r.stopped).toEqual(expect.arrayContaining(['track', 'detector']));
    expect(r.callbacks).toHaveLength(0);
    // Without a listener the failure still stops the camera instead of escaping.
    const s = rig({ vfc: true });
    const quiet = s.make();
    await quiet.start(() => {
      throw new Error('boom');
    });
    expect(() => {
      for (let i = 0; i < MAX_FRAME_FAILURES; i++) s.step();
    }).not.toThrow();
    expect(s.stopped).toContain('track');
  });

  it('a camera that goes away stops cleanly and says so, once', async () => {
    const r = rig({ vfc: true });
    const errors: string[] = [];
    const cam = r.make({ onError: (e) => errors.push(e.code) });
    await cam.start(() => {});
    r.track.dispatchEvent(new Event('ended'));
    expect(errors).toEqual(['lost']);
    expect(r.stopped).toEqual(expect.arrayContaining(['track', 'detector']));
    expect(r.video.srcObject).toBeNull();
    // Already stopped: the same news changes nothing.
    r.track.dispatchEvent(new Event('ended'));
    expect(errors).toEqual(['lost']);
  });

  it('a camera that goes away before its first frame fails the start', async () => {
    // While the model loads.
    const r = rig({ vfc: true });
    const errors: string[] = [];
    const loading = r.make({
      onError: (e) => errors.push(e.code),
      loadDetector: async () => {
        await new Promise((ok) => setTimeout(ok, 5));
        r.track.dispatchEvent(new Event('ended'));
        return { delegate: 'CPU', detect: () => null, close: () => r.stopped.push('late') };
      },
    });
    await expect(loading.start(() => {})).rejects.toMatchObject({ code: 'lost' });
    expect(r.stopped).toEqual(['track', 'late']);
    expect(r.callbacks).toHaveLength(0);
    // While the video starts, which then never answers.
    const s = rig({ vfc: true });
    s.video.play.mockImplementation(() => {
      setTimeout(() => s.track.dispatchEvent(new Event('ended')));
      return new Promise<void>(() => {});
    });
    await expect(s.make().start(() => {})).rejects.toMatchObject({ code: 'lost' });
    expect(s.video.srcObject).toBeNull();
    // The start itself says so: no second report.
    expect(errors).toEqual([]);
  });

  it('a frame that throws now and then is skipped, the count starts over', async () => {
    const r = rig({ vfc: true });
    const errors: string[] = [];
    let n = 0;
    const cam = r.make({ onError: (e) => errors.push(e.code) });
    await cam.start(() => {
      // Every other frame fails: never ten in a row.
      if (n++ % 2 === 0) throw new Error('dropped');
    });
    for (let i = 0; i < 3 * MAX_FRAME_FAILURES; i++) r.step();
    expect(errors).toEqual([]);
    expect(r.callbacks).toHaveLength(1);
    cam.stop();
  });

  it('hands on a time with every frame, also when nobody is in view', async () => {
    const r = rig({ vfc: true });
    const cam = r.make();
    const got: Array<[PoseFrame | null, number]> = [];
    await cam.start((f, _v, t) => got.push([f, t]));
    r.step(40);
    r.step(40);
    expect(got).toEqual([[null, 1040], [null, 1080]]);
    cam.stop();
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
    const times: number[] = [];
    await demo.start((f, _v, t) => {
      frames.push(f);
      times.push(t);
    });
    vi.advanceTimersByTime(1000);
    expect(frames.length).toBeGreaterThanOrEqual(30);
    expect(frames.every((f) => f === null)).toBe(true);
    // An empty frame still carries its time.
    expect(times[0]).toBe(0);
    expect(times.at(-1)).toBeGreaterThan(900);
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

  it('draws a joint whose confidence is missing or not a number fully transparent', () => {
    const alphas = (set: (l: { visibility?: number }, i: number) => void) => {
      const { ctx, calls } = canvas();
      const f = structuredClone(pose('idle', 0)!);
      f.image.forEach(set);
      drawPose(ctx, f, { width: 640, height: 360, mirror: false, accent: '#fff' });
      expect(calls.at(-1)).toBe('globalAlpha=1');
      return new Set(calls.slice(0, -1).filter((c) => c.startsWith('globalAlpha=')));
    };
    expect(alphas((l) => delete l.visibility)).toEqual(new Set(['globalAlpha=0']));
    expect(alphas((l, i) => (l.visibility = i % 2 ? Number.NaN : -1)))
      .toEqual(new Set(['globalAlpha=0']));
    expect(alphas((l) => (l.visibility = 3))).toEqual(new Set(['globalAlpha=1']));
  });

  it('draws unmirrored with default highlights', () => {
    const { ctx, calls } = canvas();
    drawPose(ctx, pose('idle', 0), { width: 320, height: 240, mirror: false, accent: '#fff' });
    expect(calls).toContain('lineWidth=4');
    expect(calls).not.toContain('fillStyle=#ffffff');
  });
});
