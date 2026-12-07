import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { LOCAL_FLAG } from '../../src/pwa/register';
import { expect, test } from './fixtures';

// Nothing leaves the device, with the service worker in control too. The pages' policy is a meta
// element (src/privacy/local.ts); a same-origin worker file does not inherit it, so a library
// running in one could send its metrics out. A real second server counts what reaches it.
test.use({ serviceWorkers: 'allow' });

test('with the service worker in control, a request to another origin fails and none leaves', async ({
  page, context,
}) => {
  test.setTimeout(60_000);
  const reached: string[] = [];
  const other = createServer((req, res) => {
    reached.push(`${req.method} ${req.url}`);
    res.writeHead(200, { 'access-control-allow-origin': '*' }).end('ok');
  });
  await new Promise<void>((done) => {
    other.listen(0, '127.0.0.1', done);
  });
  const origin = `http://127.0.0.1:${(other.address() as AddressInfo).port}`;
  // A worker file of this site that does what a metrics client does: a read and a post.
  await context.route('**/metrics-probe.js', (r) => r.fulfill({
    contentType: 'text/javascript',
    body: `onmessage = async ({ data }) => postMessage(await Promise.all(['GET', 'POST'].map(
      (method) => fetch(data + '/worker', { method, mode: 'no-cors' })
        .then(() => 'sent', () => 'refused'))));`,
  }));
  const fromWorker = () => page.evaluate((to) => new Promise((done, fail) => {
    const w = new Worker('/metrics-probe.js');
    w.onmessage = (e) => done(e.data);
    w.onerror = () => fail(new Error('the probe did not start'));
    w.postMessage(to);
  }), origin);
  const fromPage = () => page.evaluate((to) => fetch(`${to}/page`, { mode: 'no-cors' })
    .then(() => 'sent', () => 'refused'), origin);
  try {
    // Without the service worker: the page's policy holds, and the worker file walks past it.
    // This is the hole, and the proof that the counting server sees what gets out.
    await page.goto('app/');
    expect(await fromPage()).toBe('refused');
    expect(await fromWorker()).toEqual(['sent', 'sent']);
    expect([...reached].sort()).toEqual(['GET /worker', 'POST /worker']);

    reached.length = 0;
    await context.addInitScript((k) => localStorage.setItem(k, 'on'), LOCAL_FLAG);
    await page.goto('app/?controlled=1');
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
    expect(await fromPage()).toBe('refused');
    expect(await fromWorker()).toEqual(['refused', 'refused']);
    expect(reached).toEqual([]);

    // Every page the worker stores, and so serves offline, still carries the policy.
    const pages = await page.evaluate(async () => {
      const out: Array<[string, boolean]> = [];
      for (const name of (await caches.keys()).filter((k) => k.startsWith('boxer-'))) {
        const cache = await caches.open(name);
        for (const req of await cache.keys()) {
          const res = (await cache.match(req))!;
          if (!res.headers.get('content-type')?.includes('text/html')) continue;
          const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
          const csp = doc.querySelector('meta[http-equiv="Content-Security-Policy"]');
          out.push([new URL(req.url).pathname,
            csp?.getAttribute('content')?.includes("connect-src 'self'") ?? false]);
        }
      }
      return out;
    });
    expect(pages.map(([p]) => p)).toEqual(expect.arrayContaining(['/', '/app/', '/projekt/']));
    expect(pages.filter(([, ok]) => !ok)).toEqual([]);
  } finally {
    other.closeAllConnections();
    other.close();
  }
});
