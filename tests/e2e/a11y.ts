import type { Locator, Page } from '@playwright/test';
import { axeOn } from './axe';
import { expect, test } from './fixtures';

/** The two widths every new view is checked at: a small phone and a wide desktop. */
export const WIDTHS = [
  { name: 'phone 360', width: 360, height: 740 },
  { name: 'desktop 1440', width: 1440, height: 900 },
] as const;

/**
 * Runs `judge` (axe) with the living background out of the way: over a canvas axe calls a text's
 * contrast "incomplete" and judges nothing. The layer itself is judged by worstContrast() in
 * ambient.spec.ts.
 */
export async function withoutLayer<T>(page: Page, judge: () => Promise<T>): Promise<T> {
  const display = (v: string) => page.evaluate((d) => {
    const layer = document.getElementById('ambient');
    if (layer) layer.style.display = d;
  }, v);
  await display('none');
  const out = await judge();
  await display('');
  return out;
}

/**
 * A test that sets its own width runs once, on the device that has it: a phone's width in the
 * mobile project (touch, a phone's pixels), a wide one in the desktop project.
 */
export function onItsDevice(isMobile: boolean, width: number): void {
  test.skip(isMobile !== width < 768, 'this width runs in the other project');
}

/** Opens the row a phone folds a page's explanation into; a wide page has no such row. */
export async function unfold(page: Page, id: string): Promise<void> {
  const row = page.getByTestId(`explain-${id}-all`).locator('> summary');
  await expect(row).toHaveCount(1);
  if (await row.isVisible()) await row.click();
}

/** Controls a thumb must hit: buttons, button-like links and the shell's glove targets. */
const CONTROLS = '#app button:visible, #app a[role="button"]:visible, #app .glove:visible';

/**
 * The page passes axe (WCAG 2 A and AA) in both themes, scrolls only vertically, and every control is at
 * least `min` CSS pixels in both directions. Inline links inside sentences are exempt, as
 * WCAG 2.5.8 exempts them.
 */
export async function expectUsable(page: Page, min = 44): Promise<void> {
  const width = await page.evaluate(() => document.documentElement.clientWidth);
  const scroll = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(scroll, 'no horizontal scroll').toBeLessThanOrEqual(width);
  const small = await page.locator(CONTROLS).evaluateAll((els, m) => els
    .map((e) => ({ e, r: e.getBoundingClientRect() }))
    .filter(({ r }) => r.width < m || r.height < m)
    .map(({ e, r }) => `${e.getAttribute('data-testid') ?? e.textContent?.trim()} `
      + `${Math.round(r.width)}x${Math.round(r.height)}`), min);
  expect(small, `controls under ${min} px`).toEqual([]);
  for (const dark of [false, true]) {
    await page.evaluate((d) => document.documentElement.classList.toggle('dark', d), dark);
    const axe = await withoutLayer(page, async () => (await axeOn(page)).include('#main')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze());
    expect(axe.violations.map((v) => `${dark ? 'dark' : 'light'} ${v.id}: ${v.nodes
      .map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
  }
}

/** Every image under `root` loaded and is no wider than its container. */
export async function expectFiguresFit(page: Page, selector: string): Promise<number> {
  const figs = page.locator(selector);
  await expect(figs.first()).toBeVisible();
  for (const img of await figs.all()) {
    await img.scrollIntoViewIfNeeded();
    await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.complete
      && i.naturalWidth > 0)).toBe(true);
  }
  const bad = await figs.evaluateAll((els) => els.filter((e) => {
    const img = e as HTMLImageElement;
    const box = img.parentElement!.getBoundingClientRect();
    return !img.complete || img.naturalWidth === 0
      || img.getBoundingClientRect().width > box.width + 1;
  }).map((e) => (e as HTMLImageElement).src));
  expect(bad, 'figures that did not load or overflow').toEqual([]);
  return figs.count();
}

/** A figure filling the screen is as wide as the screen allows, up to max-w-3xl (768 px), and its
 *  controls are still on the screen. */
export async function expectWideFigure(page: Page, figure: Locator): Promise<void> {
  const { width, height } = page.viewportSize()!;
  // The frame stands 8 px from the edge, with a border of 1 px and 16 px of padding.
  await expect.poll(async () => Math.round((await figure.locator(
    '[data-bind="figure"]').boundingBox())!.width))
    .toBe(Math.min(768, width - 50));
  const button = (await figure.getByTestId('figure-max').boundingBox())!;
  expect(button.y + button.height).toBeLessThanOrEqual(height);
}
