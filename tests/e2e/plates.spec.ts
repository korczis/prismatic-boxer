import type { Page } from '@playwright/test';
import type { Ref } from '../../src/entities/types';
import { platesAbout, plateUrl } from '../../src/landing/family';
import { onItsDevice, withoutLayer } from './a11y';
import { axeOn } from './axe';
import { expect, test } from './fixtures';

// The algoglyph plates on the app's pages: an entity page and a glossary entry show the plates
// that PLATES (src/landing/family.ts) relates to their row, as cards a thumb can hit, each
// opening the plate on algoglyph in a new tab.

const APP = 'app/';
const WIDTHS = [
  { name: 'phone 375', width: 375, height: 812 },
  { name: 'desktop 1280', width: 1280, height: 800 },
] as const;

const PAGES: Array<{ url: string; ref: Ref; ready: string }> = [
  { url: '#/k/term/oneEuro', ref: { kind: 'term', id: 'oneEuro' }, ready: 'entity-page' },
  { url: '#/k/metric/punchForce', ref: { kind: 'metric', id: 'punchForce' },
    ready: 'entity-page' },
  { url: '#/slovnik?term=oneEuro', ref: { kind: 'term', id: 'oneEuro' }, ready: 'term-detail' },
];

/** The plates panel passes axe (WCAG 2 A and AA) in both themes. */
async function panelPassesAxe(page: Page): Promise<void> {
  for (const dark of [false, true]) {
    await page.evaluate((d) => document.documentElement.classList.toggle('dark', d), dark);
    const axe = await withoutLayer(page, async () => (await axeOn(page))
      .include('[data-testid="plates"]')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze());
    expect(axe.violations.map((v) => `${dark ? 'dark' : 'light'} ${v.id}`)).toEqual([]);
  }
}

for (const w of WIDTHS) {
  test.describe(`at ${w.name}`, () => {
    test.use({ viewport: { width: w.width, height: w.height } });

    test('an entity page and a glossary entry link the plates of their row', async ({
      page, isMobile,
    }) => {
      onItsDevice(isMobile, w.width);
      for (const { url, ref, ready } of PAGES) {
        await page.goto(`${APP}${url}`);
        await expect(page.getByTestId(ready)).toBeVisible();
        const panel = page.getByTestId('plates');
        await panel.scrollIntoViewIfNeeded();
        await expect(panel).toBeVisible();
        await expect(panel).toHaveAttribute('data-ref', `${ref.kind}/${ref.id}`);
        const plates = platesAbout(ref);
        const cards = panel.getByTestId('plate-card');
        await expect(cards).toHaveCount(plates.length);
        for (const [i, p] of plates.entries()) {
          const card = cards.nth(i);
          await expect(card).toHaveAttribute('data-plate', p.id);
          await expect(card).toHaveAttribute('href', plateUrl(p.id));
          await expect(card).toHaveAttribute('target', '_blank');
          await expect(card).toHaveAttribute('rel', 'noopener');
          await expect(card.getByTestId('plate-model')).toHaveCount(p.model ? 1 : 0);
          const box = (await card.boundingBox())!;
          expect(box.height, `${url} ${p.id}`).toBeGreaterThanOrEqual(44);
          expect(box.x + box.width, `${url} ${p.id}`).toBeLessThanOrEqual(w.width);
        }
        const scroll = await page.evaluate(() => document.documentElement.scrollWidth);
        expect(scroll, `${url}: no horizontal scroll`).toBeLessThanOrEqual(w.width);
        await panelPassesAxe(page);
      }
    });
  });
}

test('a plate card opens the plate on algoglyph in a new tab', async ({ page, context }) => {
  await context.route('https://korczis.github.io/algoglyph/**', (r) =>
    r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>algoglyph</title>' }));
  await page.goto(`${APP}#/slovnik?term=oneEuro`);
  const card = page.locator('[data-testid="plate-card"][data-plate="one-euro-filter"]');
  await card.scrollIntoViewIfNeeded();
  const [tab] = await Promise.all([context.waitForEvent('page'), card.click()]);
  await tab.waitForLoadState();
  expect(tab.url()).toBe(plateUrl('one-euro-filter'));
  await tab.close();
});

test('a row no plate explains has no plates panel', async ({ page }) => {
  await page.goto(`${APP}#/k/term/deload`);
  await expect(page.getByTestId('entity-page')).toBeVisible();
  await expect(page.getByTestId('plates')).toHaveCount(0);
});
