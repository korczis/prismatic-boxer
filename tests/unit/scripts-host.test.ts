import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PUSHUP_TUNING, PushupAnalyzer, PUSHUPS } from '../../src/analysis/pushups';
import {
  kernelBytes, loadScripts, scriptFailure, scriptHost, scripts,
} from '../../src/kernel/scripts';
import { corpus, outcome } from './pushup-corpus';

// The kernel's script host from the page's side (ADR 0012): the built WebAssembly, its refusals,
// thresholds as parameters, and what happens when the kernel does not load.

const PLANK = [1, 80, 0.9, 160, 175, 1];

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
  vi.restoreAllMocks();
});

describe('the script host', () => {
  it('holds the push-ups and steps an instance', () => {
    expect(scriptFailure()).toBeNull();
    expect(scripts().ids).toContain('pushups');
    const frame = scripts().open('pushups').step(PLANK, 0, PUSHUPS.gauges.length);
    expect(frame).toEqual({ phase: 1, gauges: [160, 175], events: [] });
  });

  it('refuses an unknown script, wrong inputs and a wrong number of thresholds', () => {
    expect(() => scripts().open('nope')).toThrow('no script nope');
    expect(() => scripts().open('pushups', [1])).toThrow('1 is not its number of thresholds');
    const s = scripts().open('pushups');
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

describe('a kernel that does not load', () => {
  it('is refused with its reason', async () => {
    const empty = new Uint8Array([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0]);
    expect((await loadScripts(Promise.resolve(empty))).failure).toContain('no exercise scripts');
    expect(await loadScripts(Promise.reject('offline')))
      .toEqual({ host: null, failure: 'offline' });
  });

  it('comes from the site in a browser, and an HTTP error is an error', async () => {
    const wasm = readFileSync('public/wasm/boxer_kernel.wasm');
    vi.stubGlobal('window', {});
    const fetched = vi.fn(async () => new Response(wasm));
    vi.stubGlobal('fetch', fetched);
    expect((await loadScripts(kernelBytes())).failure).toBeNull();
    expect(fetched).toHaveBeenCalledWith(expect.stringMatching(/wasm\/boxer_kernel\.wasm$/),
      expect.objectContaining({ signal: expect.any(AbortSignal) }));
    vi.stubGlobal('fetch', async () => new Response('', { status: 404 }));
    expect((await loadScripts(kernelBytes())).failure).toBe('HTTP 404');
  });

  it('stops every count, and the landing athlete still moves', async () => {
    vi.resetModules();
    vi.stubGlobal('window', {});
    vi.stubGlobal('fetch', async () => new Response('', { status: 404 }));
    const { scripts: none } = await import('../../src/kernel/scripts');
    expect(() => none()).toThrow('did not load: HTTP 404');
    const { LiveDiagnosis } = await import('../../src/landing/live');
    const { PROGRAMMES } = await import('../../src/demo/synth');
    const { frame, diagnosis } = new LiveDiagnosis(PROGRAMMES.pushups).step(5000);
    expect(frame).not.toBeNull();
    expect(diagnosis).toEqual({ detected: null, count: 0, faults: [] });
    // The entity pages still stand, without a chart titled by an exercise nobody recognised.
    const { buildWorld } = await import('../../src/entities/registry');
    const world = buildWorld({ sessions: [] });
    expect(world.broken).toEqual([]);
    expect(world.kinds.flatMap((k) => world.rows(k.id)).flatMap((e) => e.charts)
      .filter((c) => c.title.includes('undefined'))).toEqual([]);
  });
});
