import { createServer, request, type RequestListener } from 'node:http';
import type { AddressInfo } from 'node:net';
import { LOCAL_FLAG } from '../../src/pwa/register';
import { expect, test } from './fixtures';

// Nothing leaves the device, with the service worker in control too. The pages' policy is a meta
// element (src/privacy/local.ts); a same-origin worker file does not inherit it, so a library
// running in one could send its metrics out. A real second server counts what reaches it.
//
// The site is served by a server of this test (the preview passed through, plus the worker file),
// not by page.route: a script Playwright fulfils comes from no address, and Chromium's local
// network rules then refuse its requests to 127.0.0.1 before the service worker has any say.
test.use({ serviceWorkers: 'allow', permissions: ['local-network-access'] });

/** What a metrics client does, as a worker file of this site: a read and a post. */
const PROBE = `onmessage = async ({ data }) => postMessage(await Promise.all(['GET', 'POST'].map(
  (method) => fetch(data + '/worker', { method, mode: 'no-cors' })
    .then(() => 'sent', () => 'refused'))));`;

async function listen(answer: RequestListener) {
  const server = createServer(answer);
  await new Promise<void>((done) => {
    server.listen(0, '127.0.0.1', done);
  });
  return {
    origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    close: () => {
      server.closeAllConnections();
      server.close();
    },
  };
}

test('with the service worker in control, a request to another origin fails and none leaves', async ({
  context, baseURL,
}) => {
  test.setTimeout(60_000);
  const reached: string[] = [];
  const other = await listen((req, res) => {
    reached.push(`${req.method} ${req.url}`);
    res.writeHead(200, { 'access-control-allow-origin': '*' }).end('ok');
  });
  const site = await listen((req, res) => {
    if (req.url === '/metrics-probe.js') {
      res.writeHead(200, { 'content-type': 'text/javascript' }).end(PROBE);
      return;
    }
    const { host: _, ...headers } = req.headers;
    request(new URL(req.url!, baseURL), { method: req.method, headers }, (from) => {
      res.writeHead(from.statusCode!, from.headers);
      from.pipe(res);
    }).on('error', () => res.destroy()).end();
  });
  // A page of its own: the coverage of `page` is read after the test, when `site` is gone.
  const page = await context.newPage();
  const { origin } = other;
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
    // This is the hole, and the proof that the counting server can be reached and counts.
    await page.goto(`${site.origin}/app/`);
    expect(await fromPage()).toBe('refused');
    expect(await fromWorker()).toEqual(['sent', 'sent']);
    expect([...reached].sort()).toEqual(['GET /worker', 'POST /worker']);

    reached.length = 0;
    await context.addInitScript((k) => localStorage.setItem(k, 'on'), LOCAL_FLAG);
    await page.goto(`${site.origin}/app/?controlled=1`);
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
    await page.close();
    site.close();
    other.close();
  }
});
