import { expect, test } from './fixtures';
import { camera, video } from './synthetic-video';

// The AR pads on the real camera path: a 4:3 fake camera plays the synthetic athlete standing
// still in guard, the real pose model finds the body, the guard starts the drill, a pad goes up.
// Nobody punches here: a CI runner returns a pose every 370 to 600 ms, too few to see one.
test.use(camera(video('ar-guard', {
  motion: 'shadowbox', seconds: 2, pace: 0, zoom: 1.6, centre: { x: 0.5, y: 0.35 },
})));

test('a guard held in front of the camera starts the drill and a pad goes up', async ({
  page,
}, info) => {
  test.setTimeout(150_000);
  await page.goto('app/#/ar?src=camera&go=1&rounds=20');
  await expect(page.getByTestId('ar-model')).toHaveAttribute('data-state', 'ready', {
    timeout: 60_000,
  });
  // What the page waited for, kept as evidence.
  const seen: string[] = [];
  await expect.poll(async () => {
    const now = await page.getByTestId('ar-status').textContent();
    if (now !== seen.at(-1)) seen.push(now ?? '');
    return Number(await page.getByTestId('ar-score').getAttribute('data-live'));
  }, { timeout: 60_000 }).toBeGreaterThan(0).finally(async () => {
    await info.attach('status', { body: seen.join('\n'), contentType: 'text/plain' });
    await info.attach('stage', { body: await page.getByTestId('ar-stage').screenshot(),
      contentType: 'image/png' });
  });
  await expect(page.getByTestId('ar-framing')).toBeHidden();
  // The picture keeps the camera's own shape, so no pad is cropped away.
  const shape = await page.getByTestId('ar-video').evaluate((v: HTMLVideoElement) =>
    v.videoWidth / v.videoHeight);
  const ratio = await page.getByTestId('ar-picture').evaluate((el) =>
    parseFloat(getComputedStyle(el).aspectRatio));
  expect(ratio).toBeCloseTo(shape, 2);
});
