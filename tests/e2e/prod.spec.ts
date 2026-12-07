import { ECOSYSTEM } from '../../src/landing/ecosystem';
import { expect, test } from './fixtures';

// Production verification (project 'production', BASE_URL = the Pages URL): the live host
// serves this commit, the demo athlete is recognised and counted, an entity page draws its live
// chart and leads to a related page, and the real camera path
// (Chromium's fake device) loads the pose model without an error.

test('production serves the expected commit', async ({ request }) => {
  const sha = process.env.EXPECTED_SHA;
  test.skip(!sha, 'EXPECTED_SHA is not set');
  const res = await request.get(`revision.txt?nocache=${sha}`);
  expect(res.ok()).toBe(true);
  expect((await res.text()).trim()).toBe(sha);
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
