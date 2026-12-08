import { createHash } from 'node:crypto';
import type { APIRequestContext, Page } from '@playwright/test';
import type { SwManifest } from '../../src/pwa/precache';
import { LOCAL_FLAG } from '../../src/pwa/register';
import { expect, test } from './fixtures';

// A deploy under open pages. Build A is the build under test, really installed. Build B is made
// from it as a bundler would make the next commit: another commit and version in the code, a new
// name for every chunk that changes with them, and pages that load the new names. From then on
// the server answers 404 for A's names, as Pages does once the next build replaced them.
// Playwright does not route a worker's update check, so B arrives as a second script address for
// the same scope, which the browser installs by the same steps (installing, waiting, active);
// once "deployed", every page that registers sw.js gets that address. The server has no such
// script, so the browser's own update checks of B find nothing to install.
test.use({ serviceWorkers: 'allow' });

const NEXT = { sha: 'b'.repeat(40), version: '99.0.0' };

/** Build B: its manifest, the files that differ from A's, and A's names the server loses. */
async function nextBuild(a: SwManifest, sha: string, request: APIRequestContext, base: string) {
  const text = new Map<string, string>();
  for (const { url } of a.files) {
    if (/(?:^|\/|\.js)$/.test(url)) {
      text.set(url, await (await request.get(new URL(url, base).href)).text());
    }
  }
  const nameOf = (url: string) => url.slice(url.lastIndexOf('/') + 1);
  // The chunks that carry the commit, and every chunk that names one of those, to the end.
  const changed = new Set([...text].filter(([u, t]) => u.endsWith('.js') && t.includes(sha))
    .map(([u]) => u));
  for (let before = -1; before !== changed.size;) {
    before = changed.size;
    for (const [u, t] of text) {
      if (u.endsWith('.js') && [...changed].some((c) => t.includes(nameOf(c)))) changed.add(u);
    }
  }
  const renamed = (url: string) => url.replace(nameOf(url), `next-${nameOf(url)}`);
  const body = new Map<string, string>();
  for (const [u, was] of text) {
    let t = was;
    if (u.endsWith('.js') && was.includes(sha)) {
      t = t.replace(/(\bversion["']?\s*:\s*["'`])\d+\.\d+\.\d+/g, (_, key) => key + NEXT.version);
    }
    t = t.replaceAll(sha, NEXT.sha);
    for (const c of changed) t = t.replaceAll(nameOf(c), `next-${nameOf(c)}`);
    if (t !== was) body.set(changed.has(u) ? renamed(u) : u, t);
  }
  // The history and the pose library are lost too when the commit did not rename them.
  const lost = [...new Set([...changed, ...[...text.keys()]
    .filter((u) => /^assets\/(?:history|vision)/.test(u))])];
  const hash = (t: string) => createHash('sha256').update(t).digest('hex');
  const kept = a.files.filter((f) => !lost.includes(f.url) && !body.has(f.url));
  const manifest: SwManifest = {
    ...a, version: 'next-00000000',
    files: [...kept, ...[...body].map(([url, t]) => ({ url, hash: hash(t) }))],
  };
  return { manifest, body, lost };
}

test('after a deploy the open pages keep their build: history and camera still open', async ({
  page, context,
}, info) => {
  test.skip(info.project.name !== 'desktop', 'the worker is the same at every width');
  test.setTimeout(180_000);
  await context.addInitScript((k) => {
    localStorage.setItem(k, 'on');
    const real = ServiceWorkerContainer.prototype.register;
    ServiceWorkerContainer.prototype.register = function register(url, o) {
      return real.call(this, String(url).replace('sw.js',
        localStorage.getItem('test.deployed') ?? 'sw.js'), o);
    };
  }, LOCAL_FLAG);
  const caches = () => page.evaluate(async () => (await window.caches.keys())
    .filter((k) => k.startsWith('boxer-')));

  // `page` is the first visit: loaded from the network, its build unknown to the worker.
  await page.goto('app/');
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  const [cacheA] = await caches();
  // `known` was served by A's worker; `third` is where the visitor accepts the new version.
  const known = await context.newPage();
  expect((await known.goto('app/'))?.fromServiceWorker()).toBe(true);
  const third = await context.newPage();
  await third.goto('app/');
  await expect(third.locator('html')).toHaveAttribute('data-sw', /./);

  const worker = await (await page.request.get('sw.js')).text();
  const line = /^const __SW_MANIFEST__ = (.*);\n/.exec(worker)!;
  const a = JSON.parse(line[1]) as SwManifest;
  const version = (p: Page) => p.locator('#sidebar').getByTestId('build-version');
  const shaA = (await version(page).getAttribute('data-sha'))!;
  expect(shaA).toMatch(/^[0-9a-f]{40}$/);
  const base = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope);
  const { manifest, body, lost } = await nextBuild(a, shaA, page.request, base);
  for (const chunk of [/history/, /vision/]) expect(lost.join(' ')).toMatch(chunk);
  expect(body.has('app/'), 'the next app page loads the next code').toBe(true);
  await context.route('**/sw-next.js', (r) => r.fulfill({
    contentType: 'text/javascript',
    body: `const __SW_MANIFEST__ = ${JSON.stringify(manifest)};\n${worker.slice(line[0].length)}`,
  }));
  const pathOf = (u: URL) => u.href.slice(base.length).replace(/[?#].*$/, '');
  await context.route((u) => u.href.startsWith(base) && body.has(pathOf(u)), (r) => {
    const path = pathOf(new URL(r.request().url()));
    return r.fulfill({
      contentType: path.endsWith('.js') ? 'text/javascript' : 'text/html; charset=utf-8',
      body: body.get(path),
    });
  });
  let asked = 0;
  await context.route((u) => lost.includes(pathOf(u)), (r) => {
    asked++;
    return r.fulfill({ status: 404, body: 'gone' });
  });
  await third.evaluate(async () => {
    localStorage.setItem('test.deployed', 'sw-next.js');
    const { scope } = await navigator.serviceWorker.ready;
    await navigator.serviceWorker.register(`${scope}sw.js`, { scope });
  });

  // B waits, and every open page offers it.
  for (const p of [page, known, third]) {
    await expect(p.getByTestId('toast')).toContainText('Nová verze aplikace je připravená');
  }
  expect((await caches()).sort()).toEqual([cacheA, 'boxer-next-00000000'].sort());
  expect(await third.evaluate(async () => (await navigator.serviceWorker.ready).waiting?.state))
    .toBe('installed');
  // Accepted in one tab: that tab reloads into B, the others stay where they are.
  const marked = [page, known, third];
  for (const p of marked) await p.evaluate(() => document.body.setAttribute('data-old', ''));
  await Promise.all([
    third.waitForEvent('load'), third.getByTestId('toast-action').click(),
  ]);
  await expect(third.locator('body[data-old]')).toHaveCount(0);
  expect(await third.evaluate(() => navigator.serviceWorker.controller?.scriptURL))
    .toContain('sw-next.js');
  // The version line names the build each page runs: the accepted one here, A in the others.
  await expect(version(third)).toHaveAttribute('data-sha', NEXT.sha);
  await expect(version(third)).toHaveAttribute('data-version', NEXT.version);
  await expect(version(third)).toContainText(`Verze ${NEXT.version} · ${NEXT.sha.slice(0, 7)}`);
  for (const p of [page, known]) await expect(version(p)).toHaveAttribute('data-sha', shaA);

  for (const p of [page, known]) {
    await p.evaluate(() => {
      location.hash = '#/historie';
    });
    await expect(p.locator('#app h1').first()).toHaveText('Historie');
    await expect(p.getByTestId('view-lost')).toHaveCount(0);
  }
  await known.evaluate(() => {
    location.hash = '#/trenink?mode=auto&src=camera&go=1';
  });
  await expect(known.getByTestId('model-status')).toHaveAttribute('data-state', 'ready', {
    timeout: 90_000,
  });
  // Still the documents of build A, and the server was never asked for what it no longer has.
  for (const p of [page, known]) await expect(p.locator('body[data-old]')).toHaveCount(1);
  expect(asked).toBe(0);
  expect(await caches()).toContain(cacheA);

  // The last page of A closes: A's cache goes with the next page that opens. (`page` runs only
  // A's code, whose source maps the coverage report finds.)
  await known.close();
  await page.goto('about:blank');
  await expect.poll(async () => {
    await third.reload();
    return third.evaluate(async () => (await window.caches.keys())
      .filter((k) => k.startsWith('boxer-')));
  }).toEqual(['boxer-next-00000000']);
  await expect(version(third)).toHaveAttribute('data-sha', NEXT.sha);
});

test('a chunk the server lost reloads the page once, then the view says so', async ({
  page, flushCoverage,
}) => {
  // No worker here (this machine's own host, no flag): the page is on its own.
  let gone = true;
  let loads = 0;
  page.on('load', () => loads++);
  await page.route(/\/assets\/history[^/]*\.js/, (r) => (gone
    ? r.fulfill({ status: 404, body: 'gone' }) : r.continue()));
  await page.goto('app/#/historie');
  await expect(page.getByTestId('view-lost')).toBeVisible();
  await expect.poll(() => loads).toBe(2);
  await expect(page.getByTestId('view-lost')).toBeVisible();
  expect(await page.evaluate(() => navigator.serviceWorker.getRegistration())).toBeUndefined();
  await flushCoverage();
  gone = false;
  await page.getByTestId('view-lost-reload').click();
  await expect(page.locator('#app h1').first()).toHaveText('Historie');
});
