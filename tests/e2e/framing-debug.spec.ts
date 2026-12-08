import { expect, test } from './fixtures';
import { camera, startCamera, video } from './synthetic-video';

test.use(camera(video('clipped-windmill', {
  motion: 'circlesSide', seconds: 6, zoom: 3.2, centre: { x: 0.5, y: 0.35 },
})));

test('explains missing hand landmarks and exposes raw confidence and detector performance', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await startCamera(page, '&debug=1');
  await expect(page.getByTestId('presence')).toHaveAttribute('data-present', 'true', {
    timeout: 30_000,
  });
  const readiness = page.getByTestId('framing-hand-readiness');
  await expect(readiness).toHaveAttribute('data-ready', 'false', { timeout: 20_000 });
  await expect(readiness).toContainText('údery ani kruhy nezapočítají');

  const canvas = page.getByTestId('overlay');
  await expect(canvas).toHaveAttribute('data-layers', /raw-confidence/);
  await expect(canvas).toHaveAttribute('data-input-fps', /\d+/);
  await expect(canvas).toHaveAttribute('data-detect-ms', /\d/);
  await expect(canvas).toHaveAttribute('data-delegate', /GPU|CPU/);
  await expect(page.getByTestId('framing-joints').locator('[data-joint="wrists"]'))
    .toHaveAttribute('data-confidence', /\d\.\d+/);

  const toggle = page.getByTestId('raw-pose-toggle');
  await expect(toggle).toBeChecked();
  await toggle.uncheck();
  await expect(canvas).not.toHaveAttribute('data-layers', /raw-confidence/);
  expect(page.url()).not.toContain('debug=1');
});
