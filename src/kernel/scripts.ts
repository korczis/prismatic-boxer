/**
 * The exercise scripts of content/ (ADR 0012), run by the Rust kernel compiled to WebAssembly
 * (crates/kernel/src/scripts.rs): one Rhai script per exercise, embedded in the kernel at build
 * time. There is no TypeScript twin of a script; the golden outcomes of tests/fixtures/content/
 * hold the scripts to what they must say.
 *
 * In a browser the kernel loads behind the page: nothing waits for it but the views that run the
 * analysers while they draw (`scriptsReady`). A download that fails is tried again until it
 * succeeds; a script that does not compile or fails on a frame stays off. Either is recorded
 * (`failScripts`) and shown by the page while it lasts; the exercises without a script, the timer
 * and the journal go on. In Node (the tests and the generators) the kernel is
 * read from public/wasm/ at its first use and every failure throws, so no test or document is
 * ever made of reps nobody counted (`node scripts/wasm.mjs --fetch` gets it without Rust).
 */
import { thresholds } from '../content';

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

/** The waits of the download, each read from its file under content/thresholds/ (ms). */
const { KERNEL_STALL, KERNEL_RETRY, KERNEL_RETRY_MAX } = thresholds(
  ['KERNEL_STALL', 'KERNEL_RETRY', 'KERNEL_RETRY_MAX'] as const);

/** The site's copy of the kernel. A download that brings nothing for `stall` ms is given up; one
 *  that still makes progress goes on, however slow it is. */
export async function fetchKernel(stall: number): Promise<Uint8Array<ArrayBuffer>> {
  const gone = new AbortController();
  const giveUp = () => gone.abort(new Error(`the kernel brought nothing for ${stall} ms`));
  let timer = setTimeout(giveUp, stall);
  try {
    // network: the kernel, a static file of this same site; nothing of the user is sent
    const response = await fetch(`${import.meta.env.BASE_URL}wasm/boxer_kernel.wasm`,
      { signal: gone.signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const parts: Uint8Array<ArrayBuffer>[] = [];
    const reader = response.body!.getReader();
    for (let r = await reader.read(); !r.done; r = await reader.read()) {
      parts.push(r.value);
      clearTimeout(timer);
      timer = setTimeout(giveUp, stall);
    }
    const bytes = new Uint8Array(await new Blob(parts).arrayBuffer());
    // A hotel's sign-in page answers 200 too.
    if (String.fromCharCode(...bytes.subarray(0, 4)) !== '\0asm') throw new Error('no WebAssembly');
    return bytes;
  } finally {
    clearTimeout(timer);
  }
}

const page = typeof document === 'undefined' ? null : document.documentElement;
const watchers = new Set<() => void>();
let host: ScriptHost | null = null;
let failure: string | null = null;
/** The compiled kernel behind `host`, for a worker to run its own instance of. */
let compiled: WebAssembly.Module | null = null;

/** Why the exercise scripts do not run on this page, or null. */
export const scriptFailure = (): string | null => failure;
/** Whether the page still waits for the first answer about the kernel. */
export const scriptsLoading = (): boolean => page !== null && !host && !failure;

/** The page's mark of the state (the browser tests wait for it), and everyone who watches it. */
function tell(root: HTMLElement): void {
  root.dataset.scripts = failure ? 'failed' : host ? 'ready' : 'loading';
  for (const w of watchers) w();
}

/** Records that the scripts failed and tells the page; in Node it throws. */
export function failScripts(e: unknown): void {
  if (!page) throw e;
  failure = e instanceof Error ? e.message : String(e);
  console.error(`exercise scripts (ADR 0012): ${failure}`);
  tell(page);
}

/** Calls `watch` now and whenever the scripts load, fail or recover; returns the unsubscribe. */
export function watchScripts(watch: () => void): () => void {
  watch();
  watchers.add(watch);
  return () => void watchers.delete(watch);
}

/** The kernel's scripts, or null while the page has none. */
export function scripts(): ScriptHost | null {
  // In Node (no page, no worker told otherwise) the kernel is read at its first use.
  if (!page && !host && failure === null) {
    const bytes = process.getBuiltinModule('node:fs').readFileSync('public/wasm/boxer_kernel.wasm');
    compiled = new WebAssembly.Module(bytes);
    host = scriptHost(new WebAssembly.Instance(compiled, {}));
  }
  return host;
}

/** The compiled kernel of this page (or process), or null while it has none. A module goes to a
 *  worker by postMessage; it is compiled once, not downloaded again. */
export function kernelModule(): WebAssembly.Module | null {
  scripts();
  return compiled;
}

/**
 * A worker's scripts: an instance of the page's compiled kernel, or none, with the page's reason
 * (`why`), so that the worker counts exactly what the page would.
 */
export function adoptKernel(module: WebAssembly.Module | null, why: string | null): void {
  host = module ? scriptHost(new WebAssembly.Instance(module, {})) : null;
  compiled = module;
  failure = module ? null : why ?? 'the page has no kernel';
}

/** Waits `ms`, or until the browser is back online; whether it was the latter. */
const pause = (ms: number): Promise<boolean> => new Promise((done) => {
  const end = (online: boolean) => {
    clearTimeout(timer);
    removeEventListener('online', back);
    done(online);
  };
  const back = () => end(true);
  const timer = setTimeout(() => end(false), ms);
  addEventListener('online', back);
});

/** Downloads the kernel, again and again until it is here. `answered` after the first try. */
async function download(answered: () => void): Promise<Uint8Array<ArrayBuffer>> {
  for (let tries = 0; ; tries++) {
    const wait = (ms: number) => Math.min(ms * 2 ** tries, KERNEL_RETRY_MAX);
    try {
      return await fetchKernel(wait(KERNEL_STALL));
    } catch (e) {
      failScripts(e);
      answered();
      if (await pause(wait(KERNEL_RETRY))) tries = -1;
    }
  }
}

async function load(root: HTMLElement, answered: () => void): Promise<void> {
  tell(root);
  const bytes = await download(answered);
  try {
    const kernel = await WebAssembly.instantiate(bytes, {});
    host = scriptHost(kernel.instance);
    compiled = kernel.module;
    failure = null;
    tell(root);
  } catch (e) {
    // The kernel is here and does not run: another download would not change that.
    failScripts(e);
  }
  answered();
}

/** Settles once the scripts run or the first try has failed; it never rejects. */
export const scriptsReady: Promise<void> = new Promise((answered) => {
  if (page) void load(page, answered);
  else answered();
});
