import { expectUsable, onItsDevice, WIDTHS } from './a11y';
import { expect, test } from './fixtures';

const APP = 'app/';

for (const w of WIDTHS) {
  test.describe(`at ${w.name}`, () => {
    test.use({ viewport: { width: w.width, height: w.height } });

    test('the library is usable', async ({ page, isMobile }) => {
      onItsDevice(isMobile, w.width);
      await page.goto(`${APP}#/knihovna`);
      await expect(page.getByTestId('shelf-technique')).toBeVisible();
      await expectUsable(page);
    });
  });
}

test('the overview leads to the library, and every card to its own page', async ({ page }) => {
  await page.goto(APP);
  await page.getByTestId('overview-library').click();
  for (const kind of ['exercise', 'plan', 'technique', 'fault', 'metric', 'term']) {
    const card = page.locator(`[data-testid="library-item"][data-kind="${kind}"]`).first();
    const id = await card.getAttribute('data-id');
    await card.click();
    await expect(page.getByTestId('entity-page')).toHaveAttribute('data-kind', kind);
    await expect(page.getByTestId('entity-page')).toHaveAttribute('data-id', id!);
    await page.goBack();
  }
  // A long shelf shows its first cards and leads to its kind's index.
  await page.locator('[data-testid="shelf-more"][data-kind="metric"]').click();
  await expect(page.getByTestId('entity-index')).toHaveAttribute('data-kind', 'metric');
  await page.goBack();
  await page.getByTestId('library-hub').click();
  await expect(page.getByTestId('entity-hub')).toBeVisible();
});

test('one search covers every kind and lives in the address', async ({ page }) => {
  await page.goto(`${APP}#/knihovna`);
  const items = page.getByTestId('library-item');
  const all = Number((await page.getByTestId('library-count').innerText()).replace(/\D/g, ''));
  expect(all).toBeGreaterThan(await items.count());
  await page.getByTestId('library-search').fill('hak');
  await expect(page.getByTestId('library-count')).not.toHaveText(`Nalezeno: ${all}`);
  await expect(page.getByTestId('shelf-more')).toHaveCount(0);
  await page.getByTestId('library-search').press('Enter');
  await page.getByTestId('kind-technique').click();
  await expect(page.locator('[data-id="hook"]')).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('library-search')).toHaveValue('hak');
  await expect(page.getByTestId('kind-technique')).toHaveAttribute('aria-current', 'true');
  await page.getByTestId('library-search').fill('nesmysl');
  await expect(items).toHaveCount(0);
  await expect(page.getByTestId('library-count')).toContainText('Nic takového');
});

test('an unknown kind in the address shows the whole library', async ({ page }) => {
  await page.goto(`${APP}#/knihovna?kind=nic`);
  await expect(page.getByTestId('kind-all')).toHaveAttribute('aria-current', 'true');
  await expect(page.getByTestId('shelf-exercise')).toBeVisible();
});
