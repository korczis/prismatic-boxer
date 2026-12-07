import { expectUsable, WIDTHS } from './a11y';
import { expect, test } from './fixtures';
import { camera, keepTrace, startCamera, video } from './synthetic-video';

/**
 * The real camera path end to end: Chromium's fake camera plays a video of the synthetic
 * athlete (rendered here from src/demo/synth.ts, nothing filmed), the real MediaPipe model finds
 * the body in it, the analysers count, and the framing overlay judges the picture.
 */
// A person at a desk, framed well, circling the arms: windmills face on, the upper body filling
// the picture as a laptop camera frames it.
test.use(camera(video('desk-windmill', {
  motion: 'circlesSide', seconds: 6, zoom: 1.6, centre: { x: 0.5, y: 0.35 },
})));

test.describe('a person at a desk, framed well, circling the arms', () => {
  test('the camera sees the athlete, counts arm circles and says the framing is right', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await startCamera(page, '&record=1');
    try {
      await expect(page.getByTestId('presence')).toHaveAttribute('data-present', 'true', {
        timeout: 20_000,
      });
      const advice = page.getByTestId('framing-advice');
      await expect(advice).toHaveAttribute('data-advice', 'ok', { timeout: 20_000 });
      await expect(advice).toHaveText('Záběr sedí');
      await expect(page.getByTestId('framing-joints').locator('[data-joint="shoulders"]'))
        .toHaveAttribute('data-seen', '2');
      await expect(page.getByTestId('framing-fits')).toHaveAttribute('data-fits', /armCircles/);
      await expect(page.getByTestId('framing-reach').first()).toHaveAttribute('data-fits', 'true');
      await expect(page.getByTestId('detected-exercise')).toHaveAttribute('data-exercise',
        'armCircles', { timeout: 30_000 });
      await expect.poll(async () => Number(await page.getByTestId('rep-count')
        .getAttribute('data-count')), { timeout: 30_000 }).toBeGreaterThanOrEqual(3);
      // ?record=1 keeps the landmarks the model returned (never a picture).
      const recorded = await page.evaluate(() =>
        (globalThis as unknown as { boxerFrames?: unknown[] }).boxerFrames?.length ?? 0);
      expect(recorded).toBeGreaterThan(10);
    } finally {
      // What the analysers were fed, kept as a replay trace in the evidence.
      const times = await keepTrace(page, test.info(), 'desk-windmill').catch(() => []);
      const gaps = times.slice(1).map((t, i) => t - times[i]).sort((x, y) => x - y);
      // TEMPORARY diagnostics for #18
      const q = await page.evaluate(() => {
        const v = document.querySelector('video');
        const pq = v?.getVideoPlaybackQuality();
        return `video ${pq?.totalVideoFrames} shown ${pq?.droppedVideoFrames} dropped`
          + ` at ${v?.currentTime.toFixed(1)} s`;
      }).catch(() => '');
      console.log(`framing-diag: ${q}; detected ${await page.getByTestId('detected-exercise')
        .getAttribute('data-exercise').catch(() => '?')}; hint ${await page
        .getByTestId('hud-hint').getAttribute('data-reason').catch(() => '?')}; `
        + `framing-diag: ${times.length} frames over ${Math.round(times.at(-1) ?? 0)}`
        + ` ms; gap p50 ${gaps[gaps.length >> 1]} p90 ${gaps[Math.floor(gaps.length * 0.9)]}`
        + ` max ${gaps.at(-1)}`);
    }

    // The overlay can be turned off, and the choice is in the address.
    await page.getByTestId('framing-toggle').click();
    await expect(page.getByTestId('framing')).toBeHidden();
    await expect(page.getByTestId('framing-toggle')).toHaveAttribute('aria-pressed', 'false');
    expect(page.url()).toContain('overlay=0');
    await page.getByTestId('framing-toggle').click();
    await expect(page.getByTestId('framing-advice')).toBeVisible();
    await page.getByTestId('stop').click();
    await expect(page.getByTestId('framing')).toBeHidden();
    await expect(page.getByTestId('toast').last()).toContainText('Točení rukama');
  });

  test('an overlay turned off in the address stays off; turned on, it fits phone and desktop',
    async ({ page }) => {
      test.setTimeout(120_000);
      await startCamera(page, '&overlay=0');
      await expect(page.getByTestId('framing-toggle')).toHaveAttribute('aria-pressed', 'false');
      await expect(page.getByTestId('presence')).toHaveAttribute('data-present', 'true', {
        timeout: 20_000,
      });
      await expect(page.getByTestId('framing')).toBeHidden();
      await page.getByTestId('framing-toggle').click();
      for (const w of WIDTHS) {
        await page.setViewportSize({ width: w.width, height: w.height });
        await expect(page.getByTestId('framing-advice')).toBeVisible();
        await expectUsable(page);
      }
    });
});
