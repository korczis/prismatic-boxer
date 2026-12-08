/**
 * MediaPipe Tasks reports its own usage to Google (which task ran, how long a frame took, the
 * platform): the first report a minute after the pose model starts, the last when it closes. The
 * package has no switch for it, so the request is refused here, before it becomes one.
 */

/** Where @mediapipe/tasks-vision posts its usage report. */
export const METRICS_URL = 'https://odml.pa.googleapis.com/v1/log';

const guarded = new WeakSet<typeof fetch>();

/**
 * Answers a request to METRICS_URL with 403 on the spot; every other request passes untouched.
 * After a refusal MediaPipe's logger stops for good. Should an update move the address, the page
 * policy (src/privacy/local.ts) still blocks it and tests/e2e/local-only.spec.ts fails.
 */
export function refuseMetrics(scope: { fetch: typeof fetch } = globalThis): void {
  const send = scope.fetch;
  if (guarded.has(send)) return;
  const guard: typeof fetch = (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    if (url === METRICS_URL) return Promise.resolve(new Response(null, { status: 403 }));
    return send.call(globalThis, input, init);
  };
  guarded.add(guard);
  scope.fetch = guard;
}
