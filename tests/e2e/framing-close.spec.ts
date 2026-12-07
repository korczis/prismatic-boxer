import { expect, test } from './fixtures';
import { camera, startCamera, video } from './synthetic-video';

// The synthetic athlete three times closer than the demo frames it: the arms leave the picture.
test.use(camera(video('too-close', {
  motion: 'circlesSide', seconds: 4, zoom: 3.2, centre: { x: 0.5, y: 0.3 },
})));

test.describe('a person too close to the camera', () => {
  test('is told to step back, and the arm reach shows where the picture ends', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await startCamera(page);
    await expect(page.getByTestId('framing-advice')).toHaveAttribute('data-advice', 'back', {
      timeout: 30_000,
    });
    await expect(page.getByTestId('framing-reach').and(page.locator('[data-fits="false"]'))
      .first()).toBeAttached();
  });
});
