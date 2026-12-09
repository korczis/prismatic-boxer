import { COUNT_MIN_FPS } from '../../src/analysis/gate';
import { JOURNAL_KEY } from '../../src/store/journal';
import { expectUsable, WIDTHS } from './a11y';
import { expect, test } from './fixtures';
import { camera, keepTrace, poseRate, startCamera, video } from './synthetic-video';

/**
 * The real camera path end to end: Chromium's fake camera plays a video of the synthetic
 * athlete (rendered here from src/demo/synth.ts, nothing filmed), the real MediaPipe model finds
 * the body in it, the analysers count, and the framing overlay judges the picture.
 */
// A person at a desk, framed well, circling the arms: windmills face on, the upper body filling
// the picture as a laptop camera frames it, one circle a second. A CI runner returns a pose only
// every 370 to 600 ms, far under the rate circles are counted within their error budget from
// (COUNT_MIN_FPS, content/quality/), where the quality gate rightly pauses the count. So the film
// plays slowed (the frame clock, src/vision/camera.ts): the fake camera shows each frame SLOW
// times as long, ?speed=1/SLOW tells the app, and the app times the frames in the movement's own
// time. Three seconds hold three whole circles, so the loop has no seam.
/**
 * The slowest runner this spec judges recognition on, in poses a second of the page: below it a
 * run fails here as a slow runner, not as a recognition failure. CI's runners have delivered 1.3
 * (run 48355312959), so the film is slowed for one pose a second.
 */
const MIN_POSE_RATE = 1;
/** How many times slowed the film plays: enough that the slowest runner judged still samples
 *  the movement at the rate circles are counted from. */
const SLOW = Math.ceil(COUNT_MIN_FPS.armCircles / MIN_POSE_RATE);
const SLOWED = `&speed=${1 / SLOW}`;

test.use(camera(video('desk-windmill-slowed', {
  motion: 'circlesSide', seconds: 3, zoom: 1.6, centre: { x: 0.5, y: 0.35 }, slow: SLOW,
})));

test.describe('a person at a desk, framed well, circling the arms', () => {
  test('a camera that goes away in automatic mode keeps what it counted, even if the first save fails', async ({
    page,
  }) => {
    test.setTimeout(240_000);
    await startCamera(page, SLOWED);
    const big = page.getByTestId('rep-count');
    // Two circles are 2 s of movement, 2 · SLOW s of the page.
    await expect.poll(async () => Number(await big.getAttribute('data-count')), {
      timeout: 120_000,
    }).toBeGreaterThanOrEqual(2);
    // The journal's storage is full, and the camera is unplugged.
    await page.evaluate((key) => {
      const { setItem } = Storage.prototype;
      Storage.prototype.setItem = function full(k: string, v: string) {
        if (k === key) {
          Storage.prototype.setItem = setItem;
          throw new Error('plno');
        }
        setItem.call(this, k, v);
      };
      const stream = document.querySelector('video')!.srcObject as MediaStream;
      stream.getTracks()[0].dispatchEvent(new Event('ended'));
    }, JOURNAL_KEY);
    await expect(page.getByTestId('camera-error')).toHaveAttribute('data-code', 'lost');
    await expect(page.getByTestId('camera-error')).toContainText('Kamera se odpojila');
    await expect(page.getByTestId('auto-saved-item')).toHaveCount(0);
    // What the camera saw last is not what it sees now.
    await expect(page.getByTestId('presence')).toBeHidden();
    await expect(page.getByTestId('detected-exercise')).toHaveText('Čekám na cvik');
    const refused = page.getByTestId('toast').filter({ hasText: 'Zápis do deníku se nepodařil' });
    await expect(refused).not.toContainText('plno');
    await refused.getByTestId('toast-action').click();
    await expect(refused).toHaveCount(0);
    const n = await big.getAttribute('data-count');
    await expect(page.getByTestId('auto-saved-item')).toHaveCount(1);
    await expect(page.getByTestId('auto-saved-item')).toContainText(new RegExp(`\\b${n}\\b`));
  });

  test('the camera sees the athlete, counts arm circles and says the framing is right', async ({
    page,
  }) => {
    test.setTimeout(300_000);
    await startCamera(page, `&record=1${SLOWED}`);
    // The living background leaves the device to the pose model: no canvas, no layer.
    await expect(page.locator('#ambient canvas')).toHaveCount(0);
    await expect(page.getByTestId('ambient')).toBeHidden();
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
      // The frames carry the movement's time: their rate is the runner's times SLOW.
      const rate = await poseRate(page);
      const runner = Math.round((rate / SLOW) * 10) / 10;
      test.info().annotations.push({ type: 'pose rate', description: `${rate} poses/s of `
        + `movement, ${runner} poses/s of the page` });
      // In the CI log, so every run says how fast its runner was.
      console.log(`framing: the runner delivered ${runner} poses/s, ${rate} of the movement`);
      expect(rate, `the runner delivered ${runner} poses/s, ${rate} of the movement < `
        + `${COUNT_MIN_FPS.armCircles}: too slow to count circles within their budget`)
        .toBeGreaterThanOrEqual(COUNT_MIN_FPS.armCircles);
      await expect(page.getByTestId('detected-exercise')).toHaveAttribute('data-exercise',
        'armCircles', { timeout: 90_000 });
      await expect.poll(async () => Number(await page.getByTestId('rep-count')
        .getAttribute('data-count')), { timeout: 90_000 }).toBeGreaterThanOrEqual(3);
      // ?record=1 keeps the landmarks the model returned (never a picture).
      const recorded = await page.evaluate(() =>
        (globalThis as unknown as { boxerFrames?: unknown[] }).boxerFrames?.length ?? 0);
      expect(recorded).toBeGreaterThan(10);
    } finally {
      // What the analysers were fed, kept as a replay trace in the evidence.
      const times = await keepTrace(page, test.info(), 'desk-windmill').catch(() => []);
      if (times.length > 1) {
        test.info().annotations.push({ type: 'poses', description: `${times.length} poses in `
          + `${Math.round(times.at(-1)!)} ms` });
      }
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
      await startCamera(page, `&overlay=0${SLOWED}`);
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
