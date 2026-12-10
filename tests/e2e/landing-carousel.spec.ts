import type { Page } from '@playwright/test';
import { translate } from '../../src/i18n/t';
import { liveCards } from '../../src/landing/live-cards';
import { expect, test } from './fixtures';

// The landing's carousel (#ukazky) as live cards, in a real browser: one card per entry of the
// news whose feature record says what it plays (src/landing/news.ts), the shown one playing the
// demo athlete through the shared 3D skeleton, each one link to where its feature is in the app
// with a link to its entry of the news under it, in Czech and in English, a still under reduced
// motion.

const cards = liveCards('/');
const slide = (page: Page, i: number) => page.getByTestId(`slide-${i}`);
const mounted = (page: Page) => page.locator('#ukazky boxer-skeleton');
const time = (page: Page, i: number) => slide(page, i).getByTestId('skeleton')
  .getAttribute('data-t').then(Number);
const isRenderer = (page: Page) => page.evaluate(() => (performance.getEntriesByType('resource')
  .some((r) => /\/assets\/view-[^/]*\.js$/.test(r.name))));

/** Brings the carousel on screen and waits until its module is set up. */
async function open(page: Page, path = './'): Promise<void> {
  await page.goto(path);
  await page.getByTestId('carousel').scrollIntoViewIfNeeded();
  await expect(page.getByTestId('carousel')).toHaveAttribute('data-ready', 'true');
}

test('the cards are the news that plays, and the one shown plays live, one at a time', async ({
  page,
}) => {
  await open(page);
  const n = await page.locator('#ukazky [aria-roledescription="slide"]').count();
  expect(n).toBe(cards.length);
  for (const [i, x] of cards.entries()) {
    await expect(slide(page, i)).toHaveAttribute('data-news', x.id);
  }
  for (const i of cards.keys()) {
    // A dot holds the autoplay (the focus is in the carousel) and shows the card.
    await page.getByTestId(`slide-dot-${i}`).click();
    await expect(slide(page, i)).toBeVisible();
    await expect(slide(page, i)).toHaveAttribute('data-state', 'live', { timeout: 20_000 });
    await expect(mounted(page)).toHaveCount(1);
    await expect(slide(page, i).locator('boxer-skeleton canvas')).toBeAttached();
    const first = await time(page, i);
    await expect.poll(() => time(page, i), { timeout: 10_000 }).not.toBe(first);
    // The card before it went back to its still.
    if (i) await expect(slide(page, i - 1)).toHaveAttribute('data-state', 'still');
  }
  // Off screen, the carousel draws nothing.
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(mounted(page)).toHaveCount(0);
  await expect(slide(page, cards.length - 1).locator('[data-stage] > svg')).toBeAttached();
});

test('the pause button stops the athlete as well as the slides', async ({ page }) => {
  await open(page);
  await expect(slide(page, 0)).toHaveAttribute('data-state', 'live', { timeout: 20_000 });
  await page.getByTestId('slide-play').click();
  await expect(page.getByTestId('slide-play')).toHaveAttribute('aria-pressed', 'true');
  const still = await time(page, 0);
  await page.waitForTimeout(600);
  expect(await time(page, 0)).toBe(still);
  // Another card comes paused too, and plays again with the button.
  await page.getByTestId('slide-next').click();
  await expect(slide(page, 1)).toHaveAttribute('data-state', 'live', { timeout: 20_000 });
  const at = await time(page, 1);
  await page.waitForTimeout(600);
  expect(await time(page, 1)).toBe(at);
  await page.getByTestId('slide-play').click();
  await expect.poll(() => time(page, 1), { timeout: 10_000 }).not.toBe(at);
});

for (const lang of ['cs', 'en'] as const) {
  test(`every card leads to its page of the app, in ${lang}`, async ({ page, flushCoverage }) => {
    // One landing and one app page per card.
    test.slow();
    const home = lang === 'cs' ? './' : './en/';
    for (const [i, c] of cards.entries()) {
      await open(page, home);
      await expect(page.locator('#ukazky')).toHaveAttribute('lang', lang);
      await expect(page.locator('#ukazky h2')).toHaveText(translate('news.carousel.title',
        undefined, lang));
      const href = lang === 'cs' ? c.href : c.href.replace(/^\/app\//, '/en/app/');
      const link = page.getByTestId(`slide-link-${i}`);
      await page.getByTestId(`slide-dot-${i}`).click();
      await expect(link).toHaveAttribute('href', href);
      await expect(link).toContainText(translate(c.title, undefined, lang));
      await flushCoverage();
      await link.click();
      await expect(page).toHaveURL((u) => `${u.pathname}${u.hash}` === href);
      await expect(page.locator('html')).toHaveAttribute('data-route', /^\/\w/);
      await expect(page.locator('html')).toHaveAttribute('lang', lang);
    }
  });
}

for (const lang of ['cs', 'en'] as const) {
  test(`every card leads to its entry of the news, in ${lang}`, async ({ page }) => {
    await open(page, lang === 'cs' ? './' : './en/');
    for (const [i, c] of cards.entries()) {
      const link = page.getByTestId(`slide-news-${i}`);
      await page.getByTestId(`slide-dot-${i}`).click();
      await expect(link).toHaveAttribute('href', c.news);
      await expect(link).toHaveText(`${translate('news.carousel.entry', undefined, lang)} `
        + `v${c.version}`);
      await link.click();
      await expect(page).toHaveURL((u) => u.hash === c.news);
      const entry = page.locator(c.news);
      await expect(entry).toHaveAttribute('data-news', c.id);
      // The browser's own word that the link went there (a late image may shift the scroll).
      await expect(page.locator(`${c.news}:target`)).toHaveCount(1);
      await expect(entry.locator('h4')).toHaveText(translate(c.title, undefined, lang));
    }
  });
}

test('under reduced motion a card is a still until the person presses play', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  await expect(slide(page, 0)).toHaveAttribute('data-state', 'still');
  await expect(slide(page, 0).locator('[data-stage] > svg')).toBeVisible();
  await expect(mounted(page)).toHaveCount(0);
  expect(await isRenderer(page)).toBe(false);
  await page.getByTestId('slide-play').click();
  await expect(slide(page, 0)).toHaveAttribute('data-state', 'live', { timeout: 20_000 });
  await page.getByTestId('slide-play').click();
  await expect(slide(page, 0)).toHaveAttribute('data-state', 'still');
  await expect(mounted(page)).toHaveCount(0);
});

test('a browser that saves data gets stills and no three.js until play is pressed', async ({
  page,
}) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'connection', {
    configurable: true, get: () => ({ saveData: true }),
  }));
  await open(page);
  await expect(page.getByTestId('slide-play')).toHaveAttribute('aria-pressed', 'true');
  await expect(slide(page, 0)).toHaveAttribute('data-state', 'still');
  await expect(mounted(page)).toHaveCount(0);
  expect(await isRenderer(page)).toBe(false);
  await page.getByTestId('slide-play').click();
  await expect(slide(page, 0)).toHaveAttribute('data-state', 'live', { timeout: 20_000 });
});

test('when the 3D code does not load, the card keeps its still and says why', async ({ page }) => {
  await page.route(/\/assets\/view-/, (route) => route.abort());
  await open(page);
  await expect(slide(page, 0)).toHaveAttribute('data-state', 'failed', { timeout: 20_000 });
  await expect(page.getByTestId('carousel-failed')).toHaveText(
    translate('news.carousel.failed', undefined, 'cs'));
  await expect(slide(page, 0).locator('[data-stage] > svg')).toBeVisible();
});
