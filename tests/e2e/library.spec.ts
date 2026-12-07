import { expectUsable, WIDTHS } from './a11y';
import { expect, test } from './fixtures';

const APP = 'app/';

for (const w of WIDTHS) {
  test.describe(`at ${w.name}`, () => {
    test.use({ viewport: { width: w.width, height: w.height } });

    test('the library is usable', async ({ page }) => {
      await page.goto(`${APP}#/knihovna`);
      await expect(page.getByTestId('shelf-technique')).toBeVisible();
      await expectUsable(page);
    });
  });
}

test('the overview leads to the library, and its cards to their own pages', async ({ page }) => {
  await page.goto(APP);
  await page.getByTestId('overview-library').click();
  for (const [kind, target] of [['exercise', 'guide'], ['plan', 'plan-detail'],
    ['technique', 'technique-guide'], ['fault', 'term-detail']]) {
    await page.locator(`[data-testid="library-item"][data-kind="${kind}"]`).first().click();
    await expect(page.getByTestId(target)).toBeVisible();
    await page.goBack();
  }
});

test('one search covers every kind and lives in the address', async ({ page }) => {
  await page.goto(`${APP}#/knihovna`);
  const items = page.getByTestId('library-item');
  const all = await items.count();
  await expect(page.getByTestId('library-count')).toHaveText(`Nalezeno: ${all}`);
  await page.getByTestId('library-search').fill('hak');
  await expect.poll(() => items.count()).toBeLessThan(all);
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
