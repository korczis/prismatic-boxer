import { adoptKernel } from '../kernel/scripts';
import type { Exercise } from '../vision/types';
import { templatesOf, type Template } from './demo';

/**
 * The demo journal's worker (issue #117): runs the templates of some exercises through the
 * coach and the kernel off the page's main thread. The page sends its compiled kernel, or the
 * reason it has none, so a worker counts exactly what the page would; src/store/demo-client.ts
 * asks, src/store/demo.worker.ts is the worker's entry.
 */

export interface DemoRequest {
  exercises: Exercise[];
  kernel: WebAssembly.Module | null;
  /** Why the page has no kernel (scriptFailure()), when it has none. */
  failure: string | null;
}

export type DemoReply = { templates: Template[] } | { error: string };

/** The templates a request asks for, or why they could not be run. */
export function answer(req: DemoRequest): DemoReply {
  try {
    adoptKernel(req.kernel, req.failure);
    return { templates: templatesOf(req.exercises) };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

/** What the worker's global scope offers this module. */
export interface WorkerScope {
  onmessage: ((ev: MessageEvent<DemoRequest>) => void) | null;
  postMessage(reply: DemoReply): void;
}

/** Answers every request the scope receives. */
export function serve(scope: WorkerScope): void {
  scope.onmessage = (ev) => scope.postMessage(answer(ev.data));
}
