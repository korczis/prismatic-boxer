import { kernelModule, scriptFailure, scriptsReady } from '../kernel/scripts';
import { EXERCISES, type Exercise } from '../vision/types';
import { DEMO_SEED, demoJournal, templatesOf, type Template } from './demo';
import type { DemoReply, DemoRequest } from './demo-worker';
import type { Session } from './types';

/**
 * The demo journal off the page's main thread (issue #117). Its templates, every exercise's
 * guide motion run through the coach and the kernel, take seconds of CPU; they run in workers
 * (src/store/demo.worker.ts), the exercises split between them, while the page stays responsive.
 * The journal built from them is the one demoJournal() builds on the page: the same templates,
 * the same seeded choices.
 */

/** At most this many workers; the page keeps a core for itself. */
const WORKERS_MAX = 4;

/** The part of a Worker this module uses; the unit tests give their own. */
export interface DemoWorker {
  onmessage: ((ev: MessageEvent<DemoReply>) => void) | null;
  onerror: ((ev: ErrorEvent) => void) | null;
  postMessage(req: DemoRequest): void;
  terminate(): void;
}

export type Spawn = () => DemoWorker;

const spawnWorker: Spawn = () =>
  // network: none; the worker is this site's own module, built with the page, and sends nothing
  new Worker(new URL('./demo.worker.ts', import.meta.url), { type: 'module' });

/** How many workers this device gets: one per core past the page's own, 1 to WORKERS_MAX. */
export function workerCount(cores = globalThis.navigator?.hardwareConcurrency ?? 2): number {
  return Math.max(1, Math.min(WORKERS_MAX, cores - 1));
}

/** `exercises` in `n` contiguous parts, none empty, in their order. */
export function parts(exercises: readonly Exercise[], n: number): Exercise[][] {
  const size = Math.ceil(exercises.length / n);
  const out: Exercise[][] = [];
  for (let i = 0; i < exercises.length; i += size) out.push(exercises.slice(i, i + size));
  return out;
}

/** The templates of `exercises`, run by one worker; on the page if the worker cannot. */
function runIn(spawn: Spawn, exercises: Exercise[]): Promise<Template[]> {
  return new Promise((resolve) => {
    const w = spawn();
    const here = (why: string) => {
      w.terminate();
      console.warn(`demo journal: the worker failed (${why}); running on the page`);
      resolve(templatesOf(exercises));
    };
    w.onmessage = (ev) => {
      if ('error' in ev.data) return here(ev.data.error);
      w.terminate();
      resolve(ev.data.templates);
    };
    w.onerror = (ev) => {
      ev.preventDefault();
      here(ev.message);
    };
    w.postMessage({ exercises, kernel: kernelModule(), failure: scriptFailure() });
  });
}

let cache: { failure: string | null; templates: Promise<Template[]> } | null = null;

/**
 * Every exercise's templates, in the order templates() gives them, run in workers once the page
 * knows whether its kernel runs; run again only when that changes.
 */
export async function demoTemplates(spawn = spawnWorker, n = workerCount()):
  Promise<Template[]> {
  await scriptsReady;
  const failure = scriptFailure();
  if (!cache || cache.failure !== failure) {
    const runs = parts(EXERCISES, n).map((p) => runIn(spawn, p));
    cache = { failure, templates: Promise.all(runs).then((r) => r.flat()) };
  }
  return cache.templates;
}

/** The demo journal ending `today`, as demoJournal(today, seed), its templates run off the page. */
export async function demoJournalAsync(today: Date, seed = DEMO_SEED, spawn = spawnWorker,
  n = workerCount()): Promise<Session[]> {
  return demoJournal(today, seed, await demoTemplates(spawn, n));
}

/** Forgets the templates run so far (for the tests). */
export function forgetTemplates(): void {
  cache = null;
}
