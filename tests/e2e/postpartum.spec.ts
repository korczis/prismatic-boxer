import type { Page } from '@playwright/test';
import { POSTPARTUM_KEY, PROGRAMME, statusOf } from '../../src/postpartum/programme';
import { switchLabel, THEMES } from '../../src/theme/themes';
import { onItsDevice, withoutLayer } from './a11y';
import { axeOn } from './axe';
import { expect, test } from './fixtures';

// The Po porodu programme (plan I051) and the themes (plan I050): the page in every theme of the
// registry at a phone's and a desktop's width, the one-time confirmation before a day starts, a
// day's timer, and the landing's link that opens the page in the pink theme.

const APP = 'app/';
const PAGE = `${APP}#/po-porodu`;
const DAY = PROGRAMME.days[0];
const WIDTHS = [
  { name: 'phone 360', width: 360, height: 740 },
  { name: 'desktop 1280', width: 1280, height: 800 },
] as const;

/** Axe (WCAG 2 A and AA) on the page's main content in the theme it shows; no sideways scroll;
 *  every control a thumb's size. */
async function usable(page: Page, what: string): Promise<void> {
  const width = await page.evaluate(() => document.documentElement.clientWidth);
  const scroll = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(scroll, `${what}: no horizontal scroll`).toBeLessThanOrEqual(width);
  const small = await page.locator('#app button:visible, #app [data-card]:visible')
    .evaluateAll((els) => els.filter((e) => {
      const r = e.getBoundingClientRect();
      return r.width < 44 || r.height < 44;
    }).map((e) => e.getAttribute('data-testid')));
  expect(small, `${what}: controls under 44 px`).toEqual([]);
  const axe = await withoutLayer(page, async () => (await axeOn(page)).include('#main')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze());
  expect(axe.violations.map((v) => `${what} ${v.id}: ${v.nodes.map((n) => n.target.join(' '))
    .join(', ')}`)).toEqual([]);
}

for (const w of WIDTHS) {
  test.describe(`at ${w.name}`, () => {
    test.use({ viewport: { width: w.width, height: w.height } });

    for (const theme of THEMES) {
      test(`the programme and a day hold in ${theme.id}`, async ({ page, isMobile }) => {
        onItsDevice(isMobile, w.width);
        await page.goto(`${APP}?theme=${theme.id}#/po-porodu`);
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme.id);
        await expect(page.getByTestId('postpartum-safety')).toBeVisible();
        await expect(page.getByTestId('postpartum-day')).toHaveCount(PROGRAMME.days.length);
        await usable(page, `${theme.id} programme`);
        await page.getByTestId('postpartum-day').first().click();
        await expect(page.getByTestId('postpartum-day-detail')).toHaveAttribute('data-day', DAY.id);
        await expect(page.getByTestId('postpartum-block')).toHaveCount(DAY.blocks.length);
        await usable(page, `${theme.id} day`);
      });
    }
  });
}

test('a day starts only after the one-time confirmation, kept on this device', async ({
  page,
}) => {
  await page.clock.install();
  await page.goto(`${PAGE}?day=${DAY.id}`);
  await expect(page.getByTestId('postpartum-locked')).toBeVisible();
  await expect(page.getByTestId('player-start')).toHaveCount(0);
  const clear = page.getByTestId('postpartum-clear');
  await expect(clear).toBeDisabled();
  await page.getByTestId('postpartum-confirm').check();
  await expect(clear).toBeEnabled();
  await page.getByTestId('postpartum-confirm').uncheck();
  await expect(clear).toBeDisabled();
  await page.getByTestId('postpartum-confirm').check();
  await clear.click();
  await expect(page.getByTestId('postpartum-cleared')).toBeVisible();
  expect(await page.evaluate((k) => localStorage.getItem(k), POSTPARTUM_KEY)).toBe('cleared');
  // Asked once: a reload remembers it.
  await page.reload();
  await expect(page.getByTestId('postpartum')).toHaveAttribute('data-cleared', 'true');

  // The day's timer: block by block, paused, skipped, stopped.
  const player = page.getByTestId('postpartum-player');
  await page.getByTestId('player-start').click();
  await expect(player).toContainText(`1/${DAY.blocks.length}`);
  await expect(page.getByTestId('postpartum-block').first()).toHaveAttribute('aria-current',
    'step');
  // A tick changes the clock's text only: the focused button stays the same element, and the
  // live region is the block's name, not the ticking clock.
  await expect(player).not.toHaveAttribute('aria-live', /.*/);
  await expect(page.getByTestId('player-status')).toHaveAttribute('aria-live', 'polite');
  await page.getByTestId('player-next').focus();
  const focused = await page.evaluateHandle(() => document.activeElement!);
  const status = await page.getByTestId('player-status').textContent();
  await page.clock.runFor(3000);
  expect(await page.evaluate((el) => el === document.activeElement && el.isConnected, focused))
    .toBe(true);
  await expect(page.getByTestId('player-status')).toHaveText(status!);
  await page.clock.runFor(DAY.blocks[0].seconds * 1000 - 2500);
  await expect(player).toContainText(`2/${DAY.blocks.length}`);
  expect(await page.evaluate((el) => el === document.activeElement, focused)).toBe(true);
  await page.getByTestId('player-pause').click();
  const paused = await player.textContent();
  await page.clock.runFor(5000);
  await expect(player).toHaveText(paused!);
  await page.getByTestId('player-resume').click();
  await page.clock.runFor(1500);
  await expect(player).not.toHaveText(paused!);
  for (let k = 2; k < DAY.blocks.length; k++) await page.getByTestId('player-next').click();
  await expect(player).toContainText(`${DAY.blocks.length}/${DAY.blocks.length}`);
  await page.getByTestId('player-next').click();
  await expect(player).toContainText(PROGRAMME.player.done.cs);
  await page.getByTestId('player-start').click();
  await page.clock.runFor(DAY.blocks.reduce((n, b) => n + b.seconds, 0) * 1000 + 2000);
  await expect(player).toContainText(PROGRAMME.player.done.cs);
  await page.getByTestId('player-start').click();
  await page.getByTestId('player-stop').click();
  await expect(page.getByTestId('player-start')).toBeVisible();

  // Taken back, it asks again.
  await page.getByTestId('postpartum-back').click();
  await page.getByTestId('postpartum-withdraw').click();
  await expect(page.getByTestId('postpartum-safety')).toBeVisible();
  expect(await page.evaluate((k) => localStorage.getItem(k), POSTPARTUM_KEY)).toBeNull();
});

test('the page is honest: what is timed, counted and coming, what is left out, and its sources',
  async ({ page }) => {
    await page.goto(PAGE);
    await expect(page.getByTestId('explain-postpartum')).toBeVisible();
    await expect(page.getByTestId('postpartum-left-out')).toContainText('sklapovačky');
    await expect(page.getByTestId('postpartum-left-out')).toContainText('zkracovačky');
    const source = page.getByTestId('postpartum-source').first();
    await expect(source).toHaveAttribute('href', PROGRAMME.sources[0].url);
    await expect(source).toHaveAttribute('target', '_blank');
    await expect(page.getByTestId('postpartum-counting')).toContainText(
      PROGRAMME.moves.squats.name.cs);
    // A day of coming moves shows each with its guide and status; a counted one links the camera.
    const day = PROGRAMME.days.find((d) => d.blocks.some((b) => b.move === 'squats'))!;
    await page.goto(`${PAGE}?day=${day.id}`);
    for (const [i, b] of day.blocks.entries()) {
      const block = page.getByTestId('postpartum-block').nth(i);
      const status = statusOf(PROGRAMME.moves[b.move], b.move);
      await expect(block.getByTestId('move-status')).toHaveAttribute('data-status', status);
      await expect(block.getByTestId('block-camera')).toHaveCount(status === 'counted' ? 1 : 0);
    }
    await page.locator('[data-move="squats"]').getByTestId('block-camera').click();
    await expect(page).toHaveURL(/#\/trenink\?mode=single&ex=squats/);
    await page.goto(`${PAGE}?day=den-3`);
    await expect(page.locator('[data-move="kalanetika"]').getByTestId('block-note'))
      .toContainText('nespočítá');
  });

test('the landing\'s link opens the programme in the pink theme, and it is remembered', async ({
  page,
}) => {
  await page.goto('./');
  const link = page.getByTestId('postpartum-open');
  await link.scrollIntoViewIfNeeded();
  await expect(page.getByTestId('landing-postpartum')).toContainText(
    PROGRAMME.landing.title.cs);
  await link.click();
  // The link asks for the theme once: remembered, then taken out of the address.
  await expect(page).toHaveURL(/app\/#\/po-porodu$/);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'ruzova');
  await expect(page.locator('html')).not.toHaveClass(/dark/);
  await expect(page.getByTestId('postpartum')).toBeVisible();
  const primary = await page.evaluate(() => getComputedStyle(document.documentElement)
    .getPropertyValue('--color-primary-400').trim());
  expect(primary).toBe(THEMES.find((t) => t.id === 'ruzova')!.colors.primary![400]);
  expect(await page.evaluate(() => localStorage.getItem('color-theme'))).toBe('ruzova');
  // Remembered: the app's overview opens pink too, and so does the landing, whose charts follow.
  await page.goto(APP);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'ruzova');
  await page.goto('./');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'ruzova');
  await page.locator('#vitalni-funkce').scrollIntoViewIfNeeded();
  await expect(page.getByTestId('chart-elbow')).toHaveAttribute('data-rendered', 'ruzova',
    { timeout: 10_000 });
});

test('a link\'s theme is honoured once: a later choice survives the reload', async ({ page }) => {
  await page.goto(`${APP}?a=1&theme=ruzova#/nastaveni`);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'ruzova');
  await expect(page).toHaveURL(/app\/\?a=1#\/nastaveni$/);
  await page.getByTestId('f-theme').selectOption('dark');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('html')).toHaveClass(/dark/);
  for (const url of ['./?theme=ruzova', './projekt/?theme=ruzova']) {
    await page.goto(url);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'ruzova');
    await expect(page).not.toHaveURL(/theme=/);
    await page.getByTestId('theme-toggle').first().click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  }
});

test('Settings, the landing and the project page switch to every theme', async ({ page }) => {
  await page.goto(`${APP}#/nastaveni`);
  for (const t of THEMES) {
    await page.getByTestId('f-theme').selectOption(t.id);
    await expect(page.locator('html')).toHaveAttribute('data-theme', t.id);
  }
  await page.getByTestId('f-theme').selectOption('system');
  expect(await page.evaluate(() => localStorage.getItem('color-theme'))).toBe('system');
  // The 3D laboratory's skeleton takes the theme's accent when the theme changes.
  await page.goto(`${APP}#/laborator`);
  const skeleton = page.getByTestId('lab-stage').getByTestId('skeleton').first();
  const accent = (id: string) => THEMES.find((t) => t.id === id)!.skeleton.accent;
  for (const id of ['dark', 'light', 'ruzova']) {
    await page.getByTestId('theme-toggle').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', id);
    await expect(skeleton).toHaveAttribute('data-accent', accent(id));
  }
  for (const url of ['./?theme=dark', './projekt/?theme=dark']) {
    await page.goto(url);
    const toggle = page.getByTestId('theme-toggle').first();
    await expect(toggle).toHaveAccessibleName(switchLabel('dark', false, 'cs'));
    for (const id of ['light', 'ruzova', 'dark']) {
      await toggle.click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', id);
      // Its name and picture are the registry's: this theme, and the one a press goes to.
      await expect(toggle).toHaveAccessibleName(switchLabel(id, false, 'cs'));
      await expect(toggle.locator(`[data-theme-icon="${id}"]`)).toBeVisible();
    }
  }
});
