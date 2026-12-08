import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PUSHUP_TUNING, PushupAnalyzer, PUSHUPS } from '../../src/analysis/pushups';
import { SQUAT_TUNING, SquatAnalyzer, SQUATS } from '../../src/analysis/squats';
import { ARM_CIRCLES } from '../../src/analysis/armCircles';
import { JUMPING_JACKS } from '../../src/analysis/jumpingJacks';
import { LUNGES } from '../../src/analysis/lunges';
import { PLANK as PLANK_DEFINITION } from '../../src/analysis/plank';
import { threshold } from '../../src/content';
import {
  failScripts, scriptFailure, scriptHost, scripts, scriptsReady,
} from '../../src/kernel/scripts';
import { corpus, outcome, squatCorpus } from './content-corpus';

// The kernel's script host from the page's side (ADR 0012): the built WebAssembly, its refusals,
// thresholds as parameters, and what happens when the kernel does not load.

const PLANK = [1, 80, 0.9, 160, 0, 175, 1];
/** Squat signals: standing upright, both knees straight and well seen, the feet level. */
const STAND = [1, 5, 170, 0.9, 170, 0.9, 0.5, 0.3, 0];

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetModules();
  vi.restoreAllMocks();
});

describe('the script host', () => {
  it('holds the push-ups and steps an instance', () => {
    expect(scriptFailure()).toBeNull();
    expect(scripts()!.ids).toContain('pushups');
    const frame = scripts()!.open('pushups').step(PLANK, 0, PUSHUPS.gauges.length);
    expect(frame).toEqual({ phase: 1, gauges: [160, 175], events: [] });
  });

  it('holds the squats and steps an instance (I042)', () => {
    expect(scripts()!.ids)
      .toEqual(['armCircles', 'jumpingJacks', 'lunges', 'plank', 'pushups', 'squats']);
    const frame = scripts()!.open('squats').step(STAND, 0, SQUATS.gauges.length);
    expect(frame).toEqual({ phase: 1, gauges: [170], events: [] });
  });

  it('holds the arm circles and steps an instance (I043): still, until the arms turn', () => {
    const arms = [0.9, 0, 1, 0, 1, 170];
    const frame = scripts()!.open('armCircles')
      .step([1, 5, ...arms, ...arms], 0, ARM_CIRCLES.gauges.length);
    expect(frame).toEqual({ phase: 0, gauges: [0], events: [] });
  });

  it('holds the lunges and steps an instance (I044): standing, no leg in front', () => {
    const frame = scripts()!.open('lunges')
      .step([1, 5, 170, 0.9, 170, 0.9, 1, 0.2, 0.5, 1, 1, 0.1, 0, 5], 0, LUNGES.gauges.length);
    expect(frame).toEqual({ phase: 1, gauges: [170, 170, Number.NaN], events: [] });
  });

  it('holds the jumping jacks and steps an instance (I045): closed, the next jack starts', () => {
    const frame = scripts()!.open('jumpingJacks')
      .step([1, 5, 30, 0.9, 30, 0.9, 0.9, 0.25, 0.25], 0, JUMPING_JACKS.gauges.length);
    expect(frame).toEqual({ phase: 1, gauges: [30, 1], events: [] });
  });

  it('holds the plank and steps an instance (I046): in line on the forearms, held from 0', () => {
    const frame = scripts()!.open('plank')
      .step([1, 80, 0.9, 1, 90, 1, 1, 175, 1, 1, 175, 0.5, 0], 0, PLANK_DEFINITION.gauges.length);
    expect(frame).toEqual({ phase: 1, gauges: [175, 0, 0, 1, 0, 0, 0], events: [] });
  });

  it('refuses an unknown script, wrong inputs and a wrong number of thresholds', () => {
    expect(() => scripts()!.open('nope')).toThrow('no script nope');
    expect(() => scripts()!.open('pushups', [1])).toThrow('1 is not its number of thresholds');
    const s = scripts()!.open('pushups');
    expect(() => s.step(new Array(33).fill(0), 0, 2)).toThrow('more than 32 inputs');
    expect(() => s.step([1], 0, 2)).toThrow('too few signals');
  });

  it('names a script that does not compile, a script error and an unknown code', () => {
    const memory = new WebAssembly.Memory({ initial: 1 });
    new Uint8Array(memory.buffer).set(new TextEncoder().encode('pushups: bad'), 64);
    let status = -1;
    let step = -3;
    const exports = {
      memory,
      kernel_script_init: () => status,
      kernel_script_error_ptr: () => 64,
      kernel_script_error_len: () => 12,
      kernel_script_caps: () => 16 << 8 | 32,
      kernel_script_count: () => 1,
      kernel_script_id_ptr: () => 64,
      kernel_script_id_len: () => 7,
      kernel_script_input_ptr: () => 128,
      kernel_script_open: () => 0,
      kernel_script_step: () => step,
    };
    const fake = { exports } as unknown as WebAssembly.Instance;
    expect(() => scriptHost(fake)).toThrow('does not compile: pushups: bad');
    const bare = { exports: {} } as unknown as WebAssembly.Instance;
    expect(() => scriptHost(bare)).toThrow('no exercise scripts');
    status = 0;
    const s = scriptHost(fake).open('pushups');
    expect(() => s.step(PLANK, 0, 2)).toThrow('pushups: a script error (pushups: bad)');
    step = -9;
    expect(() => s.step(PLANK, 0, 2)).toThrow('pushups: -9');
  });

  it('takes thresholds as parameters: a deeper bottom turns reps into partials', () => {
    const frames = Object.values(corpus());
    const total = (tuning = PUSHUP_TUNING) => frames.reduce((s, fs) => {
      const { final } = outcome(new PushupAnalyzer(tuning), fs);
      return { reps: s.reps + Number(final.reps), partials: s.partials + Number(final.partials) };
    }, { reps: 0, partials: 0 });
    const files = total();
    const deep = total({ ...PUSHUP_TUNING, PUSHUP_DOWN: 20 });
    expect(files.reps).toBeGreaterThan(0);
    expect(deep.reps).toBe(0);
    expect(deep.partials).toBeGreaterThan(files.partials);
  });

  it('takes the squat thresholds as parameters too: a deeper bottom turns squats shallow', () => {
    const frames = Object.values(squatCorpus());
    const total = (tuning = SQUAT_TUNING) => frames.reduce((s, fs) => {
      const { final } = outcome(new SquatAnalyzer(tuning), fs, ['kneeAngle']);
      return { reps: s.reps + Number(final.reps), partials: s.partials + Number(final.partials) };
    }, { reps: 0, partials: 0 });
    const files = total();
    const deep = total({ ...SQUAT_TUNING, SQUAT_DOWN: 40 });
    expect(files.reps).toBeGreaterThan(0);
    expect(deep.reps).toBe(0);
    expect(deep.partials).toBeGreaterThan(files.partials);
  });
});

describe('in Node', () => {
  it('a failure throws: no test or document is made of reps nobody counted', async () => {
    await scriptsReady;
    expect(() => failScripts(new Error('over its operation budget'))).toThrow('operation budget');
    expect(scriptFailure()).toBeNull();
  });
});

/** The modules as a page loads them: `root` is its <html>, `kernel` answers the fetch. */
async function onPage(kernel: (url: string, init: { signal: AbortSignal }) => Promise<unknown>) {
  vi.resetModules();
  // Nothing a page still waits for outlives its test.
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const root = { dataset: {} as Record<string, string> };
  vi.stubGlobal('document', { documentElement: root });
  const fetched = vi.fn(kernel);
  vi.stubGlobal('fetch', fetched);
  const win = new EventTarget();
  vi.stubGlobal('addEventListener', win.addEventListener.bind(win));
  vi.stubGlobal('removeEventListener', win.removeEventListener.bind(win));
  const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  return { root, win, fetched, logged, ...await import('../../src/kernel/scripts') };
}

const KERNEL = readFileSync('public/wasm/boxer_kernel.wasm');

/** Runs the coach over a programme of the synthetic athlete; what it counted, per exercise. */
async function counted(name: 'pushups' | 'squats' | 'lunges' | 'plank' | 'shadowbox') {
  const { Coach } = await import('../../src/analysis/coach');
  const { PROGRAMMES, programmeAt, programmeLength } = await import('../../src/demo/synth');
  const coach = new Coach();
  const p = PROGRAMMES[name];
  for (let t = 0; t < programmeLength(p); t += 1000 / 30) coach.update(programmeAt(p, t), t);
  return coach.counts(name).count;
}

/** The exports of a kernel whose scripts fail on every frame. */
const broken = () => {
  const memory = new WebAssembly.Memory({ initial: 1 });
  const ids = 'pushupssquatsarmCirclesjumpingJackslungesplank';
  new Uint8Array(memory.buffer).set(new TextEncoder().encode(ids), 64);
  return { exports: {
    memory,
    kernel_script_init: () => 0,
    kernel_script_error_ptr: () => 64,
    kernel_script_error_len: () => 7,
    kernel_script_caps: () => 16 << 8 | 32,
    kernel_script_count: () => 6,
    kernel_script_id_ptr: (i: number) => [64, 71, 77, 87, 99, 105][i],
    kernel_script_id_len: (i: number) => [7, 6, 10, 12, 6, 5][i],
    kernel_script_input_ptr: () => 128,
    kernel_script_open: () => 0,
    kernel_script_step: () => -2,
  } };
};

describe('on a page', () => {
  it('nothing waits for the kernel: shadowboxing counts, nothing fails', async () => {
    const page = await onPage(() => new Promise(() => undefined));
    expect(page.root.dataset.scripts).toBe('loading');
    expect(page.fetched).toHaveBeenCalledWith(expect.stringMatching(/wasm\/boxer_kernel\.wasm$/),
      expect.objectContaining({ signal: expect.any(AbortSignal) }));
    expect(page.scripts()).toBeNull();
    expect(await counted('shadowbox')).toBeGreaterThan(0);
    expect(await counted('plank')).toBe(0);
    expect(await counted('lunges')).toBe(0);
    expect(await counted('pushups')).toBe(0);
    expect(await counted('squats')).toBe(0);
    expect(page.scriptFailure()).toBeNull();
  });

  it('a kernel that does not load is an error the page shows; the rest counts', async () => {
    let answer = (_: Response) => undefined as void;
    const page = await onPage(() => new Promise<Response>((done) => {
      answer = done;
    }));
    const tell = vi.fn();
    const off = page.watchScripts(tell);
    expect(tell).toHaveBeenCalledTimes(1);
    expect(page.scriptsLoading()).toBe(true);
    answer(new Response('', { status: 404 }));
    await page.scriptsReady;
    expect(tell).toHaveBeenCalledTimes(2);
    expect(page.scriptsLoading()).toBe(false);
    expect(page.scriptFailure()).toBe('HTTP 404');
    expect(page.root.dataset.scripts).toBe('failed');
    expect(page.logged).toHaveBeenCalledWith(expect.stringContaining('HTTP 404'));
    // Who asks later is told at once; who left is told no more.
    const late = vi.fn();
    page.watchScripts(late);
    expect(late).toHaveBeenCalledTimes(1);
    off();
    page.failScripts('again');
    expect(tell).toHaveBeenCalledTimes(2);
    expect(late).toHaveBeenCalledTimes(2);
    expect(page.scriptFailure()).toBe('again');
    expect(await counted('shadowbox')).toBeGreaterThan(0);
    expect(await counted('plank')).toBe(0);
    expect(await counted('lunges')).toBe(0);
    expect(await counted('pushups')).toBe(0);
    expect(await counted('squats')).toBe(0);
  });

  it('a script that fails on a frame is an error the page shows; the rest counts', async () => {
    vi.spyOn(WebAssembly, 'instantiate').mockResolvedValue({ instance: broken() } as never);
    const page = await onPage(async () => new Response(KERNEL));
    await page.scriptsReady;
    expect(page.root.dataset.scripts).toBe('ready');
    expect(await counted('shadowbox')).toBeGreaterThan(0);
    expect(page.root.dataset.scripts).toBe('failed');
    // The coach runs the push-ups, the arm circles, the squats, the lunges, the jumping jacks,
    // then the plank: the last failure is what the page shows.
    expect(page.scriptFailure()).toBe('plank: over its operation budget (pushups)');
    expect(page.logged.mock.calls.map(([m]) => String(m).split(':')[1].trim()))
      .toEqual(['pushups', 'armCircles', 'squats', 'lunges', 'jumpingJacks', 'plank']);
    // Once per analyser, not once per frame.
    expect(page.logged).toHaveBeenCalledTimes(6);
    // Each coach logs its own failures.
    expect(await counted('plank')).toBe(0);
    expect(await counted('lunges')).toBe(0);
  });

  it('a kernel that is here and does not compile is not downloaded again', async () => {
    const page = await onPage(async () => new Response('\0asm, and nothing after it'));
    await page.scriptsReady;
    expect(page.scriptFailure()).toContain('WebAssembly');
    await vi.advanceTimersByTimeAsync(10 * threshold('KERNEL_RETRY_MAX'));
    expect(page.fetched).toHaveBeenCalledTimes(1);
  });

  it('a failed download is tried again, with growing waits, until push-ups count', async () => {
    const answers = [
      async () => Promise.reject(new TypeError('Failed to fetch')),
      // A hotel's sign-in page.
      async () => new Response('<!doctype html>'),
      async () => new Response(KERNEL),
    ];
    const page = await onPage(() => answers.shift()!());
    await page.scriptsReady;
    expect(page.scriptFailure()).toBe('Failed to fetch');
    const { templates } = await import('../../src/store/demo');
    const pushups = () => templates().find((t) => t.exercise === 'pushups')!.summary.count;
    expect(pushups()).toBe(0);
    const wait = threshold('KERNEL_RETRY');
    await vi.advanceTimersByTimeAsync(wait);
    expect(page.scriptFailure()).toBe('no WebAssembly');
    await vi.advanceTimersByTimeAsync(2 * wait - 1);
    expect(page.fetched).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    vi.useRealTimers();
    await vi.waitFor(() => expect(page.root.dataset.scripts).toBe('ready'));
    expect(page.scriptFailure()).toBeNull();
    expect(await counted('pushups')).toBeGreaterThan(0);
    // The demo journal does not keep the push-ups nobody counted.
    expect(pushups()).toBeGreaterThan(0);
  });

  it('tries again at once when the browser is back online', async () => {
    let online = false;
    const page = await onPage(async () => (online ? new Response(KERNEL)
      : Promise.reject(new TypeError('Failed to fetch'))));
    await page.scriptsReady;
    online = true;
    page.win.dispatchEvent(new Event('online'));
    vi.useRealTimers();
    await vi.waitFor(() => expect(page.root.dataset.scripts).toBe('ready'));
    expect(page.fetched).toHaveBeenCalledTimes(2);
  });

  it('lets a slow download go on, and gives up one that brings nothing', async () => {
    const stall = threshold('KERNEL_STALL');
    const bodies: ReadableStreamDefaultController<Uint8Array>[] = [];
    const page = await onPage(async (_: string, { signal }: { signal: AbortSignal }) =>
      new Response(new ReadableStream<Uint8Array>({
        start(c) {
          bodies.push(c);
          signal.addEventListener('abort', () => c.error(signal.reason));
        },
      })));
    const part = Math.ceil(KERNEL.length / 4);
    for (let i = 0; i < 3; i++) {
      await vi.advanceTimersByTimeAsync(stall - 1);
      bodies[0].enqueue(new Uint8Array(KERNEL.subarray(i * part, (i + 1) * part)));
      await vi.advanceTimersByTimeAsync(0);
    }
    expect(page.scriptsLoading()).toBe(true);
    await vi.advanceTimersByTimeAsync(stall);
    expect(page.scriptFailure()).toBe(`the kernel brought nothing for ${stall} ms`);
    // The second try is given twice the time.
    await vi.advanceTimersByTimeAsync(threshold('KERNEL_RETRY') + 2 * stall - 1);
    bodies[1].enqueue(new Uint8Array(KERNEL));
    bodies[1].close();
    vi.useRealTimers();
    await vi.waitFor(() => expect(page.root.dataset.scripts).toBe('ready'));
    expect(page.fetched).toHaveBeenCalledTimes(2);
  });

  it('without the script the landing and the entity pages still stand', async () => {
    const page = await onPage(async () => new Response('', { status: 404 }));
    await page.scriptsReady;
    const { LiveDiagnosis } = await import('../../src/landing/live');
    const { PROGRAMMES } = await import('../../src/demo/synth');
    const { frame, diagnosis } = new LiveDiagnosis(PROGRAMMES.pushups).step(5000);
    expect(frame).not.toBeNull();
    expect(diagnosis).toEqual({ detected: null, count: 0, faults: [] });
    const { exerciseOfMotion } = await import('../../src/entities/derive');
    expect(exerciseOfMotion('pushups')).toBeNull();
    expect(exerciseOfMotion('squats')).toBeNull();
    expect(exerciseOfMotion('lunges')).toBeNull();
    expect(exerciseOfMotion('plank')).toBeNull();
    expect(exerciseOfMotion('shadowbox')).toBe('shadowbox');
    const { buildWorld } = await import('../../src/entities/registry');
    const world = buildWorld({ sessions: [] });
    expect(world.broken).toEqual([]);
    expect(world.kinds.flatMap((k) => world.rows(k.id)).flatMap((e) => e.charts)
      .filter((c) => c.title.includes('undefined'))).toEqual([]);
  });
});
