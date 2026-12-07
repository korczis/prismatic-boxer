/**
 * The exercise scripts of content/ (ADR 0012), run by the Rust kernel compiled to WebAssembly
 * (crates/kernel/src/scripts.rs): one Rhai script per exercise, embedded in the kernel at build
 * time. There is no TypeScript twin of a script: when the kernel does not load, the analysers
 * that need it say so (`scripts()` throws with the reason) instead of counting with something
 * else. The golden outcomes of tests/fixtures/content/ hold the scripts to what they must say.
 *
 * This module loads its own instance of the kernel when it is first imported (top-level await),
 * so every analyser that imports it can step synchronously: from the site in a browser, from
 * public/wasm/boxer_kernel.wasm in Node, for the tests and the generators (`node scripts/wasm.mjs
 * --fetch` puts it there without a Rust build).
 */

/** Why the kernel refused a frame (crates/kernel/src/scripts.rs, StepError). */
export const STEP_ERRORS: Readonly<Record<number, string>> = {
  [-1]: 'no such instance',
  [-2]: 'over its operation budget',
  [-3]: 'a script error',
  [-4]: 'too few signals',
  [-5]: 'too many events in one frame',
};

/** Event kinds of a frame's output. */
export const EVENT = { rep: 1, partial: 2, fault: 3 } as const;

export interface ScriptEvent {
  kind: number;
  a: number;
  b: number;
}

/** What one frame of a script reported. */
export interface ScriptFrame {
  /** Index into the interface's phases; -1 when the script showed none. */
  phase: number;
  /** One value per gauge of the interface; NaN when not shown on this frame. */
  gauges: number[];
  events: ScriptEvent[];
}

/** One analyser's instance of a script: its own variables, kept in the kernel. */
export interface ScriptInstance {
  /** One frame at `t` (ms) over the interface's signals in order; throws on a refused frame. */
  step(input: ArrayLike<number>, t: number, gauges: number): ScriptFrame;
}

export interface ScriptHost {
  /** The scripts the kernel holds, by id. */
  readonly ids: readonly string[];
  /** An instance with the files' thresholds, or with `tuned`, one value per threshold. */
  open(id: string, tuned?: ArrayLike<number>): ScriptInstance;
}

interface ScriptExports {
  memory: WebAssembly.Memory;
  kernel_script_init(): number;
  kernel_script_count(): number;
  kernel_script_id_ptr(i: number): number;
  kernel_script_id_len(i: number): number;
  kernel_script_open(i: number, tuned: number): number;
  kernel_script_close(handle: number): void;
  kernel_script_input_ptr(): number;
  kernel_script_out_ptr(): number;
  kernel_script_caps(): number;
  kernel_script_step(handle: number, t: number, inputLength: number): number;
  kernel_script_error_ptr(): number;
  kernel_script_error_len(): number;
}

/** The scripts of an instantiated kernel; throws when it has none or one does not compile. */
export function scriptHost(instance: WebAssembly.Instance): ScriptHost {
  const k = instance.exports as unknown as ScriptExports;
  if (typeof k.kernel_script_init !== 'function') {
    throw new Error('the kernel module carries no exercise scripts; rebuild it');
  }
  const text = (ptr: number, len: number) =>
    new TextDecoder().decode(new Uint8Array(k.memory.buffer, ptr, len));
  const error = () => text(k.kernel_script_error_ptr(), k.kernel_script_error_len());
  const status = k.kernel_script_init();
  if (status !== 0) throw new Error(`a script of the kernel does not compile: ${error()}`);
  const caps = k.kernel_script_caps();
  const inputCap = caps >>> 8;
  const outCap = caps & 0xff;
  const ids = Array.from({ length: k.kernel_script_count() },
    (_, i) => text(k.kernel_script_id_ptr(i), k.kernel_script_id_len(i)));
  const send = (id: string, values: ArrayLike<number>) => {
    if (values.length > inputCap) throw new Error(`${id}: more than ${inputCap} inputs`);
    new Float64Array(k.memory.buffer, k.kernel_script_input_ptr(), values.length).set(values);
  };
  // An analyser the page forgets frees its instance in the kernel.
  // untested: runs only when the garbage collector frees an analyser
  const freed = new FinalizationRegistry<number>((h) => k.kernel_script_close(h));
  return {
    ids,
    open(id, tuned = []) {
      const i = ids.indexOf(id);
      if (i < 0) throw new Error(`the kernel holds no script ${id}; rebuild it`);
      send(id, tuned);
      const handle = k.kernel_script_open(i, tuned.length);
      if (handle < 0) throw new Error(`${id}: ${tuned.length} is not its number of thresholds`);
      const instance: ScriptInstance = {
        step(input, t, gauges) {
          send(id, input);
          const code = k.kernel_script_step(handle, t, input.length);
          if (code !== 0) {
            throw new Error(`${id}: ${STEP_ERRORS[code] ?? code}`
              + `${code === -2 || code === -3 ? ` (${error()})` : ''}`);
          }
          // Read after the step: a script's allocations may have grown (and detached) memory.
          const out = new Float64Array(k.memory.buffer, k.kernel_script_out_ptr(), outCap);
          const at = 1 + gauges + 1;
          return {
            phase: out[0],
            gauges: Array.from(out.subarray(1, 1 + gauges)),
            events: Array.from({ length: out[at - 1] }, (_, e) =>
              ({ kind: out[at + 3 * e], a: out[at + 3 * e + 1], b: out[at + 3 * e + 2] })),
          };
        },
      };
      freed.register(instance, handle);
      return instance;
    },
  };
}

/** How long a page waits for the kernel before it goes on without counting. */
const KERNEL_TIMEOUT_MS = 15_000;

/** The kernel's bytes: the built file in Node, the site's copy in a browser. */
export async function kernelBytes(): Promise<BufferSource> {
  if (typeof window === 'undefined') {
    const fs = 'node:fs';
    const { readFileSync } = (await import(/* @vite-ignore */ fs)) as typeof import('node:fs');
    return readFileSync('public/wasm/boxer_kernel.wasm');
  }
  // The page waits for this module, so a request that hangs gives up and the page says so.
  // network: the kernel, a static file of this same site; nothing of the user is sent
  const response = await fetch(`${import.meta.env.BASE_URL}wasm/boxer_kernel.wasm`,
    { signal: AbortSignal.timeout(KERNEL_TIMEOUT_MS) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.arrayBuffer();
}

/** Instantiates the kernel's scripts, or says why it could not. */
export async function loadScripts(
  bytes: Promise<BufferSource>,
): Promise<{ host: ScriptHost | null; failure: string | null }> {
  try {
    const { instance } = await WebAssembly.instantiate(await bytes, {});
    return { host: scriptHost(instance), failure: null };
  } catch (e) {
    return { host: null, failure: e instanceof Error ? e.message : String(e) };
  }
}

const loaded = await loadScripts(kernelBytes());

/** Why the kernel's scripts are not available, or null when they are. */
export const scriptFailure = (): string | null => loaded.failure;

/** The kernel's scripts; throws, saying why, when the kernel did not load. */
export function scripts(): ScriptHost {
  if (!loaded.host) {
    throw new Error('exercise scripts run in the WebAssembly kernel (ADR 0012), which did not '
      + `load: ${loaded.failure}`);
  }
  return loaded.host;
}
