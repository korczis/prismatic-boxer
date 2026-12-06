import { expect, test } from './fixtures';

test('the skip link stays on the page and moves focus to the content', async ({ page }) => {
  await page.goto('/app/#/nastaveni');
  await page.getByTestId('skip').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#main')).toBeFocused();
  await expect(page).toHaveURL(/#\/nastaveni$/);
});

test('the sidebar is in the accessibility tree exactly when it is on screen', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/app/');
  const link = page.locator('#sidebar').getByRole('link', { name: 'Historie' });
  await expect(link).toHaveCount(1);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(link).toHaveCount(0);
  await page.getByTestId('menu').click();
  await link.click();
  await expect(page.locator('#announce')).toHaveText('Historie');
  await expect(link).toHaveCount(0);
});
