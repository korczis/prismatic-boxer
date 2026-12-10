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
  await expect(canvas).toHaveAttribute('data-detect-p95', /\d+\.\d/);
  await expect(canvas).toHaveAttribute('data-delegate', /GPU|CPU/);
  await expect(canvas).toHaveAttribute('data-video-size', /\d+x\d+/);
  await expect(canvas).toHaveAttribute('data-capture-fps', /\d+/);
  await expect(canvas).toHaveAttribute('data-world-gate-source', /raw|filtered|unknown/);
  const leftGate = await canvas.getAttribute('data-world-left-gate');
  const rightGate = await canvas.getAttribute('data-world-right-gate');
  expect([null, 'true', 'false']).toContain(leftGate);
  expect([null, 'true', 'false']).toContain(rightGate);
  const wrists = page.getByTestId('framing-joints').locator('[data-joint="wrists"]');
  await expect(wrists).toHaveAttribute('data-seen', /[0-2]/);
  // The fixture can show no wrist landmarks at all. In that case the truthful
  // diagnostic is “bez dat”, not a fabricated numeric confidence.
  await expect(wrists).toHaveAttribute('title', /^Jistota modelu: (bez dat|\d+ %)$/);

  const toggle = page.getByTestId('raw-pose-toggle');
  await expect(toggle).toBeChecked();
  // The switch's input is sr-only: click its label, as a person does (biomech.spec.ts), or
  // Playwright finds the hidden input outside the viewport (run 48370757847).
  await page.locator('label:has([data-testid="raw-pose-toggle"])').click();
  await expect(toggle).not.toBeChecked();
  await expect(canvas).not.toHaveAttribute('data-layers', /raw-confidence/);
  expect(page.url()).not.toContain('debug=1');
});
