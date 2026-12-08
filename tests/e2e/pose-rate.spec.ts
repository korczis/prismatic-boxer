import type { Page } from '@playwright/test';
import type { PoseFrame } from '../../src/vision/types';
import { expect, test } from './fixtures';
import { camera, startCamera, video } from './synthetic-video';

/**
 * What the living background costs the pose model, measured on one machine: the camera trains
 * with the background switched on, switched off, and with a still layer painted under the page
 * (what the app did before it took the layer away there), in turns. CI runs it alone, after the
 * suite, for a change to src/ambient; a rate depends on the runner, so only the three rates of
 * one run compare. Elsewhere: POSE_RATE=1 npx playwright test --project=pose pose-rate
 */
const ROUNDS = 3;
const POSES = 16;

test.use(camera(video('desk-windmill', {
  motion: 'circlesSide', seconds: 6, zoom: 1.6, centre: { x: 0.5, y: 0.35 }, pace: 0.5,
})));

/** Poses a second over POSES poses, without the first two (the model warms up). */
async function rate(page: Page): Promise<number> {
  const times = () => page.evaluate(() =>
    ((globalThis as unknown as { boxerFrames?: PoseFrame[] }).boxerFrames ?? []).map((f) => f.t));
  await page.evaluate(() => {
    (globalThis as unknown as { boxerFrames?: PoseFrame[] }).boxerFrames?.splice(0);
  });
  await expect.poll(async () => (await times()).length, { timeout: 60_000 })
    .toBeGreaterThanOrEqual(POSES);
  const t = (await times()).slice(2);
  return ((t.length - 1) * 1000) / (t.at(-1)! - t[0]);
}

test('pose rate with the background on, off, and as a still layer', async ({ page }) => {
  test.skip(!process.env.POSE_RATE, 'a measurement, run alone: POSE_RATE=1');
  test.setTimeout(600_000);
  const host = page.getByTestId('ambient');
  const rates: Record<string, number[]> = { on: [], off: [], still: [] };
  for (let k = 0; k < ROUNDS; k++) {
    for (const how of Object.keys(rates)) {
      await page.goto('./projekt/');
      await page.evaluate((v) => localStorage.setItem('boxer.ambient', v),
        how === 'off' ? 'off:1' : '1');
      await startCamera(page, '&record=1');
      await expect(page.getByTestId('presence')).toHaveAttribute('data-present', 'true', {
        timeout: 30_000 });
      await expect(host).toBeHidden();
      await expect(host.locator('canvas')).toHaveCount(0);
      if (how === 'still') {
        await host.evaluate((h) => {
          const c = Object.assign(document.createElement('canvas'), { width: 160, height: 100 });
          const ctx = c.getContext('2d')!;
          const g = ctx.createLinearGradient(0, 0, 160, 100);
          g.addColorStop(0, '#d9f63f');
          g.addColorStop(1, '#0a0c08');
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, 160, 100);
          h.style.setProperty('--ambient-filter', 'blur(0px)');
          h.append(c);
          h.removeAttribute('hidden');
        });
        await expect(host).toBeVisible();
      }
      rates[how].push(await rate(page));
      console.log(`pose rate: background ${how}, ${rates[how].at(-1)!.toFixed(2)} poses/s`);
    }
  }
  for (const [how, all] of Object.entries(rates)) {
    const line = `background ${how}: ${all.map((r) => r.toFixed(2)).join(', ')} poses/s`;
    test.info().annotations.push({ type: 'pose rate', description: line });
    console.log(`pose rate, ${line}`);
    expect(all).toHaveLength(ROUNDS);
  }
});
