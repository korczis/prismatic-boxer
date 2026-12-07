import type { PoseFrame } from '../../src/vision/types';
import { expect, test } from './fixtures';
import { camera, startCamera, video } from './synthetic-video';

// The overlay on the real camera path: a 16:9 fake camera plays the synthetic athlete, the real
// pose model finds the body, the Rust kernel filters it and the HUD draws on the cropped picture.
test.use(camera(video('biomech-wide', {
  motion: 'circlesSide', seconds: 6, width: 1280, height: 720, zoom: 1.6,
  centre: { x: 0.5, y: 0.35 },
})));

test('the HUD lies on the body the camera shows, crop included', async ({ page }) => {
  test.setTimeout(120_000);
  await startCamera(page, '&record=1&overlay=0&panel=metrics');
  await expect(page.getByTestId('presence')).toHaveAttribute('data-present', 'true', {
    timeout: 60_000,
  });
  const canvas = page.getByTestId('overlay');
  await expect(canvas).toHaveAttribute('data-layers', /skeleton .*panel/);
  await expect(page.locator('[data-m="detectMs"]')).toHaveText(/[1-9][\d.]* ms$/);
  // Where object-fit: cover puts each shoulder, from the video's own size, is a drawn joint.
  const joints = () => canvas.evaluate((c: HTMLCanvasElement) => {
    const v = document.querySelector('video')!;
    const f = (globalThis as unknown as { boxerFrames: PoseFrame[] }).boxerFrames.at(-1)!;
    const scale = Math.max(c.width / v.videoWidth, c.height / v.videoHeight);
    return [11, 12].map((i) => {
      const x = c.width / 2 + (0.5 - f.image[i].x) * v.videoWidth * scale;
      const y = c.height / 2 + (f.image[i].y - 0.5) * v.videoHeight * scale;
      const p = c.getContext('2d')!.getImageData(Math.round(x), Math.round(y), 1, 1).data;
      return Math.min(p[0], p[1], p[2]);
    });
  });
  await expect.poll(async () => Math.min(...await joints()), { timeout: 20_000 })
    .toBeGreaterThan(200);
  const ratio = await page.getByTestId('video').evaluate((v: HTMLVideoElement) =>
    v.videoWidth / v.videoHeight);
  expect(ratio).toBeCloseTo(16 / 9, 1);
});
