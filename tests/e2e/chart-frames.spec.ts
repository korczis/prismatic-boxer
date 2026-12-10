import type { Page } from '@playwright/test';
import { demoOfExercise } from '../../src/analyser/run';
import { EXERCISES } from '../../src/vision/types';
import { expect, test } from './fixtures';

// Every chart frame of the app fills the viewport by its button and comes back by Escape, in both
// themes (src/ui/viz-frame.ts). The laboratories and the biomechanics panel have their own specs.

const APP = 'app/';
const PAGES = [
  ...EXERCISES.map((ex) => ({
    url: `#/trenink?mode=auto&src=demo&demo=${demoOfExercise(ex)}`, run: 9000,
    frames: ['exercise-live'],
  })),
  { url: '#/trenink?mode=auto&src=demo&demo=footwork', run: 9000, frames: ['footwork'] },
  { url: '#/ar?src=demo&go=1', run: 12_000, frames: ['ar-reaction', 'ar-accuracy'] },
  { url: '#/historie', run: 1000, frames: ['calendar', 'weekly'] },
  { url: '#/analyza?demo=1', run: 5000, frames: ['trend', 'weekly', 'punches', 'grades'] },
];

const height = (page: Page, frame: string) => page.locator(`[data-frame="${frame}"] canvas`)
  .first().evaluate((c) => c.getBoundingClientRect().height);

for (const { url, run, frames } of PAGES) {
  test(`every chart of ${url} fills the viewport and Escape brings it back`, async ({ page }) => {
    await page.clock.install();
    await page.goto(`${APP}${url}`);
    await page.clock.runFor(run);
    for (const dark of [true, false]) {
      await page.evaluate((d) => document.documentElement.classList.toggle('dark', d), dark);
      for (const id of frames) {
        const frame = page.locator(`[data-frame="${id}"]`);
        const button = page.getByTestId(`max-${id}`);
        // The demo analyses draw once workers computed the journal (#117): CI-sized limit.
        await expect(frame.locator('canvas').first()).toBeVisible({ timeout: 30_000 });
        const before = await height(page, id);
        await button.click();
        await expect(button).toHaveAttribute('aria-pressed', 'true');
        const box = (await frame.boundingBox())!;
        const view = page.viewportSize()!;
        expect(box.width).toBeGreaterThan(view.width - 20);
        expect(box.height).toBeGreaterThan(view.height - 20);
        // The chart itself grows, not only the card around it.
        await expect.poll(() => height(page, id)).toBeGreaterThan(before + 40);
        // No page shows through the frame.
        expect(await frame.evaluate((e) => getComputedStyle(e).backgroundColor))
          .not.toBe('rgba(0, 0, 0, 0)');
        await page.keyboard.press('Escape');
        await expect(frame).not.toHaveClass(/viz-max/);
        await expect(button).toBeFocused();
        await expect.poll(() => height(page, id)).toBe(before);
      }
    }
  });
}

test('a chart over the maximised stage closes first, the stage second', async ({ page }) => {
  await page.clock.install();
  // No fullscreen, as on an iPhone: the stage fills the page instead.
  await page.addInitScript(() => {
    Element.prototype.requestFullscreen = () => Promise.reject(new Error('no'));
  });
  await page.goto(`${APP}#/trenink?mode=auto&src=demo&demo=lunges`);
  await page.clock.runFor(9000);
  const stage = page.getByTestId('stage');
  await page.getByTestId('fullscreen').click();
  await expect(stage).toHaveClass(/stage-max/);
  await page.getByTestId('max-exercise-live').click();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('exercise-live')).not.toHaveClass(/viz-max/);
  await expect(stage).toHaveClass(/stage-max/);
  await page.keyboard.press('Escape');
  await expect(stage).not.toHaveClass(/stage-max/);
});
