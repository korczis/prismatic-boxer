import { afterEach, describe, expect, it, vi } from 'vitest';
import { PUSHUP_TUNING, PushupAnalyzer, PUSHUPS } from '../../src/analysis/pushups';
import {
  failScripts, scriptFailure, scriptHost, scripts, scriptsReady,
} from '../../src/kernel/scripts';
import { corpus, outcome } from './pushup-corpus';

// The kernel's script host from the page's side (ADR 0012): the built WebAssembly, its refusals,
// thresholds as parameters, and what happens when the kernel does not load.

const PLANK = [1, 80, 0.9, 160, 0, 175, 1];

afterEach(() => {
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

  it('refuses an unknown script, wrong inputs and a wrong number of thresholds', () => {
    expect(() => scripts()!.open('nope')).toThrow('no script nope');
    expect(() => scripts()!.open('pushups', [1])).toThrow('1 is not its number of thresholds');
    const s = scripts()!.open('pushups');
    expect(() => s.step(new Array(17).fill(0), 0, 2)).toThrow('more than 16 inputs');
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
      return { reps: s.reps + final.reps, partials: s.partials + final.partials };
    }, { reps: 0, partials: 0 });
    const files = total();
    const deep = total({ ...PUSHUP_TUNING, PUSHUP_DOWN: 20 });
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
async function onPage(kernel: () => Promise<unknown>) {
  vi.resetModules();
  const root = { dataset: {} as Record<string, string> };
  vi.stubGlobal('document', { documentElement: root });
  const fetched = vi.fn(kernel);
  vi.stubGlobal('fetch', fetched);
  const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  return { root, fetched, logged, ...await import('../../src/kernel/scripts') };
}

/** Runs the coach over a programme of the synthetic athlete; what it counted, per exercise. */
async function counted(name: 'pushups' | 'squats') {
  const { Coach } = await import('../../src/analysis/coach');
  const { PROGRAMMES, programmeAt, programmeLength } = await import('../../src/demo/synth');
  const coach = new Coach();
  const p = PROGRAMMES[name];
  for (let t = 0; t < programmeLength(p); t += 1000 / 30) coach.update(programmeAt(p, t), t);
  return coach.counts(name).count;
}

/** The exports of a kernel whose push-ups fail on every frame. */
const broken = () => {
  const memory = new WebAssembly.Memory({ initial: 1 });
  new Uint8Array(memory.buffer).set(new TextEncoder().encode('pushups'), 64);
  return { exports: {
    memory,
    kernel_script_init: () => 0,
    kernel_script_error_ptr: () => 64,
    kernel_script_error_len: () => 7,
    kernel_script_caps: () => 16 << 8 | 32,
    kernel_script_count: () => 1,
    kernel_script_id_ptr: () => 64,
    kernel_script_id_len: () => 7,
    kernel_script_input_ptr: () => 128,
    kernel_script_open: () => 0,
    kernel_script_step: () => -2,
  } };
};

describe('on a page', () => {
  it('nothing waits for the kernel: squats count while it loads, and nothing has failed', async () => {
    const page = await onPage(() => new Promise(() => undefined));
    expect(page.root.dataset.scripts).toBe('loading');
    expect(page.fetched).toHaveBeenCalledWith(expect.stringMatching(/wasm\/boxer_kernel\.wasm$/),
      expect.objectContaining({ signal: expect.any(AbortSignal) }));
    expect(page.scripts()).toBeNull();
    expect(await counted('squats')).toBeGreaterThan(0);
    expect(await counted('pushups')).toBe(0);
    expect(page.scriptFailure()).toBeNull();
  });

  it('a kernel that does not load is an error the page shows; the rest counts', async () => {
    let answer = (_: Response) => undefined as void;
    const page = await onPage(() => new Promise<Response>((done) => {
      answer = done;
    }));
    const tell = vi.fn();
    const off = page.watchScripts(tell);
    expect(tell).not.toHaveBeenCalled();
    answer(new Response('', { status: 404 }));
    await page.scriptsReady;
    expect(tell).toHaveBeenCalledTimes(1);
    expect(page.scriptFailure()).toBe('HTTP 404');
    expect(page.root.dataset.scripts).toBe('failed');
    expect(page.logged).toHaveBeenCalledWith(expect.stringContaining('HTTP 404'));
    // Who asks later is told at once; who left is told no more.
    const late = vi.fn();
    page.watchScripts(late);
    expect(late).toHaveBeenCalledTimes(1);
    off();
    page.failScripts('again');
    expect(tell).toHaveBeenCalledTimes(1);
    expect(page.scriptFailure()).toBe('again');
    expect(await counted('squats')).toBeGreaterThan(0);
    expect(await counted('pushups')).toBe(0);
  });

  it('a script that fails on a frame is an error the page shows; the rest counts', async () => {
    vi.spyOn(WebAssembly, 'instantiate').mockResolvedValue({ instance: broken() } as never);
    const page = await onPage(async () => new Response(new Uint8Array(8)));
    await page.scriptsReady;
    expect(page.root.dataset.scripts).toBe('ready');
    expect(await counted('squats')).toBeGreaterThan(0);
    expect(page.root.dataset.scripts).toBe('failed');
    expect(page.scriptFailure()).toBe('pushups: over its operation budget (pushups)');
    // Once per analyser, not once per frame.
    expect(page.logged).toHaveBeenCalledTimes(1);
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
    expect(exerciseOfMotion('squats')).toBe('squats');
    const { buildWorld } = await import('../../src/entities/registry');
    const world = buildWorld({ sessions: [] });
    expect(world.broken).toEqual([]);
    expect(world.kinds.flatMap((k) => world.rows(k.id)).flatMap((e) => e.charts)
      .filter((c) => c.title.includes('undefined'))).toEqual([]);
  });
});
