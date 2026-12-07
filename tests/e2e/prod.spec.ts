import { compile } from '../../src/athlete';
import { ECOSYSTEM } from '../../src/landing/ecosystem';
import { readStudio, studioScenario } from '../../src/landing/studio';
import { expect, test } from './fixtures';

// Production verification (project 'production', BASE_URL = the Pages URL): the live host
// serves this commit, the demo athlete is recognised and counted, and the real camera path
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

test('the laboratory runs this build\'s synthetic athlete and the coach reads it', async ({
  page,
}) => {
  // The address names the experiment; the hash production shows is the one this commit's engine
  // computes for it, so the live page runs this engine, not a cached older one.
  const query = '?preset=1-2&stance=southpaw&reps=4&tempo=1&seed=1&jitter=0&occlude=none'
    + '&dropout=0';
  const expected = compile(studioScenario(readStudio(query))).hash;
  await page.goto(`./${query}`);
  const studio = page.getByTestId('studio');
  await studio.scrollIntoViewIfNeeded();
  await expect(studio).toHaveAttribute('data-hash', expected);
  await expect.poll(async () => Number(await studio.getAttribute('data-t')), { timeout: 20_000 })
    .toBeGreaterThan(200);
  // Seeking pauses the player at a time the truth and the coach are both known.
  await page.getByTestId('studio-time').fill('5900');
  await expect(page.getByTestId('studio-truth')).toHaveText('klid');
  await expect(page.getByTestId('studio-recognised')).toContainText('direkt');
  await expect(page.getByTestId('studio-score')).toContainText(/shoda [1-9]\d*\/8/);
});
