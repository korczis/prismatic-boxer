import { ECOSYSTEM } from '../../src/landing/ecosystem';
import { liveCards } from '../../src/landing/live-cards';
import { cspMeta } from '../../src/privacy/local';
import { expect, test } from './fixtures';
import { expectVersion } from './version';

// Production verification (project 'production', BASE_URL = the Pages URL): the live host
// serves this commit, the landing's carousel plays its live cards and links them into the app,
// the demo athlete is recognised and counted, the analyses demo is computed
// in workers, an entity page draws its live chart and leads to a related page, and the real camera
// path (Chromium's fake device) loads the pose model without an error.

test('production serves the expected commit', async ({ request }) => {
  const sha = process.env.EXPECTED_SHA;
  test.skip(!sha, 'EXPECTED_SHA is not set');
  const res = await request.get(`revision.txt?nocache=${sha}`);
  expect(res.ok()).toBe(true);
  expect((await res.text()).trim()).toBe(sha);
});

test('every page is served with the content security policy', async ({ request }) => {
  for (const path of ['./', './app/', './projekt/']) {
    expect(await (await request.get(path)).text(), path).toContain(cspMeta());
  }
});

test('the landing page diagnoses its live athlete and leads into the app', async ({ page }) => {
  await page.goto('./?motion=pushups');
  const count = page.getByTestId('hero-count');
  await expect.poll(async () => Number(await count.getAttribute('data-count')), {
    timeout: 20_000,
  }).toBeGreaterThan(0);
  await page.getByTestId('landing-start-demo').first().click();
  await expect(page).toHaveURL(/\/app\//);
});

test('the landing links the owner\'s projects BoxER is built on', async ({ page }) => {
  await page.goto('./');
  const nav = page.getByTestId('footer-ecosystem');
  await nav.scrollIntoViewIfNeeded();
  await expect(nav).toBeVisible();
  for (const e of ECOSYSTEM) {
    await expect(page.getByTestId(`eco-${e.id}`)).toHaveAttribute('href', e.url);
  }
});

test('the carousel\'s live cards play on production and lead into the app, in both languages',
  async ({ page, baseURL }) => {
    const base = new URL(baseURL!).pathname;
    for (const [prefix, lang] of [['', 'cs'], ['en/', 'en']] as const) {
      await page.goto(`./${prefix}`);
      const carousel = page.getByTestId('carousel');
      await carousel.scrollIntoViewIfNeeded();
      await expect(page.locator('#ukazky')).toHaveAttribute('lang', lang);
      const cards = liveCards(base);
      await expect(page.locator('#ukazky [aria-roledescription="slide"]')).toHaveCount(
        cards.length);
      for (const [i, c] of cards.entries()) {
        const href = c.href.replace(`${base}app/`, `${base}${prefix}app/`);
        await expect(page.getByTestId(`slide-link-${i}`)).toHaveAttribute('href', href);
      }
      await expect(page.getByTestId('slide-0')).toHaveAttribute('data-state', 'live', {
        timeout: 30_000 });
      await expect(page.locator('#ukazky boxer-skeleton canvas')).toHaveCount(1);
    }
    await page.getByTestId('slide-link-0').click();
    await expect(page).toHaveURL(/\/en\/app\/#\//);
    await expect(page.locator('html')).toHaveAttribute('data-route', /^\/\w/);
  });

test('the demo athlete is recognised and counted', async ({ page }) => {
  await page.goto('./app/');
  await expect(page.getByTestId('start-demo')).toBeVisible();
  await page.getByTestId('start-demo').click();
  await expect(page.getByTestId('presence')).toHaveAttribute('data-present', 'true', {
    timeout: 15_000,
  });
  await expect(page.getByTestId('detected-exercise')).toHaveAttribute('data-exercise', /\w+/, {
    timeout: 20_000,
  });
  const count = page.getByTestId('rep-count');
  await expect.poll(async () => Number(await count.getAttribute('data-count')), {
    timeout: 20_000,
  }).toBeGreaterThan(0);
});

test('AR pads go up at the demo athlete and its punches hit them', async ({ page }) => {
  await page.goto('./app/#/ar?src=demo&rounds=2');
  const score = page.getByTestId('ar-score');
  await expect(score).toHaveAttribute('data-live', /[1-9]/, { timeout: 15_000 });
  await expect.poll(async () => Number(await score.getAttribute('data-hits')), {
    timeout: 20_000,
  }).toBeGreaterThan(0);
  await expect(page.getByTestId('ar-stage')).toHaveAttribute('data-state', 'done', {
    timeout: 20_000,
  });
  await expect(page.getByTestId('ar-saved')).toBeVisible();
});

test('the analyses demo is computed in workers and drawn (issue #117)', async ({ page }) => {
  const started = page.waitForEvent('worker');
  await page.goto('./app/#/analyza?demo=1');
  expect((await started).url()).toMatch(/demo\.worker/);
  await expect(page.locator('#app')).toHaveAttribute('data-charts', '6', { timeout: 20_000 });
  await expect(page.getByTestId('demo-banner')).toBeVisible();
});

test('every kind has pages, and a page draws its live chart and leads on', async ({ page }) => {
  await page.goto('./app/#/k');
  const kinds = page.getByTestId('kind-card');
  await expect.poll(() => kinds.count()).toBeGreaterThan(10);
  await page.goto('./app/#/k/exercise/shadowbox');
  await expect(page.getByTestId('entity-title')).toBeVisible();
  const chart = page.getByTestId('chart-demo').first();
  await chart.scrollIntoViewIfNeeded();
  // The window is drawn full at once; a growing count is the stream running.
  const drawn = Number(await chart.getAttribute('data-points'));
  await expect.poll(async () => Number(await chart.getAttribute('data-points')), {
    timeout: 20_000,
  }).toBeGreaterThan(drawn);
  const related = page.getByTestId('entity-related').locator('[data-card]').first();
  await related.click();
  await expect(page).toHaveURL(/#\/k\/\w+\/./);
  await expect(page.getByTestId('entity-page')).toBeVisible();
});

test('the camera starts and the pose model loads', async ({ page }) => {
  await page.goto('./app/');
  await page.getByTestId('start-camera').click();
  await expect(page.getByTestId('model-status')).toHaveAttribute('data-state', 'ready', {
    timeout: 60_000,
  });
  await expect(page.getByTestId('camera-error')).toHaveCount(0);
});

test('the social card, the figures and the project page are served', async ({ page, request }) => {
  await page.goto('./');
  const card = await page.locator('meta[property="og:image"]').getAttribute('content');
  expect((await request.get(card!)).headers()['content-type']).toBe('image/png');
  const figure = await page.locator('[data-figure] img').first().getAttribute('src');
  expect((await request.get(figure!)).ok()).toBe(true);
  await page.goto('./projekt/');
  await expect(page.getByTestId('knowledge-recognition-tuned-on-a-model')).toBeVisible();
});

test('a share page carries its own preview and opens the app at its route',
  async ({ page, request }) => {
    const html = await (await request.get('./s/k/technique/jab/')).text();
    const image = /<meta property="og:image" content="([^"]+)"/.exec(html)![1];
    expect(image).toMatch(/\/s\/k\/technique\/jab\/og\.png$/);
    const png = Buffer.from(await (await request.get(image)).body());
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
    await page.goto('./s/k/technique/jab/');
    await expect(page).toHaveURL(/app\/#\/k\/technique\/jab$/);
    await expect(page.getByTestId('entity-title')).toBeVisible();
  });

test('the living background runs on production, and what it costs', async ({ page }, info) => {
  test.setTimeout(90_000);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  const busy = async () => {
    const m = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics
      .map((x) => [x.name, x.value]));
    const a = await m();
    const t0 = Date.now();
    await page.waitForTimeout(4000);
    const z = await m();
    return (z.TaskDuration - a.TaskDuration) / ((Date.now() - t0) / 1000);
  };
  const host = page.getByTestId('ambient');
  for (const url of ['./', './app/', './app/#/slovnik?group=fault']) {
    await page.goto(url);
    await expect(host).toHaveAttribute('data-mode', 'live');
    await expect.poll(async () => Number(await host.getAttribute('data-frames')), {
      timeout: 20_000,
    }).toBeGreaterThanOrEqual(30);
    const on = await busy();
    info.annotations.push({ type: 'ambient', description: `${url}: kind `
      + `${await host.getAttribute('data-kind')}, frame ${await host.getAttribute('data-frame-ms')}`
      + ` ms, ${await host.getAttribute('data-fps')} fps, opacity `
      + `${await host.evaluate((h) => h.style.opacity)}, main thread ${(on * 100).toFixed(1)} %` });
  }
  await page.evaluate(() => localStorage.setItem('boxer.ambient', 'off'));
  await page.goto('./app/');
  await expect(host).toBeHidden();
  info.annotations.push({ type: 'ambient', description: `./app/ off: main thread `
    + `${((await busy()) * 100).toFixed(1)} %` });
});

test('the installed app serves a training offline, scoped to the site, cached per build', async ({
  page, context, baseURL,
}) => {
  test.setTimeout(240_000);
  await page.goto('./app/');
  const scope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope);
  // Scope is the Pages subpath (/prismatic-boxer/), read from production, not assumed.
  expect(scope).toBe(new URL('./', baseURL).href);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  const names = await page.evaluate(async () => (await caches.keys())
    .filter((k) => k.startsWith('boxer-')));
  expect(names).toHaveLength(1);
  const sha = process.env.EXPECTED_SHA;
  if (sha) expect(names[0].startsWith(`boxer-${sha.slice(0, 12)}-`)).toBe(true);
  // A missing page stays a 404 while the worker controls the site.
  const dead = await page.goto('./no-such-page/');
  expect(dead?.status()).toBe(404);
  await page.goto('./app/');
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await context.setOffline(true);
  const res = await page.goto('./app/?offline=1#/trenink?mode=auto&src=demo&demo=demo&speed=3');
  expect(res?.fromServiceWorker()).toBe(true);
  await expect(page.getByTestId('offline')).toBeVisible();
  // Offline the app still says which build it is.
  if (sha) await expect(page.getByTestId('build-version')).toHaveAttribute('data-sha', sha);
  const count = page.getByTestId('rep-count');
  await expect.poll(async () => Number(await count.getAttribute('data-count')), {
    timeout: 45_000,
  }).toBeGreaterThan(0);
  await context.setOffline(false);
});

test('production shows the version its commit derives and the commit it serves',
  async ({ page }) => {
    const sha = process.env.EXPECTED_SHA;
    await page.goto('./');
    await page.locator('footer').scrollIntoViewIfNeeded();
    await expectVersion(page, page.locator('footer'), sha);
    await page.goto('./app/');
    await expectVersion(page, page.locator('#sidebar'), sha);
  });
