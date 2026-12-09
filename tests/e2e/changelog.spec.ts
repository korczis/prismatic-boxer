import { expectUsable, onItsDevice, WIDTHS } from './a11y';
import { pending } from '../../scripts/release/changelog.mjs';
import { merged } from '../../scripts/release/lib.mjs';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

// The page lists pending(): CHANGELOG.md with the release being built on top, if any.
const md = pending();
const releases = [...md.matchAll(/^## v(\S+) — /gm)].map((m) => m[1]);
const changes = md.split('\n').filter((l) => l.startsWith('- ')).length;
/** The releases tagged already, newest first (CHANGELOG.md may trail them). */
const released = merged().map((t: string) => t.replace(/^v/, '')).reverse();

test('the app beside its brand and the landing above its title show the version, leading on',
  async ({ page, isMobile }) => {
    test.skip(isMobile, 'one width is enough: the badge is the same at every width from 640 px');
    // The version is the build's (derived, never typed): the same on both surfaces.
    const seen: string[] = [];
    for (const url of ['app/', './']) {
      await page.goto(url);
      const badge = page.getByTestId('version-badge').first();
      await expect(badge).toBeVisible();
      const version = (await badge.getAttribute('data-version'))!;
      expect(version).toMatch(/^\d+\.\d+\.\d+$/);
      await expect(badge).toContainText(`v${version}`);
      seen.push(version);
    }
    expect(seen[0]).toBe(seen[1]);
    await page.getByTestId('version-badge').first().click();
    await expect(page).toHaveURL(/app\/#\/zmeny$/);
    await expect(page.getByTestId('release').first()).toHaveAttribute('data-version', releases[0]);
  });

/** The navbar's row in the page: one row, and nothing in it overflows (#119). */
const navbarRow = (page: Page) => page.evaluate(() => {
  const row = document.getElementById('navbar-row')!;
  const [first, last] = [row.firstElementChild!, row.lastElementChild!]
    .map((e) => e.getBoundingClientRect());
  return {
    oneRow: last.top < first.top + first.height / 2,
    overflow: row.scrollWidth - row.clientWidth,
    right: last.right,
  };
});

test('the navbar is one row at every width, which then covers none of the page', async ({
  page,
}) => {
  // The navbar is fixed: a second row would hide the crumbs beneath, as it did at 360 px on
  // Linux fonts (#119). The row cannot wrap; when it is short the brand's name truncates, and
  // the version badge shows only while the name is whole.
  const badge = page.getByTestId('version-badge');
  for (const width of [360, 390, 412, 640, 768, 1024, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('app/#/k/constant');
    await expect(page.locator('#crumbs')).toBeVisible();
    if (width < 640) await expect(badge).toBeHidden();
    const row = await navbarRow(page);
    expect(row.oneRow, `${width} px`).toBe(true);
    expect(row.overflow, `${width} px`).toBeLessThanOrEqual(0);
    const nav = (await page.locator('nav[aria-label="Hlavní"]').boundingBox())!;
    const crumbs = (await page.locator('#crumbs').boundingBox())!;
    expect(nav.y + nav.height, `${width} px`).toBeLessThanOrEqual(crumbs.y);
  }
  // A desktop has the room. A brand that no longer leaves it (wider fonts, a longer name)
  // gives the badge up at the next resize rather than overflow the bar.
  await expect(badge).toBeVisible();
  await page.addStyleTag({ content: '[data-testid="brand"] { min-width: 64rem }' });
  await page.setViewportSize({ width: 1279, height: 800 });
  await expect(badge).toBeHidden();
  await page.addStyleTag({ content: '[data-testid="brand"] { min-width: 0 }' });
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(badge).toBeVisible();
});

test('on a phone with wider fonts the brand truncates and the bar stays one row', async ({
  page,
}) => {
  // Fonts wider than this system's (Linux's were, #119), forced: the name gives way, the menu
  // and the actions stay whole and on screen, and the crumbs stay uncovered.
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('app/#/k/constant');
  await page.addStyleTag({ content: '[data-testid="brand-name"] { letter-spacing: 0.4em }' });
  const name = page.getByTestId('brand-name');
  await expect.poll(() => name.evaluate((e) => e.scrollWidth > e.clientWidth)).toBe(true);
  const row = await navbarRow(page);
  expect(row.oneRow).toBe(true);
  expect(row.overflow).toBeLessThanOrEqual(0);
  expect(row.right).toBeLessThanOrEqual(360);
  await expect(page.getByTestId('menu')).toBeInViewport({ ratio: 1 });
  await expect(page.getByTestId('theme-toggle')).toBeInViewport({ ratio: 1 });
  const nav = (await page.locator('nav[aria-label="Hlavní"]').boundingBox())!;
  const crumbs = (await page.locator('#crumbs').boundingBox())!;
  expect(nav.y + nav.height).toBeLessThanOrEqual(crumbs.y);
  // A truncated name is a short row: the badge is not shown there, even from sm up.
  await page.addStyleTag({ content: '[data-testid="brand-name"] { letter-spacing: 3em }' });
  await page.setViewportSize({ width: 640, height: 800 });
  await expect.poll(() => name.evaluate((e) => e.scrollWidth > e.clientWidth)).toBe(true);
  await expect(page.getByTestId('version-badge')).toBeHidden();
});

test('the changes page lists every release and change, and its filters live in the address',
  async ({ page, isMobile }) => {
    test.skip(isMobile, 'the widths below run the layout');
    await page.goto('app/#/zmeny');
    await expect(page.getByTestId('release')).toHaveCount(releases.length);
    await expect(page.getByTestId('change')).toHaveCount(changes);
    const running = (await page.getByTestId('version-badge').getAttribute('data-version'))!;
    await expect(page.getByTestId('changelog-running')).toContainText(`v${running}`);
    // A released version is marked in its place; one still being built says it is coming.
    // The release being built is marked as coming, and has no notes to lead to yet.
    for (const v of releases.filter((r) => !released.includes(r))) {
      await expect(page.locator(`[data-version="${v}"] [data-testid="release-coming"]`))
        .toBeVisible();
      await expect(page.locator(`[data-version="${v}"] [data-testid="release-notes"]`))
        .toHaveCount(0);
    }
    if (released.includes(running)) {
      await expect(page.locator(`[data-version="${running}"] [data-testid="release-current"]`))
        .toBeVisible();
    } else await expect(page.getByTestId('changelog-running')).toContainText(running);

    // A kind: only its changes, and the address says so.
    await page.getByTestId('kind-fix').click();
    await expect(page).toHaveURL(/kind=fix/);
    await expect(page.locator('[data-testid="change"]:not([data-kind="fix"])')).toHaveCount(0);
    await expect(page.getByTestId('kind-fix')).toHaveAttribute('aria-current', 'page');

    // A scope from a change's own badge, then the version select.
    await page.goto('app/#/zmeny');
    const scope = await page.getByTestId('change-scope').first().textContent();
    await page.getByTestId('change-scope').first().click();
    await expect(page).toHaveURL(new RegExp(`scope=${encodeURIComponent(scope!.trim())}`));
    await expect(page.locator(`[data-testid="change"]:not([data-scope="${scope!.trim()}"])`))
      .toHaveCount(0);
    await expect(page.getByTestId('changelog-scope')).toHaveValue(scope!.trim());
    await page.getByTestId('changelog-scope').selectOption('');
    await expect(page).not.toHaveURL(/scope=/);
    await page.getByTestId('changelog-version').selectOption(releases.at(-1)!);
    await expect(page).toHaveURL(new RegExp(`v=${releases.at(-1)!.replace(/\./g, '\\.')}`));
    await expect(page.getByTestId('release')).toHaveCount(1);

    // Words, kept in the address; nothing found says so.
    await page.goto('app/#/zmeny');
    await page.getByTestId('changelog-search').fill('I042');
    await expect(page).toHaveURL(/q=I042/);
    await expect(page.getByTestId('change').first()).toContainText('I042');
    // A change may name several issues: the one searched for leads to its own record.
    await expect(page.getByTestId('change-ref').filter({ hasText: /^I042$/ }).first())
      .toHaveAttribute('href', /\.ai\/repo\/project\/issues\/I042\.yaml$/);
    await page.getByTestId('changelog-search').fill('zzzz-nothing');
    await expect(page.getByTestId('changelog-empty')).toBeVisible();

    // A release leads to its notes, through GitHub's release search.
    await expect(page.getByTestId('release-notes')).toHaveCount(0);
    await page.goto(`app/#/zmeny?v=${released[0]}`);
    await expect(page.getByTestId('release-notes')).toHaveAttribute('href',
      new RegExp(`releases\\?q=v${released[0].replace(/\./g, '\\.')}`));
  });

for (const w of WIDTHS) {
  test(`the changes page is usable at ${w.name}`, async ({ page, isMobile }) => {
    onItsDevice(isMobile, w.width);
    await page.setViewportSize({ width: w.width, height: w.height });
    await page.goto('app/#/zmeny?kind=feat');
    await expect(page.getByTestId('release').first()).toBeVisible();
    await expectUsable(page);
  });
}
