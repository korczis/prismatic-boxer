import { existsSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { type Column, COLUMNS, readBaseline } from '../../scripts/existence.mjs';
import { translate } from '../../src/i18n/t';
import { LOCALES, prefixOf } from '../../src/i18n/scheme.mjs';
import { projectData } from '../../src/landing/project';
import { ROUTES } from '../../src/ui/routes';
import { unmarkedCzech } from './language';
import { expect, test } from './fixtures';

// The existence matrix of the project page (#existence, src/landing/existence.ts and
// src/landing/existence-view.ts): one row per feature record in both languages, filters that
// live in the address, a frame that fills the viewport and comes back on Escape, and every cell a
// link that resolves to its evidence.

const FEATURES = projectData().features.map((f) => String(f.meta.id));
const GAPS = readBaseline(process.cwd()).gaps;
const gapsIn = (col: Column) => Object.values(GAPS).filter((cols) => cols.includes(col)).length;
const shown = (page: Page) => page.getByTestId('existence-shown');
const visibleRows = (page: Page) => page.locator('[data-testid="existence-row"]:visible');

for (const locale of LOCALES) {
  test(`the matrix shows every feature, in ${locale}, its words in that language`, async ({
    page,
  }) => {
    await page.goto(`./${prefixOf(locale)}projekt/#existence`);
    const section = page.getByTestId('project-existence');
    await expect(section).toHaveAttribute('lang', locale);
    await expect(section.locator('h2')).toHaveText(translate('existence.title', undefined, locale));
    await expect(page.getByTestId('existence-row')).toHaveCount(FEATURES.length);
    await expect(page.getByTestId('existence-cell'))
      .toHaveCount(FEATURES.length * COLUMNS.length);
    await expect(shown(page)).toHaveText(String(FEATURES.length));
    if (locale === 'en') expect(await unmarkedCzech(page, '#existence')).toEqual([]);
    // The sidebar leads here and counts the gaps.
    const all = Object.values(GAPS).flat().length;
    await page.setViewportSize({ width: 1280, height: 900 });
    await expect(page.getByTestId('sidebar-existence')).toContainText(String(all));
    await page.getByTestId('existence-how').locator('summary').click();
    await expect(page.locator('#ex-rule-api')).toBeVisible();
  });
}

test('the filters narrow the rows, live in the address and survive a reload', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('./projekt/#existence');
  await page.getByTestId('existence-search').fill('glossary');
  await expect(shown(page)).toHaveText('1');
  await expect(visibleRows(page)).toHaveCount(1);
  await expect(page).toHaveURL(/ex-q=glossary/);
  await page.reload();
  await expect(page.getByTestId('existence-search')).toHaveValue('glossary');
  await expect(shown(page)).toHaveText('1');

  await page.getByTestId('existence-reset').click();
  await expect(shown(page)).toHaveText(String(FEATURES.length));
  await expect(page).not.toHaveURL(/ex-q=/);

  await page.getByTestId('existence-column').selectOption('explained');
  await expect(shown(page)).toHaveText(String(gapsIn('explained')));
  await expect(page).toHaveURL(/ex-col=explained/);
  await page.getByTestId('existence-gaps').check();
  await expect(page).toHaveURL(/ex-gaps=1/);
  await page.getByTestId('existence-domain').selectOption('learning');
  await expect(page).toHaveURL(/ex-domain=learning/);
  for (const row of await visibleRows(page).all()) {
    await expect(row).toHaveAttribute('data-domain', 'learning');
    await expect(row).toHaveAttribute('data-gaps', /explained/);
  }

  await page.getByTestId('existence-search').fill('no-such-feature');
  await expect(page.getByTestId('existence-empty')).toBeVisible();
  await expect(shown(page)).toHaveText('0');
  await expect(page.getByTestId('existence-filters')).toHaveAttribute('role', 'search');
  await page.getByTestId('existence-search').press('Enter');
  await expect(page).toHaveURL(/projekt\/\?/);
});

test('a gap count in the footer filters by its column', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('./projekt/#existence');
  const api = page.locator('[data-testid="existence-gap-count"][data-col="api"]');
  await expect(api).toHaveText(new RegExp(`, ${gapsIn('api')}$`));
  await api.click();
  await expect(page.getByTestId('existence-column')).toHaveValue('api');
  await expect(shown(page)).toHaveText(String(gapsIn('api')));
  await expect(page.locator('[data-testid="existence-cell"][data-col="api"]').first())
    .toHaveClass(/ring-2/);
});

test('a deep link opens the matrix filtered and maximised; Escape brings it back', async ({
  page,
}) => {
  await page.goto('./en/projekt/?ex-col=api&ex-gaps=1&ex-max=1&ex-domain=nope#existence');
  const frame = page.getByTestId('existence-frame');
  await expect(frame).toHaveClass(/viz-max/);
  await expect(page.getByTestId('existence-domain')).toHaveValue('');
  await expect(page.getByTestId('existence-column')).toHaveValue('api');
  await expect(page.getByTestId('existence-table')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(frame).not.toHaveClass(/viz-max/);
  await expect(page).not.toHaveURL(/ex-max/);
  await page.getByTestId('max-existence').click();
  await expect(frame).toHaveClass(/viz-max/);
  await expect(page).toHaveURL(/ex-max=1/);
});

test('every cell leads to its evidence, and the evidence is there', async ({ page, request }) => {
  await page.goto('./projekt/#existence');
  const cells = await page.getByTestId('existence-cell').evaluateAll((as) => as.map((a) => ({
    href: a.getAttribute('href')!, state: (a as HTMLElement).dataset.state!,
  })));
  const repo = 'https://github.com/korczis/prismatic-boxer/blob/main/';
  const routes = new Set<string>(ROUTES.map((r) => r.path));
  const pages = new Map<string, string>();
  const html = async (path: string) => {
    if (!pages.has(path)) pages.set(path, await (await request.get(path)).text());
    return pages.get(path)!;
  };
  for (const { href, state } of cells) {
    expect(['ok', 'gap', 'na'], href).toContain(state);
    if (href.startsWith(repo)) {
      expect(existsSync(href.slice(repo.length).split('#')[0]), href).toBe(true);
      continue;
    }
    const [path, hash = ''] = href.split('#');
    if (hash.startsWith('/')) {
      expect(routes.has(`/${hash.slice(1).split(/[/?]/)[0]}`), href).toBe(true);
      expect(await html(path), href).toContain('<html');
    } else if (hash) {
      expect(await html(path), href).toContain(`id="${hash}"`);
    } else {
      expect((await request.get(href)).ok(), href).toBe(true);
    }
  }
  // One of each kind followed in the browser: a route of the app and a card of this page.
  const app = cells.find((c) => c.href.includes('app/#/'))!;
  await page.goto(app.href);
  await expect(page.locator('main h1, main h2').first()).toBeVisible();
  await page.goto('./projekt/#existence');
  await page.locator('[data-testid="existence-row"][data-feature="landing"] th a').click();
  await expect(page.getByTestId('feature-landing')).toBeInViewport();
});
