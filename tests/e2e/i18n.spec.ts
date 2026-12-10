import type { Page } from '@playwright/test';
import { translate } from '../../src/i18n/t';
import { EXTRACTED_VIEWS } from '../../src/i18n/views';
import { routeName, ROUTES } from '../../src/ui/routes';
import { onItsDevice, withoutLayer } from './a11y';
import { axeOn } from './axe';
import { expect, test } from './fixtures';
import { unmarkedCzech } from './language';

// Rule project.bilingual-web (ADR 0014): the landing and every route in both languages, the
// entry by the browser's language, the switcher's round trip and the choice kept, and axe in both
// languages at 360 and 1280 px. The suite itself runs as a Czech browser (playwright.config.ts);
// each group here says which browser it is.

/** A route's name in a language: the catalogue's, or its own data's (src/ui/routes.ts). */
const nameOf = (path: string, lang: 'cs' | 'en') =>
  routeName(ROUTES.find((r) => r.path === path)!, lang);

/** The head marks of a page in `lang`: its own lang, three alternates and its og:locale. */
async function expectLanguage(page: Page, lang: 'cs' | 'en'): Promise<void> {
  await expect(page.locator('html')).toHaveAttribute('lang', lang);
  await expect(page.locator('link[rel="alternate"][hreflang]')).toHaveCount(3);
  await expect(page.locator('meta[property="og:locale"]'))
    .toHaveAttribute('content', lang === 'cs' ? 'cs_CZ' : 'en_GB');
}

test.describe('a browser that speaks English', () => {
  test.use({ locale: 'en-US' });

  test('enters the bare root in English once, and leaves every deeper address as it is', async ({
    page,
  }) => {
    // The head's script moves the page before it loads: wait for the second address.
    await page.goto('./?from=card#metoda', { waitUntil: 'commit' });
    await expect(page).toHaveURL(/\/en\/\?from=card#metoda$/);
    await page.waitForLoadState();
    await expectLanguage(page, 'en');
    await expect(page.locator('body')).toHaveAttribute('lang', 'cs');
    // Once per session: coming back to the root stays.
    await page.goto('./');
    await expect(page).toHaveURL(/\/$/);
    await expectLanguage(page, 'cs');
    await page.goto('./app/#/trenink');
    await expect(page).toHaveURL(/\/app\/#\/trenink$/);
    await expectLanguage(page, 'cs');
  });

  test('every route of the app has its English name, title and navigation', async ({ page }) => {
    // Every extracted view but the 404 page is a route, so the loop below judges each of them.
    expect(ROUTES.filter((r) => EXTRACTED_VIEWS.has(r.path)))
      .toHaveLength(EXTRACTED_VIEWS.size - 1);
    await page.goto('./en/app/');
    await expectLanguage(page, 'en');
    await expect(page.getByTestId('skip')).toHaveText('Skip to content');
    await expect(page.getByTestId('breadcrumb')).toContainText('App');
    for (const r of ROUTES) {
      await page.goto(`./en/app/#${r.path}`);
      const name = nameOf(r.path, 'en');
      await expect(page).toHaveTitle(r.path === '/k' ? /Prismatic BoxER/
        : `${name} · Prismatic BoxER`);
      await expect(page.locator('html')).toHaveAttribute('lang', 'en');
      if (EXTRACTED_VIEWS.has(r.path)) {
        // An extracted view (src/i18n/views.ts) is English: it inherits the page's language,
        // and what is still Czech in it (the registry's rows) says so itself.
        await expect(page.locator('#app h1')).toHaveText(name);
        await expect(page.locator('#app')).not.toHaveAttribute('lang', /./);
        expect(await unmarkedCzech(page), r.path).toEqual([]);
      } else {
        // A view not yet extracted says it is Czech; the shell around it is English.
        await expect(page.locator('#app')).toHaveAttribute('lang', 'cs');
      }
    }
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('./en/app/#/historie');
    await expect(page.locator('#sidebar [aria-current="page"]'))
      .toHaveText(nameOf('/historie', 'en'));
  });

  test('the 404 page is English throughout', async ({ page }) => {
    await page.goto('./en/app/#/nowhere');
    await expect(page.getByTestId('not-found')).toBeVisible();
    await expect(page.locator('#app')).not.toHaveAttribute('lang', /./);
    const title = translate('notfound.title', undefined, 'en');
    await expect(page).toHaveTitle(`${title} · Prismatic BoxER`);
    await expect(page.getByTestId('not-found-home'))
      .toHaveText(translate('notfound.home', undefined, 'en'));
    await expect(page.getByTestId('not-found-path')).toHaveText('#/nowhere');
  });

  test('the project page and the embed have English siblings', async ({ page }) => {
    for (const url of ['./en/projekt/', './en/embed/']) {
      await page.goto(url);
      await expectLanguage(page, 'en');
    }
  });

  test('a choice of Czech is kept over the browser, after a reload and a new session', async ({
    page, flushCoverage,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('./en/');
    await flushCoverage();
    await page.getByTestId('lang-item').click();
    await expect(page).toHaveURL(/\/$/);
    await expectLanguage(page, 'cs');
    expect(await page.evaluate(() => localStorage.getItem('boxer.lang'))).toBe('cs');
    await page.evaluate(() => sessionStorage.clear());
    await page.reload();
    await expect(page).toHaveURL(/\/$/);
    await expectLanguage(page, 'cs');
  });
});

test.describe('a browser that speaks Czech', () => {
  test.use({ locale: 'cs-CZ' });

  test('stays Czech at the root, and an English address stays English', async ({ page }) => {
    await page.goto('./');
    await expect(page).toHaveURL(/\/$/);
    await expectLanguage(page, 'cs');
    await expect(page.locator('body')).not.toHaveAttribute('lang', /./);
    await page.goto('./en/');
    await expectLanguage(page, 'en');
    await page.goto('./app/');
    await expectLanguage(page, 'cs');
    await expect(page.getByTestId('skip')).toHaveText('Přeskočit na obsah');
    for (const r of ROUTES.filter((x) => x.path !== '/k')) {
      await page.goto(`./app/#${r.path}`);
      await expect(page).toHaveTitle(`${nameOf(r.path, 'cs')} · Prismatic BoxER`);
      await expect(page.locator('#app')).not.toHaveAttribute('lang', /./);
    }
  });

  test('the switcher keeps the place both ways, and the root follows the choice', async ({
    page, flushCoverage,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('./app/#/historie');
    const bar = page.getByTestId('lang-bar');
    await expect(bar).toHaveText(/^EN\b/);
    await expect(bar).toHaveAttribute('href', /\/en\/app\/#\/historie$/);
    await flushCoverage();
    await bar.click();
    await expect(page).toHaveURL(/\/en\/app\/#\/historie$/);
    await expectLanguage(page, 'en');
    expect(await page.evaluate(() => localStorage.getItem('boxer.lang'))).toBe('en');
    // A Czech browser that chose English enters the root in English.
    await page.goto('./', { waitUntil: 'commit' });
    await expect(page).toHaveURL(/\/en\/$/);
    await page.goto('./en/app/#/plany');
    await flushCoverage();
    await page.getByTestId('lang-side').click();
    await expect(page).toHaveURL(/\/app\/#\/plany$/);
    await expect(page).not.toHaveURL(/\/en\//);
    await expectLanguage(page, 'cs');
    expect(await page.evaluate(() => localStorage.getItem('boxer.lang'))).toBe('cs');
  });

  test('the landing\'s switcher is in its navbar at every desktop width, and works', async ({
    page, isMobile, flushCoverage,
  }) => {
    onItsDevice(isMobile, 1280);
    for (const width of [1024, 1180, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('./');
      const item = page.getByTestId('lang-item');
      await expect(item, `${width} px`).toBeVisible();
      await expect(item).toHaveText(/^EN\b/, { useInnerText: true });
      // The hidden suffix is positioned out of flow, so Chromium may join it with a space:
      // "EN , jazyk: angličtina". The name still begins with the code shown.
      await expect(item).toHaveAccessibleName(/^EN ?, jazyk: angličtina$/);
      const box = (await item.boundingBox())!;
      expect(box.width, `${width} px`).toBeGreaterThanOrEqual(44);
      expect(box.height, `${width} px`).toBeGreaterThanOrEqual(44);
      // Its place is the gaps the links gave up: from 1180 px the bar keeps one row.
      if (width >= 1180) {
        const nav = page.getByRole('navigation', { name: 'Hlavní navigace' });
        expect((await nav.boundingBox())!.height, `${width} px`).toBeLessThan(70);
      }
      await flushCoverage();
      await item.click();
      await expect(page).toHaveURL(/\/en\/$/);
      await expect(page.getByTestId('lang-item')).toHaveText(/^CS\b/, { useInnerText: true });
      await expect(page.getByTestId('lang-item'))
        .toHaveAccessibleName(/^CS ?, language: Czech$/);
      await page.evaluate(() => localStorage.removeItem('boxer.lang'));
    }
  });

  test('on a phone the switcher is in the drawer', async ({ page, isMobile }) => {
    onItsDevice(isMobile, 390);
    await page.goto('./app/#/nastaveni');
    await expect(page.getByTestId('lang-bar')).toBeHidden();
    await page.getByTestId('menu').click();
    await expect(page.getByTestId('lang-side')).toBeVisible();
    await expect(page.getByTestId('lang-side')).toHaveAttribute('href', /\/en\/app\/#\/nastaveni$/);
    await page.goto('./');
    await page.getByTestId('nav-menu-toggle').click();
    await expect(page.getByTestId('lang-item')).toBeVisible();
    await expect(page.getByTestId('lang-item')).toContainText('English');
  });
});

test.describe('axe in both languages', () => {
  const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
  const PAGES = ['', 'projekt/', 'app/#/', 'app/#/trenink', 'app/#/nikde'];

  // One test per page and language: each axe scan has its own budget, so ten scans in a row
  // cannot run one test past its timeout on a loaded runner (train 10, run 48336218641).
  for (const width of [360, 1280]) {
    for (const prefix of ['', 'en/']) {
      for (const url of PAGES) {
        test(`finds nothing at /${prefix}${url} at ${width} px`, async ({ page, isMobile }) => {
          onItsDevice(isMobile, width);
          await page.setViewportSize({ width, height: 900 });
          await page.goto(`./${prefix}${url}`);
          await page.locator('main h1, main h2').first().waitFor();
          const axe = await withoutLayer(page, async () => (await axeOn(page)).withTags(TAGS)
            .analyze());
          expect(axe.violations.map((v) => `${prefix}${url} ${v.id}: ${v.nodes
            .map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
        });
      }
    }
  }
});
