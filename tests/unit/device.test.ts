import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createCuePlayer, CUE_PATTERNS, localCzechVoice, SPEECH_GAP,
} from '../../src/device/audio';
import { isFullscreen, toggleFullscreen } from '../../src/device/fullscreen';
import { keepAwake } from '../../src/device/wakelock';

afterEach(() => vi.unstubAllGlobals());

/** An AudioContext that records the oscillators it makes. */
function fakeAudio(state = 'suspended') {
  const tones: Array<{ type: string; ramps: number[][]; start: number; stop: number }> = [];
  const param = (ramps: number[][]) => ({
    setValueAtTime: (v: number, t: number) => ramps.push([v, t]),
    linearRampToValueAtTime: (v: number, t: number) => ramps.push([v, t]),
  });
  const ctx = {
    state,
    currentTime: 10,
    destination: {},
    resume: vi.fn(async () => {
      ctx.state = 'running';
    }),
    createOscillator: () => {
      const tone = { type: '', ramps: [] as number[][], start: 0, stop: 0 };
      tones.push(tone);
      const osc = {
        set type(v: string) {
          tone.type = v;
        },
        frequency: param(tone.ramps),
        connect: (g: unknown) => g,
        start: (t: number) => (tone.start = t),
        stop: (t: number) => (tone.stop = t),
      };
      return osc;
    },
    createGain: () => ({ gain: param([]), connect: (d: unknown) => d }),
  };
  return { ctx, tones, make: vi.fn(() => ctx as unknown as AudioContext) };
}

const ZUZANA = { name: 'Zuzana', lang: 'cs-CZ', localService: true };

describe('cue player', () => {
  it('plays each cue from the one pattern table, distinct by ear', async () => {
    const a = fakeAudio();
    let now = 0;
    const p = createCuePlayer({ context: a.make, speech: null, now: () => now });
    await p.unlock();
    expect(a.ctx.resume).toHaveBeenCalledTimes(1);
    await p.unlock();
    expect(a.ctx.resume).toHaveBeenCalledTimes(1);
    for (const cue of Object.keys(CUE_PATTERNS) as Array<keyof typeof CUE_PATTERNS>) {
      now += 1000;
      p.play(cue);
    }
    const total = Object.values(CUE_PATTERNS).reduce((s, x) => s + x.length, 0);
    expect(a.tones).toHaveLength(total);
    expect(a.tones[0]).toMatchObject({ type: 'square', start: 10.02 });
    const shapes = Object.values(CUE_PATTERNS).map((x) => JSON.stringify(x));
    expect(new Set(shapes).size).toBe(shapes.length);
    expect(a.make).toHaveBeenCalledTimes(1);
  });

  it('does not stack the same cue fired twice, and stays silent when muted', () => {
    const a = fakeAudio('running');
    let now = 0;
    const p = createCuePlayer({ context: a.make, speech: null, now: () => now });
    p.play('start');
    now = 100;
    p.play('start');
    p.play('rest');
    expect(a.tones).toHaveLength(2);
    now = 400;
    p.play('start');
    expect(a.tones).toHaveLength(3);
    p.muted = true;
    now = 5000;
    p.play('done');
    expect(a.tones).toHaveLength(3);
  });

  it('survives a browser without Web Audio', async () => {
    const p = createCuePlayer({
      context: () => {
        throw new Error('no audio');
      },
      speech: null,
    });
    await p.unlock();
    expect(() => p.play('start')).not.toThrow();
  });

  it('defaults to the window AudioContext and speechSynthesis', async () => {
    const a = fakeAudio();
    vi.stubGlobal('AudioContext', vi.fn(function () {
      return a.ctx;
    }));
    const speech = { cancel: vi.fn(), speak: vi.fn(), getVoices: () => [ZUZANA] };
    vi.stubGlobal('speechSynthesis', speech);
    vi.stubGlobal('SpeechSynthesisUtterance', function (this: { text: string }, text: string) {
      this.text = text;
    });
    const p = createCuePlayer();
    await p.unlock();
    p.play('turn');
    p.say('Ruce k bradě');
    expect(a.tones).toHaveLength(2);
    expect(speech.speak).toHaveBeenCalledTimes(1);
  });

  it('speaks Czech corrections, one at a time, at most every 2.5 s', () => {
    const spoken: Array<{ text: string; lang: string }> = [];
    const speech = {
      cancel: vi.fn(),
      getVoices: () => [ZUZANA],
      speak: (u: { text: string; lang: string }) => spoken.push(u),
    } as unknown as SpeechSynthesis;
    vi.stubGlobal('SpeechSynthesisUtterance', function (this: { text: string }, text: string) {
      this.text = text;
    });
    let now = 10_000;
    const p = createCuePlayer({ context: fakeAudio().make, speech, now: () => now });
    p.say('Ruce k bradě');
    now += SPEECH_GAP - 1;
    p.say('Zpevni střed');
    now += 1;
    p.say('Zpevni střed');
    p.muted = true;
    now += SPEECH_GAP;
    p.say('Ticho');
    expect(spoken.map((u) => [u.text, u.lang])).toEqual([
      ['Ruce k bradě', 'cs-CZ'],
      ['Zpevni střed', 'cs-CZ'],
    ]);
    expect(speech.cancel).toHaveBeenCalledTimes(2);
    expect(createCuePlayer({ speech: null }).say('x')).toBeUndefined();
  });

  it('speaks only with a Czech voice on this device, and sends an online one nothing', () => {
    const online = { name: 'Antonin Online', lang: 'cs-CZ', localService: false };
    const english = { name: 'Samantha', lang: 'en-US', localService: true };
    let voices: unknown[] = [];
    const spoken: Array<{ voice: unknown }> = [];
    const speech = {
      cancel: vi.fn(),
      getVoices: () => voices,
      speak: (u: { voice: unknown }) => spoken.push(u),
    } as unknown as SpeechSynthesis;
    vi.stubGlobal('SpeechSynthesisUtterance', function () {});
    const p = createCuePlayer({ context: fakeAudio().make, speech, now: () => 10_000 });
    for (const list of [[], [english], [online, english]]) {
      voices = list;
      p.say('Ruce k bradě');
    }
    expect(spoken).toEqual([]);
    // Silence does not use up the gap: the list may arrive late.
    voices = [online, english, ZUZANA];
    p.say('Ruce k bradě');
    expect(spoken.map((u) => u.voice)).toEqual([ZUZANA]);
    voices = [{ ...ZUZANA, lang: 'cs_CZ' }];
    expect(localCzechVoice(speech)?.lang).toBe('cs_CZ');
    expect(localCzechVoice(null)).toBeNull();
  });
});

describe('wake lock', () => {
  function doc() {
    const listeners = new Set<() => void>();
    return {
      visibilityState: 'visible' as DocumentVisibilityState,
      addEventListener: (_: string, f: () => void) => listeners.add(f),
      removeEventListener: (_: string, f: () => void) => listeners.delete(f),
      fire: () => listeners.forEach((f) => f()),
      listeners,
    };
  }

  it('holds the screen on, takes it again on return, and releases', async () => {
    const released: number[] = [];
    let n = 0;
    const wakeLock = {
      request: vi.fn(async () => {
        const id = ++n;
        return { release: async () => void released.push(id) };
      }),
    };
    const d = doc();
    const release = await keepAwake({ wakeLock, doc: d as unknown as Document });
    expect(wakeLock.request).toHaveBeenCalledWith('screen');
    d.visibilityState = 'hidden';
    d.fire();
    expect(wakeLock.request).toHaveBeenCalledTimes(1);
    d.visibilityState = 'visible';
    d.fire();
    await Promise.resolve();
    expect(wakeLock.request).toHaveBeenCalledTimes(2);
    release();
    await Promise.resolve();
    expect(released).toEqual([2]);
    expect(d.listeners.size).toBe(0);
    d.fire();
    expect(wakeLock.request).toHaveBeenCalledTimes(2);
  });

  it('carries on when the lock is refused, and is a no-op without the API', async () => {
    const d = doc();
    const refuse = { request: vi.fn(async () => Promise.reject(new Error('battery saver'))) };
    const release = await keepAwake({ wakeLock: refuse, doc: d as unknown as Document });
    expect(() => release()).not.toThrow();
    const flaky = {
      request: async () => ({ release: async () => Promise.reject(new Error('already gone')) }),
    };
    const drop = await keepAwake({ wakeLock: flaky, doc: d as unknown as Document });
    expect(() => drop()).not.toThrow();
    await Promise.resolve();
    expect((await keepAwake({ wakeLock: null, doc: d as unknown as Document }))()).toBeUndefined();
    vi.stubGlobal('navigator', {});
    expect((await keepAwake())()).toBeUndefined();
  });
});

describe('full screen', () => {
  function rig(start: Element | null, webkit = false) {
    const d = {
      fullscreenElement: null as Element | null,
      webkitFullscreenElement: null as Element | null,
      exitFullscreen: webkit ? undefined : vi.fn(async () => void (d.fullscreenElement = null)),
      webkitExitFullscreen: vi.fn(() => void (d.webkitFullscreenElement = null)),
    };
    if (webkit) d.webkitFullscreenElement = start;
    else d.fullscreenElement = start;
    return d;
  }

  it('enters and leaves full screen', async () => {
    const d = rig(null);
    const el = { requestFullscreen: vi.fn(async () => void (d.fullscreenElement = el as never)) };
    expect(await toggleFullscreen(el as unknown as HTMLElement, d as never)).toBe(true);
    expect(isFullscreen(d as never)).toBe(true);
    expect(await toggleFullscreen(el as unknown as HTMLElement, d as never)).toBe(false);
    expect(d.exitFullscreen).toHaveBeenCalled();
  });

  it('uses the WebKit names, and says no where full screen does not exist', async () => {
    const d = rig({} as Element, true);
    expect(isFullscreen(d as never)).toBe(true);
    expect(await toggleFullscreen({} as HTMLElement, d as never)).toBe(false);
    expect(d.webkitExitFullscreen).toHaveBeenCalled();
    const el = { webkitRequestFullscreen: vi.fn() };
    expect(await toggleFullscreen(el as unknown as HTMLElement, d as never)).toBe(true);
    expect(await toggleFullscreen({} as HTMLElement, rig(null) as never)).toBe(false);
  });

  it('reports the real state when the browser refuses', async () => {
    const el = { requestFullscreen: async () => Promise.reject(new Error('no gesture')) };
    expect(await toggleFullscreen(el as unknown as HTMLElement, rig(null) as never)).toBe(false);
    vi.stubGlobal('document', { fullscreenElement: {} });
    expect(isFullscreen()).toBe(true);
    expect(await toggleFullscreen({} as HTMLElement)).toBe(false);
  });
});
