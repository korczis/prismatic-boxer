import { GROUPS, ROUTES } from '../../src/ui/routes';
import { expectUsable } from './a11y';
import { axeOn } from './axe';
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

test('an address no view answers is a 404 inside the shell, with its own title', async ({
  page,
}) => {
  await page.goto('/app/#/neexistuje?x=1');
  await expect(page.getByTestId('not-found')).toBeVisible();
  await expect(page.getByTestId('not-found-path')).toHaveText('#/neexistuje');
  await expect(page).toHaveTitle('Stránka nenalezena · Prismatic BoxER');
  await expect(page.getByTestId('breadcrumb')).toContainText('Stránka nenalezena');
  // The overview does not pass for it: no place in the navigation is the current one.
  await expect(page.locator('[data-nav] [aria-current="page"]')).toHaveCount(0);
  await expectUsable(page);
  await page.getByTestId('not-found-home').click();
  await expect(page).toHaveTitle('Přehled · Prismatic BoxER');
  await expect(page.getByTestId('not-found')).toHaveCount(0);
  await expect(page.locator('#announce')).toHaveText('Přehled');
});

test('the sidebar groups training, knowledge and the app, each place with its own icon', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/app/#/knihovna');
  const groups = page.locator('[data-nav="sidebar"] [data-group]');
  await expect(groups).toHaveCount(GROUPS);
  for (let g = 0; g < GROUPS; g++) {
    await expect(groups.nth(g).locator('a [data-label]'))
      .toHaveText(ROUTES.filter((r) => r.group === g).map((r) => r.label));
  }
  await expect(page.getByTestId('side-knihovna')).toHaveAttribute('aria-current', 'page');
  const icons = await page.locator('[data-nav="sidebar"] a svg path')
    .evaluateAll((ps) => ps.map((p) => p.getAttribute('d')));
  expect(new Set(icons).size).toBe(icons.length);
});

test('the phone drawer takes focus in, gives it back, and hands it to a chosen place', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto('/app/#/plany');
  const menu = page.getByTestId('menu');
  await expect(menu).toHaveAttribute('aria-expanded', 'false');
  await menu.click();
  await expect(menu).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByTestId('side-plany')).toBeFocused();
  // Modal means modal: Tab never reaches the page behind the drawer (body: the browser's own).
  const stops = new Set<string>();
  for (let i = 0; i < 25; i++) {
    await page.keyboard.press('Tab');
    stops.add(await page.evaluate(() => {
      const at = document.activeElement!;
      return at === document.body ? 'body' : at.closest('#sidebar') ? 'drawer' : at.outerHTML;
    }));
  }
  expect([...stops].filter((s) => s !== 'body' && s !== 'drawer')).toEqual([]);
  expect(stops.has('drawer')).toBe(true);
  // The header's button is behind the drawer now; the drawer has its own way out.
  await page.getByTestId('menu-close').click();
  await expect(menu).toBeFocused();
  await expect(page.locator('[data-behind-drawer][inert]')).toHaveCount(0);
  await menu.click();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveAttribute('aria-expanded', 'false');
  await expect(menu).toBeFocused();
  await menu.click();
  await page.getByTestId('side-slovnik').click();
  await expect(page).toHaveTitle('Slovník · Prismatic BoxER');
  await expect(page.locator('#main')).toBeFocused();
  await expect(menu).toHaveAttribute('aria-expanded', 'false');
});

test('the sheet Víc holds every place the bottom bar does not, within a thumb\'s reach', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/app/#/plany');
  const more = page.getByTestId('tab-more');
  const sheet = page.getByTestId('more');
  await expect(page.locator('[data-nav="bottom"] a'))
    .toHaveText(ROUTES.filter((r) => r.tab).map((r) => r.label));
  await expect(more).toHaveAttribute('aria-current', 'false');
  await expect(sheet).not.toBeInViewport();
  await more.click();
  await expect(sheet).toBeInViewport({ ratio: 1 });
  // The page behind it is dimmed.
  await expect(page.locator('[drawer-backdrop]'))
    .not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(more).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('dialog', { name: 'Víc z aplikace' })).toBeVisible();
  for (let g = 0; g < GROUPS; g++) {
    await expect(sheet.locator(`[data-group="${g}"] a [data-label]`))
      .toHaveText(ROUTES.filter((r) => r.group === g && !r.tab).map((r) => r.label));
  }
  await expect(sheet.getByRole('link').first()).toBeFocused();
  for (const dark of [false, true]) {
    await page.evaluate((d) => document.documentElement.classList.toggle('dark', d), dark);
    const axe = await (await axeOn(page)).include('#more').analyze();
    expect(axe.violations.map((v) => v.id)).toEqual([]);
  }
  // Closed by its button or Escape it gives the focus back; a chosen place takes it.
  await page.getByTestId('more-close').click();
  await expect(more).toBeFocused();
  await more.click();
  await page.keyboard.press('Escape');
  await expect(more).toBeFocused();
  await expect(sheet).not.toBeInViewport();
  await more.click();
  await page.getByTestId('more-analyza').click();
  await expect(page).toHaveTitle('Analýzy · Prismatic BoxER');
  await expect(page.locator('#main')).toBeFocused();
  await expect(sheet).not.toBeInViewport();
  await expect(more).toHaveAttribute('aria-current', 'true');
  // The place already open changes no address; the sheet closes all the same.
  await more.click();
  await expect(page.getByTestId('more-analyza')).toBeFocused();
  await page.getByTestId('more-analyza').click();
  await expect(more).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('#main')).toBeFocused();
});

test('a tablet turned wide with a drawer open gets its page back', async ({ page }) => {
  for (const id of ['tab-more', 'menu']) {
    // A tablet held upright has the drawers; turned, it is wide enough for the pinned sidebar.
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.goto('/app/#/plany');
    await page.getByTestId(id).click();
    await expect(page.locator('#main')).toHaveAttribute('inert', '');
    await page.setViewportSize({ width: 1024, height: 768 });
    await expect(page.locator('[data-behind-drawer][inert]')).toHaveCount(0);
    await expect(page.locator('[drawer-backdrop]')).toHaveCount(0);
    await expect(page.getByTestId('more')).toBeHidden();
    await expect(page.getByTestId('side-plany')).toBeVisible();
  }
});

test('the browser\'s install offer shows the install buttons, used once', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/app/');
  const header = page.getByTestId('install');
  const side = page.getByTestId('install-side');
  await expect(header).toBeHidden();
  await expect(side).toBeHidden();
  await page.evaluate(() => {
    const offer = Object.assign(new Event('beforeinstallprompt'), {
      prompt: async () => {
        document.documentElement.dataset.prompted = 'true';
      },
    });
    window.dispatchEvent(offer);
  });
  await expect(header).toBeVisible();
  await expect(side).toBeVisible();
  await expectUsable(page);
  await header.click();
  await expect(page.locator('html')).toHaveAttribute('data-prompted', 'true');
  await expect(header).toBeHidden();
  await expect(side).toBeHidden();
});
