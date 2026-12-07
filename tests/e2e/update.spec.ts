import type { SwManifest } from '../../src/pwa/precache';
import { LOCAL_FLAG } from '../../src/pwa/register';
import { expect, test } from './fixtures';

// A deploy under open pages. Build A is the build under test, really installed. Build B is the
// same worker with another version and without A's lazy chunks, and from then on the server
// answers 404 for those chunks, as Pages does once the next build replaced them. Playwright does
// not route a worker's update check, so B arrives as a second script address for the same scope,
// which the browser installs by the same steps (installing, waiting, active); once "deployed",
// every page that registers sw.js gets that address. The server has no such script, so the
// browser's own update checks of B find nothing to install.
test.use({ serviceWorkers: 'allow' });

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
  const lost = a.files.map((f) => f.url).filter((u) => /^assets\/(?:history|vision).*\.js$/.test(u));
  expect(lost.length).toBeGreaterThanOrEqual(2);
  const b: SwManifest = {
    ...a, version: 'next-00000000', files: a.files.filter((f) => !lost.includes(f.url)),
  };
  await context.route('**/sw-next.js', (r) => r.fulfill({
    contentType: 'text/javascript',
    body: `const __SW_MANIFEST__ = ${JSON.stringify(b)};\n${worker.slice(line[0].length)}`,
  }));
  let asked = 0;
  await context.route((u) => lost.some((f) => u.pathname.endsWith(`/${f}`)), (r) => {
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

  // The last page of A closes: A's cache goes with the next page that opens.
  await known.close();
  await page.goto('about:blank');
  await page.goto('app/');
  await expect.poll(async () => {
    await page.reload();
    return caches();
  }).toEqual(['boxer-next-00000000']);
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
