import { appHref } from '../../src/landing/render';
import { expect, test } from './fixtures';
import { camera, video } from './synthetic-video';

/**
 * Plan issue I014: "the framing check runs on the visitor's camera", start to end on a fake
 * device. Chromium's fake camera plays the synthetic athlete framed well at a desk (the same
 * video tests/e2e/framing.spec.ts films); the landing's call to action opens the app's camera
 * with the framing overlay, the real MediaPipe model finds the body and the check says the
 * picture is right. The file name puts it in the `pose` project (playwright.config.ts).
 */
test.use(camera(video('desk-windmill', {
  motion: 'circlesSide', seconds: 6, zoom: 1.6, centre: { x: 0.5, y: 0.35 },
})));

test('the landing\'s framing check runs on the visitor\'s camera', async ({
  page, flushCoverage,
}) => {
  test.setTimeout(120_000);
  await page.goto('./');
  const cta = page.getByTestId('landing-framing-check');
  await expect(cta).toHaveAttribute('href', appHref('/', 'framing'));
  await flushCoverage();
  await cta.click();
  // The app takes go=1 out of the address once the camera starts.
  await expect(page).toHaveURL(/app\/#\/trenink\?mode=auto&src=camera/);
  await expect(page.getByTestId('model-status')).toHaveAttribute('data-state', 'ready', {
    timeout: 60_000,
  });
  await expect(page.getByTestId('presence')).toHaveAttribute('data-present', 'true', {
    timeout: 30_000,
  });
  const advice = page.getByTestId('framing-advice');
  await expect(advice).toHaveAttribute('data-advice', 'ok', { timeout: 30_000 });
  await expect(page.getByTestId('framing-joints').locator('[data-joint="shoulders"]'))
    .toHaveAttribute('data-seen', '2');
  await expect(page.getByTestId('framing-toggle')).toHaveAttribute('aria-pressed', 'true');
});
