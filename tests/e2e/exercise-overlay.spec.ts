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
  { demo: 'highKnees', exercise: 'highKnees',
    marks: /line:\w+ line:\w+ (label:\w+ )?line:\w+/ },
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

/** The count the gauge shows, '' when it shows none. */
const gaugeCount = async (page: Page) =>
  /\|(\d+) · /.exec(await page.getByTestId('overlay').getAttribute('data-gauge') ?? '')?.[1] ?? '';

/** From here on the page's time moves only with runFor. */
async function stopClock(page: Page) {
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
}

/** A guided set still in its countdown, the gauge drawn, however late the kernel loads. */
async function openSet(page: Page, q: string) {
  await page.clock.install({ time: new Date('2026-12-07T07:00:00') });
  await page.clock.pauseAt(new Date('2026-12-07T07:00:01'));
  await page.goto(`app/#/trenink?mode=single&${q}`);
  await expect(async () => {
    await page.clock.runFor(10);
    expect(await page.getByTestId('overlay').getAttribute('data-gauge')).toMatch(/\|\D/);
  }).toPass({ intervals: [50] });
}

for (const demo of ['circles', 'squats', 'lunges', 'jacks', 'highKnees', 'plank']) {
  test(`the gauge counts the ${demo} the big number and the journal count`, async ({ page }) => {
    await open(page, `&demo=${demo}`);
    await stopClock(page);
    const big = page.getByTestId('rep-count');
    for (const ms of [8000, 4000, 4000]) {
      await page.clock.runFor(ms);
      await expect(async () => {
        // The canvas reports every 250 ms.
        await page.clock.runFor(50);
        const n = await big.getAttribute('data-count');
        expect(Number(n)).toBeGreaterThan(0);
        expect(await gaugeCount(page)).toBe(n);
      }).toPass();
    }
    const last = await big.getAttribute('data-count');
    await page.getByTestId('stop').click();
    await expect(page.getByTestId('auto-saved-item').first()).toContainText(
      new RegExp(`\\b${last}\\b`));
  });
}

test('in a set the gauge follows the corrected reps, and a rest shows no count', async ({
  page,
}) => {
  await openSet(page, 'ex=pushups&src=demo&demo=pushups');
  // The countdown: the demo athlete already moves, nothing is counted yet.
  expect(await gaugeCount(page)).toBe('');
  await expect(async () => {
    await page.clock.runFor(250);
    await expect(page.getByTestId('add-rep')).toBeVisible({ timeout: 1 });
  }).toPass({ intervals: [10] });
  await page.clock.runFor(3000);
  for (let i = 0; i < 3; i++) {
    await page.getByTestId('add-rep').click();
    await page.clock.runFor(450);
  }
  await expect(async () => {
    await page.clock.runFor(50);
    const n = await page.getByTestId('rep-count').getAttribute('data-count');
    expect(Number(n)).toBeGreaterThan(3);
    expect(await gaugeCount(page)).toBe(n);
  }).toPass();
  await page.getByTestId('confirm').click();
  await page.clock.runFor(4000);
  expect(await gaugeCount(page)).toBe('');
});

test('in timed rounds the gauge counts the rounds, not the countdown', async ({
  page,
}) => {
  await openSet(page, 'ex=armCircles&src=demo&demo=circles');
  expect(await gaugeCount(page)).toBe('');
  // The first count the gauge shows is the round's own, though the athlete circled before it.
  await expect(async () => {
    await page.clock.runFor(100);
    expect(await gaugeCount(page)).not.toBe('');
  }).toPass({ intervals: [10] });
  expect(Number(await gaugeCount(page))).toBeLessThanOrEqual(1);
  await page.clock.runFor(5000);
  expect(Number(await gaugeCount(page))).toBeGreaterThan(3);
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
    await page.setViewportSize({ width: 322, height: 640 });
    // The observer reports the new size on a drawn frame, which the page's clock does not run.
    await page.waitForTimeout(100);
    await page.clock.runFor(1500);
    expect((await gaps()).above).toBeGreaterThan(0);
  });
}
