import { writeFileSync } from 'node:fs';
import { outsideRepository } from '../local-only';
import { expect, test } from './fixtures';

/**
 * Opt-in, local only: a real person filmed by a real camera, fed to Chromium's fake camera.
 *
 *   BOXER_REAL_VIDEO=/abs/path/outside/the/repo.y4m npx playwright test real-camera \
 *     --project=desktop
 *
 * The recording shows a face, so it never enters the repository: the test refuses a file inside
 * it, and refuses to write there. BOXER_REAL_LANDMARKS=<path> keeps the landmarks the model saw.
 * BOXER_REAL_EXPECT=armCircles asserts the exercise the recording must be recognised as.
 */
const file = process.env.BOXER_REAL_VIDEO;

test.skip(!file, 'BOXER_REAL_VIDEO is not set: the real-camera check runs only on request');
test.use({
  launchOptions: {
    args: [
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      `--use-file-for-fake-video-capture=${file ?? ''}`,
      // The pose model on the GPU, as on the person's machine; headless otherwise runs it on
      // the CPU at a fraction of the camera's frame rate.
      ...(process.env.BOXER_REAL_GPU === '1'
        ? ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] : []),
    ],
  },
});

test('a real recording through the camera path is recognised', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'one real-camera run is enough');
  // Both the recording and what is read from it stay outside the repository.
  outsideRepository(file!);
  const out = process.env.BOXER_REAL_LANDMARKS && outsideRepository(
    process.env.BOXER_REAL_LANDMARKS);
  const seconds = Number(process.env.BOXER_REAL_SECONDS ?? 30);
  test.setTimeout((seconds + 90) * 1000);
  await page.goto('app/#/trenink?mode=auto&src=camera&go=1&record=1');
  await expect(page.getByTestId('model-status')).toHaveAttribute('data-state', 'ready', {
    timeout: 60_000,
  });
  const seen = { present: 0, samples: 0, detected: new Set<string>(), maxCount: 0 };
  const until = Date.now() + seconds * 1000;
  while (Date.now() < until) {
    const s = await page.evaluate(() => ({
      present: document.querySelector('[data-testid="presence"]')?.getAttribute('data-present'),
      ex: document.querySelector('[data-testid="detected-exercise"]')
        ?.getAttribute('data-exercise'),
      count: Number(document.querySelector('[data-testid="rep-count"]')
        ?.getAttribute('data-count') || 0),
    }));
    seen.samples++;
    if (s.present === 'true') seen.present++;
    if (s.ex) seen.detected.add(s.ex);
    seen.maxCount = Math.max(seen.maxCount, s.count);
    await page.waitForTimeout(250);
  }
  const frames = await page.evaluate(() =>
    (globalThis as unknown as { boxerFrames?: unknown[] }).boxerFrames ?? []);
  const model = await page.getByTestId('model-status').textContent();
  await page.getByTestId('stop').click();
  const sessions = await page.evaluate(() =>
    (JSON.parse(localStorage.getItem('boxer.journal.v1') ?? '{}').sessions ?? []) as Array<{
      blocks: Array<{ exercise: string; reps: number | null; detail?: Record<string, number> }>;
    }>);
  const span = frames.length > 1
    ? ((frames.at(-1) as { t: number }).t - (frames[0] as { t: number }).t) / 1000 : 0;
  const report = {
    model,
    frames: frames.length,
    fps: span ? +(frames.length / span).toFixed(1) : 0,
    presentShare: +(seen.present / Math.max(1, seen.samples)).toFixed(2),
    detected: [...seen.detected],
    maxLiveCount: seen.maxCount,
    saved: sessions.flatMap((s) => s.blocks.map((b) => ({
      exercise: b.exercise, reps: b.reps, detail: b.detail,
    }))),
  };
  console.log(`real-camera: ${JSON.stringify(report)}`);
  if (out) writeFileSync(out, JSON.stringify(frames));
  expect(frames.length).toBeGreaterThan(0);
  expect(report.presentShare).toBeGreaterThan(0.5);
  const want = process.env.BOXER_REAL_EXPECT;
  if (want) expect(report.detected).toContain(want);
});
