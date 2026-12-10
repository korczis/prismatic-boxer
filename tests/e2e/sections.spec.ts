import { FAMILY, NEWS, PLATES, plateUrl } from '../../src/landing/family';
import { LAB_CHARTS } from '../../src/landing/lab';
import { appHref } from '../../src/landing/render';
import { SITE_URL } from '../../src/landing/story';
import { expect, test } from './fixtures';

// The landing's newer sections in a real Chromium: the laboratory driven by its controls with
// its state in the address, the carousel by buttons, dots and keys, the news, family and
// algoglyph sections with their figures loaded, the head a link preview reads, and the "under
// the hood" page with its sidebar.

let foreign: string[] = [];
test.beforeEach(async ({ page }) => {
  foreign = [];
  page.on('request', (r) => {
    const url = new URL(r.url());
    if (!['127.0.0.1', 'localhost'].includes(url.hostname) && url.protocol.startsWith('http')) {
      foreign.push(r.url());
    }
  });
});
test.afterEach(() => {
  expect(foreign).toEqual([]);
});

/** Every <img> under `selector` has loaded with a real size. */
const imagesLoaded = (page: import('@playwright/test').Page, selector: string) =>
  page.locator(`${selector} img`).evaluateAll((imgs) => imgs.every((i) => {
    const img = i as HTMLImageElement;
    return img.complete && img.naturalWidth > 0;
  }));

test('the laboratory draws four charts and follows its controls', async ({ page }) => {
  await page.goto('./?lab=pushups&speed=1&noise=0');
  await page.locator('#laborator').scrollIntoViewIfNeeded();
  for (const id of LAB_CHARTS) {
    await expect(page.getByTestId(id)).toHaveAttribute('data-rendered', 'dark', { timeout: 15_000 });
    await expect(page.getByTestId(id).locator('canvas')).toHaveCount(1);
  }
  const actions = page.getByTestId('lab-actions');
  await expect(actions).toHaveAttribute('data-params', 'pushups,1,0');
  const slow = Number(await actions.getAttribute('data-count'));
  expect(slow).toBeGreaterThan(2);
  // Faster athlete: more counted in the same twelve seconds.
  await page.getByTestId('lab-speed').fill('5');
  await expect(actions).toHaveAttribute('data-params', 'pushups,2,0');
  await expect(page).toHaveURL(/lab=pushups&speed=2&noise=0/);
  expect(Number(await actions.getAttribute('data-count'))).toBeGreaterThan(slow);
  await page.getByTestId('lab-noise').fill('2');
  await expect(actions).toHaveAttribute('data-params', 'pushups,2,2');
  // Arm circles wind in the sagittal plane far more than in the frontal one.
  await page.getByTestId('lab-motion-armCircles').click();
  await expect(page.getByTestId('lab-motion-armCircles')).toHaveAttribute('aria-pressed', 'true');
  const winding = page.getByTestId('lab-winding');
  await expect(winding).toHaveAttribute('data-params', 'armCircles,2,2');
  const [side, front] = (await winding.getAttribute('data-turns'))!.split(',').map(Number);
  expect(Math.abs(side)).toBeGreaterThan(4 * Math.abs(front));
  // A shared link opens the same experiment.
  await page.reload();
  await expect(page.getByTestId('lab-motion-armCircles')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('lab-speed')).toHaveValue('5');
});

test('the laboratory maximises, deep-links, follows the theme and Escape restores it', async ({
  page,
}) => {
  await page.goto('./');
  await page.locator('#laborator').scrollIntoViewIfNeeded();
  const lab = page.getByTestId('lab');
  await page.getByTestId('lab-fullscreen').click();
  await expect(lab).toHaveClass(/sim-max/);
  await expect(page).toHaveURL(/max=lab/);
  await page.keyboard.press('Escape');
  await expect(lab).not.toHaveClass(/sim-max/);
  await expect(page).not.toHaveURL(/max=lab/);
  await expect(page.getByTestId('lab-fullscreen')).toBeFocused();
  await page.getByTestId('lab-fullscreen').click();
  await page.getByTestId('lab-fullscreen').click();
  await expect(lab).not.toHaveClass(/sim-max/);
  await page.getByTestId('theme-toggle').click();
  await expect(page.getByTestId('lab-angles')).toHaveAttribute('data-rendered', 'light');
  await page.goto('./?max=lab');
  await expect(lab).toHaveClass(/sim-max/);
  await expect(page.getByTestId('lab-state')).toHaveAttribute('data-rendered', /dark|light/);
  await expect(page.locator('body')).toHaveCSS('overflow', 'hidden');
});

test('the laboratory runs the live biomechanics with the same athlete', async ({ page }) => {
  await page.goto('./?lab=shadowbox');
  const live = page.getByTestId('lab-live');
  await page.locator('#laborator').scrollIntoViewIfNeeded();
  const charts = live.getByTestId('bio-charts');
  await expect(charts).toHaveAttribute('data-charts', '4', { timeout: 15_000 });
  await charts.scrollIntoViewIfNeeded();
  const updates = async () => Number(await charts.getAttribute('data-updates'));
  const before = await updates();
  await expect.poll(updates, { timeout: 10_000 }).toBeGreaterThan(before + 3);
  // Reduced motion: one window of the same data, drawn and left still.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('./?lab=shadowbox');
  await page.locator('#laborator').scrollIntoViewIfNeeded();
  await expect(charts).toHaveAttribute('data-charts', '4', { timeout: 15_000 });
  await charts.scrollIntoViewIfNeeded();
  await page.waitForTimeout(800);
  const still = await updates();
  await page.waitForTimeout(800);
  expect(await updates()).toBe(still);
});

test('the glossary and the guides lead to each other', async ({ page }) => {
  await page.goto('./app/#/slovnik');
  await page.getByTestId('glossary-guides').click();
  await page.getByTestId('guide-card-shadowbox').click();
  await page.getByTestId('guide-glossary').click();
  await expect(page).toHaveURL(/#\/slovnik$/);
});

test('the carousel moves by buttons, dots and keys, and pauses', async ({ page }) => {
  await page.goto('./');
  const n = NEWS.length;
  const carousel = page.getByTestId('carousel');
  await carousel.scrollIntoViewIfNeeded();
  await expect(page.getByTestId('slide-0')).toBeVisible();
  await page.getByTestId('slide-play').click();
  await expect(page.getByTestId('slide-play')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('slide-next').click();
  await expect(page.getByTestId('slide-1')).toBeVisible();
  await expect(page.getByTestId('slide-0')).toBeHidden();
  await page.getByTestId('slide-prev').click();
  await page.getByTestId('slide-prev').click();
  await expect(page.getByTestId(`slide-${n - 1}`)).toBeVisible();
  await page.getByTestId('slide-dot-2').click();
  await expect(page.getByTestId('slide-dot-2')).toHaveAttribute('aria-current', 'true');
  await carousel.focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('slide-3')).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByTestId('slide-2')).toBeVisible();
  // The card shown is mounted, paused like the carousel.
  await expect(page.getByTestId('slide-2')).toHaveAttribute('data-state', 'live', {
    timeout: 20_000 });
  await page.getByTestId('slide-play').click();
  await expect(page.getByTestId('slide-play')).toHaveAttribute('aria-pressed', 'false');
});

test('the carousel plays by itself, and never under reduced motion', async ({ page, isMobile }) => {
  test.skip(isMobile, 'the timing is the same on every width');
  await page.clock.install();
  await page.goto('./');
  await page.getByTestId('carousel').scrollIntoViewIfNeeded();
  await page.mouse.move(0, 0);
  await page.clock.runFor(7500);
  await expect(page.getByTestId('slide-1')).toBeVisible();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('./');
  await expect(page.getByTestId('slide-play')).toHaveAttribute('aria-pressed', 'true');
  await page.clock.runFor(15_000);
  await expect(page.getByTestId('slide-0')).toBeVisible();
});

test('news, family and algoglyph show their figures and link out', async ({ page }) => {
  await page.goto('./');
  for (const id of ['novinky', 'prismatic', 'algoglyph']) {
    await page.locator(`#${id}`).scrollIntoViewIfNeeded();
    await expect.poll(() => imagesLoaded(page, `#${id}`), { timeout: 10_000 }).toBe(true);
  }
  for (const x of NEWS) {
    const card = page.getByTestId(`news-${x.id}`);
    for (const r of x.routes ?? []) {
      await expect(card.getByTestId(`news-open-${r}`)).toHaveAttribute('href', appHref('/', r));
    }
  }
  for (const f of FAMILY) {
    await expect(page.getByTestId(`family-site-${f.id}`)).toHaveAttribute('href', f.url);
  }
  for (const p of PLATES) {
    await expect(page.getByTestId(`plate-link-${p.id}`)).toHaveAttribute('href', plateUrl(p.id));
  }
  await expect(page.getByTestId('algoglyph-live')).toContainText(/\d+/);
  // A figure opens at full size, from this site.
  const href = await page.locator('#prismatic [data-figure]').first().getAttribute('href');
  expect((await page.request.get(href!)).ok()).toBe(true);
  await expect(page.getByTestId('hero-promise')).toBeVisible();
  await expect(page.getByTestId('teaser')).toContainText('33');
});

test('the head carries the card a link preview reads, and its files exist', async ({ page }) => {
  await page.goto('./');
  const meta = (key: string) => page.locator(`meta[property="${key}"], meta[name="${key}"]`)
    .getAttribute('content');
  expect(await meta('og:image')).toBe(`${SITE_URL}og/og.png`);
  expect(await meta('og:image:width')).toBe('1200');
  expect(await meta('twitter:card')).toBe('summary_large_image');
  for (const path of ['og/og.png', 'site.webmanifest', 'robots.txt', 'sitemap.xml', 'humans.txt',
    'icons/apple-touch-icon.png', 'icons/icon-512.png']) {
    expect((await page.request.get(path)).ok(), path).toBe(true);
  }
  const manifest = await (await page.request.get('site.webmanifest')).json();
  expect(manifest.icons.length).toBeGreaterThan(1);
});

test('under the hood lists features, decisions, rules and lessons', async ({
  page, isMobile, flushCoverage,
}) => {
  await page.goto('./projekt/');
  for (const id of ['funkce', 'rozhodnuti', 'pravidla', 'znalosti', 'obrazky']) {
    await expect(page.getByTestId(`project-${id}`)).toBeAttached();
  }
  await expect(page.getByTestId('knowledge-recognition-tuned-on-a-model')).toBeAttached();
  await expect(page.locator('[data-testid^="feature-"]').first()).toBeAttached();
  await expect(page).toHaveTitle(/Pod kapotou/);
  if (isMobile) {
    await expect(page.locator('#sidebar')).not.toBeInViewport();
    await page.getByTestId('sidebar-toggle').click();
    await expect(page.locator('#sidebar')).toBeInViewport();
  }
  await page.getByTestId('sidebar-rozhodnuti').click();
  await expect(page).toHaveURL(/#rozhodnuti$/);
  // On a phone the chosen section closes the drawer that covered it.
  if (isMobile) await expect(page.locator('#sidebar')).not.toBeInViewport();
  // The switch cycles the registry's themes (src/theme/themes.ts): dark, light, Růžová, dark.
  const html = page.locator('html');
  await page.getByTestId('theme-toggle').click();
  await expect(html).not.toHaveClass(/dark/);
  await expect(html).toHaveAttribute('data-theme', 'light');
  await page.getByTestId('theme-toggle').click();
  await expect(html).toHaveAttribute('data-theme', 'ruzova');
  await page.getByTestId('theme-toggle').click();
  await expect(html).toHaveClass(/dark/);
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await flushCoverage();
  await page.getByTestId('project-home').click();
  await expect(page.getByTestId('hero-canvas')).toBeAttached();
});
