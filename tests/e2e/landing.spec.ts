import { PUSHUP_DOWN, PUSHUP_SHALLOW, PUSHUP_UP } from '../../src/analysis/pushups';
import { ECOSYSTEM } from '../../src/landing/ecosystem';
import { appHref } from '../../src/landing/render';
import { expect, test } from './fixtures';

// The landing page in a real Chromium: the hero simulator runs the app's analysers on the
// synthetic athlete, its state lives in the address, the vital-sign charts hold the analyser's
// own thresholds, and the page works by thumb on a 390 px phone.

const count = (page: import('@playwright/test').Page) =>
  page.getByTestId('hero-count').getAttribute('data-count').then(Number);

/** How many of the canvas' pixels are not fully transparent. */
const inked = (page: import('@playwright/test').Page) => page.evaluate(() => {
  const c = document.querySelector<HTMLCanvasElement>('#hero-canvas canvas');
  if (!c) return 0;
  const data = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
  let n = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] > 0) n++;
  return n;
});

let foreign: string[] = [];

test.beforeEach(async ({ page }) => {
  // Nothing on the page may leave for another origin (p5 translations, fonts, CDNs).
  foreign = [];
  page.on('request', (r) => {
    const url = new URL(r.url());
    const local = ['127.0.0.1', 'localhost'].includes(url.hostname);
    if (!local && url.protocol.startsWith('http')) foreign.push(r.url());
  });
});

test.afterEach(() => {
  expect(foreign).toEqual([]);
});

test('the hero simulator draws the athlete and counts push-ups', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.goto('./');
  await expect(page.getByTestId('motion-pushups')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => inked(page), { timeout: 10_000 }).toBeGreaterThan(500);
  await expect(page.getByTestId('sim-detected')).toHaveText('Kliky', { timeout: 10_000 });
  await expect.poll(() => count(page), { timeout: 15_000 }).toBeGreaterThanOrEqual(2);
  expect(errors).toEqual([]);
});

test('the motion picker keeps its state in the address', async ({ page }) => {
  await page.goto('./?utm=x');
  await page.getByTestId('motion-circles').click();
  await expect(page).toHaveURL(/\?utm=x&motion=circles$/);
  await expect(page.getByTestId('motion-circles')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('sim-detected')).toHaveText('Točení rukama', { timeout: 10_000 });
  await page.reload();
  await expect(page.getByTestId('motion-circles')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('motion-shadowbox').click();
  await expect(page.getByTestId('sim-detected')).toHaveText('Shadowboxing', { timeout: 10_000 });
});

test('the faults programme shows a diagnosis', async ({ page }) => {
  await page.goto('./?motion=faults');
  await expect(page.getByTestId('sim-faults')).toContainText('Propadlá záda', {
    timeout: 15_000,
  });
});

test('technique cards show their diagrams and start the matching live motion', async ({ page }) => {
  await page.goto('./');
  await page.locator('#cviky').scrollIntoViewIfNeeded();
  for (const id of ['pushups', 'circles', 'shadowbox']) {
    const card = page.getByTestId(`technique-${id}`);
    await expect(card).toBeVisible();
    await expect(card.getByRole('img')).toHaveAttribute('aria-labelledby', `${id}-title ${id}-desc`);
    await expect(card.getByRole('heading', { level: 3 })).toBeVisible();
  }
  await page.getByTestId('technique-try-circles').click();
  await expect(page).toHaveURL(/\?motion=circles$/);
  await expect(page.getByTestId('motion-circles')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('sim-detected')).toHaveText('Točení rukama', { timeout: 10_000 });
});

test('pause freezes the count, play resumes it', async ({ page }) => {
  await page.goto('./');
  await expect.poll(() => count(page), { timeout: 15_000 }).toBeGreaterThanOrEqual(1);
  await page.getByTestId('sim-pause').click();
  await expect(page.getByTestId('sim-pause')).toHaveAttribute('aria-label', 'Spustit');
  const frozen = await count(page);
  await page.waitForTimeout(2500);
  expect(await count(page)).toBe(frozen);
  await page.getByTestId('sim-pause').click();
  await expect.poll(() => count(page), { timeout: 10_000 }).toBeGreaterThan(frozen);
});

test('the simulator maximises, deep-links, and Escape restores it', async ({ page }) => {
  await page.goto('./');
  const sim = page.getByTestId('simulator');
  await page.getByTestId('sim-fullscreen').click();
  await expect(sim).toHaveClass(/sim-max/);
  await expect(page).toHaveURL(/max=hero/);
  await page.keyboard.press('Escape');
  await expect(sim).not.toHaveClass(/sim-max/);
  await expect(page).not.toHaveURL(/max=hero/);
  await expect(page.getByTestId('sim-fullscreen')).toBeFocused();
  // A shared link opens the simulator maximised.
  await page.goto('./?max=hero');
  await expect(sim).toHaveClass(/sim-max/);
  await expect(page.locator('body')).toHaveCSS('overflow', 'hidden');
});

test('reduced motion shows a still, drawn athlete', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('./');
  await expect.poll(() => inked(page), { timeout: 10_000 }).toBeGreaterThan(500);
  const first = await count(page);
  await page.waitForTimeout(1500);
  expect(await count(page)).toBe(first);
  await page.getByTestId('motion-circles').click();
  await expect.poll(() => inked(page), { timeout: 10_000 }).toBeGreaterThan(500);
});

test('the vital signs hold the analyser thresholds and follow the theme', async ({ page }) => {
  await page.goto('./');
  await page.locator('#vitalni-funkce').scrollIntoViewIfNeeded();
  const elbow = page.getByTestId('chart-elbow');
  await expect(elbow).toHaveAttribute('data-rendered', 'dark', { timeout: 10_000 });
  await expect(page.getByTestId('chart-circles')).toHaveAttribute('data-rendered', 'dark');
  const marks = `${PUSHUP_UP},${PUSHUP_SHALLOW},${PUSHUP_DOWN}`;
  await expect(elbow).toHaveAttribute('data-marks', marks);
  await expect(elbow.locator('canvas')).toHaveCount(1);
  // A hidden chart is refused, never initialised at zero width.
  await page.getByTestId('chart-circles').evaluate((el) => {
    el.style.display = 'none';
  });
  await page.getByTestId('theme-toggle').click();
  await expect(page.locator('html')).not.toHaveClass(/dark/);
  await expect(elbow).toHaveAttribute('data-rendered', 'light');
  await expect(page.getByTestId('chart-circles')).toHaveAttribute('data-rendered', 'dark');
  expect(await page.evaluate(() => localStorage.getItem('color-theme'))).toBe('light');
  await page.reload();
  await expect(page.locator('html')).not.toHaveClass(/dark/);
});

test('the vital-sign charts take their settled size once the layout has moved', async ({
  page,
}) => {
  await page.goto('./');
  await page.locator('#vitalni-funkce').scrollIntoViewIfNeeded();
  const elbow = page.getByTestId('chart-elbow');
  await expect(elbow).toHaveAttribute('data-rendered', 'dark', { timeout: 10_000 });
  // Fonts and images can still move the layout after the first paint; each chart follows the
  // box it ends up in.
  await elbow.evaluate((el) => {
    el.style.width = '320px';
  });
  const width = () => elbow.locator('canvas').evaluate((c) => c.getBoundingClientRect().width);
  await expect.poll(width, { timeout: 5_000 }).toBe(320);
});

test('the footer links the owner\'s projects BoxER is built on', async ({ page }) => {
  await page.goto('./');
  const nav = page.getByTestId('footer-ecosystem');
  await nav.scrollIntoViewIfNeeded();
  await expect(nav).toBeVisible();
  await expect(nav.getByRole('link')).toHaveCount(ECOSYSTEM.length);
  for (const e of ECOSYSTEM) {
    const link = page.getByTestId(`eco-${e.id}`);
    await expect(link).toHaveAttribute('href', e.url);
    await expect(link).toContainText(e.name);
    const box = await link.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  }
});

test('every call to action leads into the app', async ({ page, request }) => {
  await page.goto('./');
  const routes = {
    'landing-start-camera': 'camera',
    'landing-start-demo': 'demo',
    'landing-start-routine': 'routine',
  } as const;
  for (const [id, route] of Object.entries(routes)) {
    await expect(page.getByTestId(id)).toHaveAttribute('href', appHref('/', route));
  }
  test.skip(process.env.LANDING_ONLY === '1', 'the landing-only build has no app/');
  expect((await request.get('app/')).ok()).toBe(true);
});

test('it fits the screen and every control takes a thumb', async ({ page }) => {
  await page.goto('./');
  const width = await page.evaluate(() => document.documentElement.clientWidth);
  const scroll = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(scroll).toBeLessThanOrEqual(width);
  // Inline links inside prose are exempt (WCAG 2.5.8); every other control takes a thumb.
  const small = await page.evaluate(() => [...document.querySelectorAll('a, button')]
    .filter((el) => el.checkVisibility() && !el.closest('.format'))
    .map((el) => {
      const r = el.getBoundingClientRect();
      return { text: (el.textContent ?? '').trim().slice(0, 30), w: r.width, h: r.height };
    })
    .filter((r) => r.w < 48 || r.h < 48));
  expect(small).toEqual([]);
});

test('the mobile menu opens', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'the menu button exists on narrow screens only');
  await page.goto('./');
  await expect(page.locator('#nav-menu')).toBeHidden();
  await page.getByTestId('nav-menu-toggle').click();
  await expect(page.locator('#nav-menu')).toBeVisible();
  await page.locator('#nav-menu a[href="#faq"]').click();
  await expect(page).toHaveURL(/#faq$/);
});
