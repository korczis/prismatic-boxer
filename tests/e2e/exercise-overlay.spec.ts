import type { Page } from '@playwright/test';
import { EXERCISES } from '../../src/vision/types';
import { expect, test } from './fixtures';

// The exercise layer of the overlay (I032): one analyser per exercise drawn over the picture,
// its thresholds on a gauge in the top band. The demo athlete does each exercise in a real
// browser; the canvas reports what the layer concluded.

async function open(page: Page, q: string) {
  await page.clock.install();
  await page.goto(`app/#/trenink?mode=auto&src=demo${q}`);
  await expect(async () => {
    await page.clock.runFor(300);
    // Either kernel: the exercise layer reads the analysers, not the biomechanics.
    await expect(page.getByTestId('overlay')).toHaveAttribute('data-kernel', /^(wasm|ts)$/,
      { timeout: 1 });
  }).toPass();
}

const CASES = [
  { demo: 'pushups', exercise: 'pushups', marks: /arc:\w+ .*line:ok/ },
  { demo: 'squats', exercise: 'squats', marks: /line:\w+ dot:\w+ arc:\w+/ },
  { demo: 'circles', exercise: 'armCircles', marks: /circle:muted circle:ok/ },
  { demo: 'shadowbox', exercise: 'shadowbox', marks: /circle:\w+ line:\w+ label:\w+/ },
] as const;

for (const c of CASES) {
  test(`the ${c.exercise} analyser draws its own layer over the picture`, async ({ page }) => {
    await open(page, `&demo=${c.demo}`);
    await page.clock.runFor(8000);
    const canvas = page.getByTestId('overlay');
    await expect(canvas).toHaveAttribute('data-layers', /\bexercise\b.*\bgauge$/);
    await expect(canvas).toHaveAttribute('data-exercise', c.exercise);
    await expect(canvas).toHaveAttribute('data-gauge', /^(ok|warn|bad|info|muted)\|\S/);
    await expect(canvas).toHaveAttribute('data-marks', c.marks);
  });
}

test('a sagging plank turns the body line red', async ({ page }) => {
  await open(page, '&demo=faults');
  await expect(async () => {
    await page.clock.runFor(250);
    await expect(page.getByTestId('overlay')).toHaveAttribute('data-marks', /line:bad/,
      { timeout: 1 });
  }).toPass();
});

test('the help explains the exercise layer of every exercise and its colours', async ({
  page,
}) => {
  await open(page, '&demo=pushups&panel=help');
  for (const e of EXERCISES) {
    await expect(page.getByTestId(`overlay-help-${e}`)).toBeVisible();
  }
  await expect(page.getByTestId('overlay-help-tones').locator('li')).toHaveCount(4);
});

test('the overlay switched off draws no exercise layer', async ({ page }) => {
  await open(page, '&demo=squats&hud=0');
  await page.clock.runFor(6000);
  await expect(page.getByTestId('overlay')).toHaveAttribute('data-overlay', 'skeleton');
  await expect(page.getByTestId('overlay')).toHaveAttribute('data-exercise', '');
});

test('the gauge counts what the big number and the journal count', async ({ page }) => {
  await open(page, '&demo=circles');
  const big = page.getByTestId('rep-count');
  for (const ms of [5000, 4000, 4000]) {
    await page.clock.runFor(ms);
    const n = await big.getAttribute('data-count');
    expect(Number(n)).toBeGreaterThan(0);
    await expect(page.getByTestId('overlay')).toHaveAttribute('data-gauge',
      new RegExp(`\\|${n} · `));
  }
  const last = await big.getAttribute('data-count');
  await page.getByTestId('stop').click();
  await expect(page.getByTestId('auto-saved-item').first()).toContainText(
    new RegExp(`\\b${last}\\b`));
});

for (const c of CASES) {
  test(`on a 320 px phone the framing guide leaves the ${c.exercise} gauge clear`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await open(page, `&demo=${c.demo}`);
    await page.clock.runFor(8000);
    await expect(page.getByTestId('overlay')).toHaveAttribute('data-gauge-at', /^\d/);
    // How far the gauge is from the advice above (or beside) it and from the list below it.
    const gaps = () => page.evaluate(() => {
      const rect = (id: string) => document.querySelector(`[data-testid="${id}"]`)!
        .getBoundingClientRect();
      const canvas = document.querySelector<HTMLElement>('[data-testid="overlay"]')!;
      const [left, top, bottom] = canvas.dataset.gaugeAt!.split(' ').map(Number);
      const box = rect('overlay');
      const advice = rect('framing-advice');
      return {
        above: Math.max(box.top + top - advice.bottom, box.left + left - advice.right),
        below: rect('framing-fits').top - box.top - bottom,
      };
    });
    const now = await gaps();
    expect(now.above).toBeGreaterThan(0);
    expect(now.below).toBeGreaterThan(0);
    // Advice that wraps to more lines, as a large system font makes it, moves the gauge down.
    await page.addStyleTag({
      content: '[data-testid="framing-advice"] { width: 9rem; height: 5rem }',
    });
    await page.clock.runFor(1500);
    expect((await gaps()).above).toBeGreaterThan(0);
  });
}
