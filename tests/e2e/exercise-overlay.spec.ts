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
  { demo: 'lunges', exercise: 'lunges', marks: /arc:\w+ .*arc:\w+/ },
  { demo: 'jacks', exercise: 'jumpingJacks', marks: /line:\w+ line:\w+ line:\w+ label:\w+/ },
  { demo: 'plank', exercise: 'plank', marks: /line:ok line:ok line:ok dot:ok/ },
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
