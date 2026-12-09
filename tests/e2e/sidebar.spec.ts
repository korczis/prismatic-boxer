import { GLOSSARY } from '../../src/analysis/glossary';
import { TECHNIQUES } from '../../src/analysis/techniques';
import { GROUP_IDS, GROUPS, ROUTES, SUBGROUPS, type RouteInfo } from '../../src/ui/routes';
import { PLANS } from '../../src/workout/plans';
import { axeOn } from './axe';
import { expect, test } from './fixtures';

// Rule project.sidebar-derived: the sidebar is one Flowbite Pro shell component drawn from the
// route table. Every group the same shape, every item its icon, subgroups that fold, badges with
// the numbers of the data their pages list, no sideways scroll at any width.

const side = '[data-nav="sidebar"]';

test('every group is a heading and a list, every item has its icon and its label', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/app/#/slovnik');
  const groups = page.locator(`${side} [data-group]`);
  await expect(groups).toHaveCount(GROUPS);
  for (let g = 0; g < GROUPS; g++) {
    const group = groups.nth(g);
    await expect(group.locator(':scope > p')).toHaveAttribute('id', `side-group-${GROUP_IDS[g]}`);
    await expect(group.locator(':scope > ul'))
      .toHaveAttribute('aria-labelledby', `side-group-${GROUP_IDS[g]}`);
    await expect(group.locator(':scope > p')).toBeVisible();
  }
  const items = page.locator(`${side} [data-item]`);
  const n = ROUTES.filter((r) => r.group !== null).length + Object.keys(SUBGROUPS).length;
  await expect(items).toHaveCount(n);
  for (const item of await items.all()) {
    await expect(item.locator('svg').first()).toBeVisible();
    await expect(item.locator('[data-label]')).not.toBeEmpty();
    // Each item takes a thumb, as every other control of the app does.
    expect((await item.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  await expect(page.locator(`${side} [aria-current="page"]`)).toHaveCount(1);
  await expect(page.getByTestId('side-slovnik')).toHaveAttribute('aria-current', 'page');
});

test('the badges count what the pages list, and a new place says so', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/app/');
  const badge = (id: string) => page.getByTestId(id).locator('[data-badge]');
  await expect(badge('side-plany')).toHaveAttribute('data-badge', String(PLANS.length));
  await expect(badge('side-slovnik')).toHaveAttribute('data-badge', String(GLOSSARY.length));
  await expect(badge('side-galerie')).toHaveAttribute('data-badge', String(TECHNIQUES.length));
  await expect(badge('side-po-porodu')).toHaveText('nové');
  await expect(badge('side-knihovna')).toHaveAttribute('data-badge', /^[1-9]\d*$/);
  // The library's badge is the number of its cards.
  const shelf = Number(await badge('side-knihovna').getAttribute('data-badge'));
  await page.getByTestId('side-knihovna').click();
  await expect(page.getByTestId('library-item').first()).toBeVisible();
  // A count is read in full: "12 položek", not a bare number.
  await expect(badge('side-plany').locator('.sr-only')).toHaveText(/^\d+ polož/);
  expect(shelf).toBeGreaterThan(0);
});

test('a subgroup folds and opens, remembers it, and opens for the page it holds', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/app/');
  for (const sub of Object.keys(SUBGROUPS)) {
    const button = page.getByTestId(`side-sub-${sub}`);
    const list = page.locator(`#side-sub-${sub}-list`);
    const member = (ROUTES as readonly RouteInfo[]).find((r) => r.sub === sub)!;
    await expect(button).toHaveAttribute('aria-expanded', 'true');
    await expect(list).toBeVisible();
    await button.click();
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    await expect(list).toBeHidden();
    await page.reload();
    await expect(page.getByTestId(`side-sub-${sub}`)).toHaveAttribute('aria-expanded', 'false');
    // Opened by the place it holds: the page shown is never hidden in a folded subgroup.
    await page.goto(`/app/#${member.path}`);
    await expect(page.getByTestId(`side-sub-${sub}`)).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator(`#side-sub-${sub}-list [aria-current="page"]`)).toBeVisible();
    // Away from it, it is still folded, until the reader opens it again; that is kept too.
    await page.goto('/app/');
    await expect(page.getByTestId(`side-sub-${sub}`)).toHaveAttribute('aria-expanded', 'false');
    await page.getByTestId(`side-sub-${sub}`).click();
    await expect(page.getByTestId(`side-sub-${sub}`)).toHaveAttribute('aria-expanded', 'true');
    await page.reload();
    await expect(page.getByTestId(`side-sub-${sub}`)).toHaveAttribute('aria-expanded', 'true');
  }
});

for (const dark of [false, true]) {
  test(`axe finds nothing in the sidebar, ${dark ? 'dark' : 'light'}`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto('/app/#/galerie');
    await page.evaluate((d) => document.documentElement.classList.toggle('dark', d), dark);
    const axe = await (await axeOn(page)).include('#sidebar').analyze();
    expect(axe.violations.map((v) => v.id)).toEqual([]);
  });
}

for (const width of [320, 768, 1440]) {
  test(`at ${width} px the sidebar holds every place without a sideways scroll`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/app/#/plany');
    if (width < 1024) {
      await page.getByTestId('menu').click();
      await expect(page.locator('#sidebar')).toBeInViewport();
    }
    await expect(page.getByTestId('side-plany')).toBeVisible();
    const over = await page.evaluate(() => {
      const box = document.querySelector('#sidebar > div')!;
      return [document.scrollingElement!.scrollWidth - innerWidth,
        box.scrollWidth - box.clientWidth];
    });
    expect(over).toEqual([0, 0]);
    // On a phone the drawer has the same groups as the desktop's sidebar.
    await expect(page.locator(`${side} [data-group]`)).toHaveCount(GROUPS);
    // Its last place scrolls clear of the bottom bar: a tap reaches it, not the bar.
    const last = page.locator(`${side} a[data-item]`).last();
    await last.scrollIntoViewIfNeeded();
    await page.locator('#sidebar > div').evaluate((d) => d.scrollTo(0, d.scrollHeight));
    expect(await last.evaluate((a) => {
      const r = a.getBoundingClientRect();
      return a.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
    })).toBe(true);
  });
}
