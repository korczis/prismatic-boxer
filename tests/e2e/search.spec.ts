import type { Page } from '@playwright/test';
import { onItsDevice } from './a11y';
import { axeOn } from './axe';
import { expect, test } from './fixtures';

/** Axe over one part of the page, in both themes. */
async function axeIn(page: Page, selector: string): Promise<void> {
  for (const dark of [false, true]) {
    await page.evaluate((d) => document.documentElement.classList.toggle('dark', d), dark);
    const axe = await (await axeOn(page)).include(selector).analyze();
    expect(axe.violations.map((v) => `${dark ? 'dark' : 'light'} ${v.id}`)).toEqual([]);
  }
}

test('Ctrl+K searches from anywhere: arrows choose, Enter opens, Escape closes', async ({
  page, isMobile,
}) => {
  test.skip(isMobile, 'the keyboard palette is the desktop\'s; a phone has the sheet Víc');
  await page.goto('/app/#/historie');
  const dialog = page.getByRole('dialog', { name: 'Hledat v aplikaci' });
  const field = page.getByTestId('palette-q');
  const hits = page.getByTestId('palette-hits').getByRole('option');
  await expect(dialog).toBeHidden();
  const before = page.getByTestId('side-historie');
  await before.focus();
  await page.keyboard.press('Control+k');
  await expect(dialog).toBeVisible();
  await expect(field).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(before).toBeFocused();
  // Cmd on a Mac; the label says which.
  await page.keyboard.press('Meta+k');
  await expect(field).toBeFocused();
  await expect(page.getByTestId('search-keys')).toHaveText(/^(Ctrl|⌘) K$/);
  await field.fill('drepy');
  await expect(hits.first()).toContainText('Dřepy');
  await expect(hits.first()).toHaveAttribute('aria-selected', 'true');
  await expect(field).toHaveAttribute('aria-activedescendant', 'palette-o0');
  await expect(page.getByTestId('palette-count')).toHaveText(/^\d+ výsled/);
  await page.keyboard.press('ArrowDown');
  await expect(hits.nth(1)).toHaveAttribute('aria-selected', 'true');
  await expect(hits.first()).toHaveAttribute('aria-selected', 'false');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  // Round to the last hit: the whole library, searched for the same words.
  await expect(hits.last()).toHaveAttribute('aria-selected', 'true');
  await expect(hits.last()).toHaveAttribute('href', /knihovna\?q=drepy/);
  await page.keyboard.press('ArrowDown');
  await axeIn(page, '#search');
  await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/#\/k\/exercise\//);
  await expect(page.locator('main h1')).toContainText('Dřepy');
  await expect(page.locator('#main')).toBeFocused();
  await expect(page.locator('[inert]')).toHaveCount(0);
  // The header's field opens it again, emptied; Enter with nothing chosen goes nowhere.
  await page.getByTestId('search-open').click();
  await expect(field).toHaveValue('');
  await expect(hits).toHaveCount(0);
  const url = page.url();
  await page.keyboard.press('Enter');
  await expect(dialog).toBeVisible();
  expect(page.url()).toBe(url);
  await page.getByTestId('search-close').click();
  await expect(page.getByTestId('search-open')).toBeFocused();
});

test('on a phone the sheet Víc searches too, and a tap opens the hit', async ({
  page, isMobile,
}) => {
  onItsDevice(isMobile, 360);
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/app/#/plany');
  await expect(page.getByTestId('search-open')).toBeHidden();
  await page.getByTestId('tab-more').click();
  const field = page.getByTestId('sheet-q');
  const places = page.locator('[data-nav="more"]');
  const hits = page.getByTestId('sheet-hits').getByRole('option');
  await expect(field).toBeInViewport();
  // Opening the sheet raises no keyboard.
  await expect(field).not.toBeFocused();
  await field.fill('hak');
  await expect(hits.first()).toContainText('Hák');
  await expect(places).toBeHidden();
  await axeIn(page, '#more');
  await field.fill('');
  await expect(hits).toHaveCount(0);
  await expect(places).toBeVisible();
  // English finds the same, still without accents.
  await field.fill('squats');
  await expect(hits.first()).toContainText('Dřepy');
  await field.fill('slovnik');
  await hits.first().click();
  await expect(page).toHaveTitle('Slovník · Prismatic BoxER');
  await expect(page.getByTestId('more')).not.toBeInViewport();
  await expect(page.locator('#main')).toBeFocused();
  await page.getByTestId('tab-more').click();
  await expect(field).toHaveValue('');
  await expect(places).toBeVisible();
});
