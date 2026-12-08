import type { Locator, Page } from '@playwright/test';
import { expectUsable, onItsDevice } from './a11y';
import { expect, test } from './fixtures';

const APP = 'app/';

async function freeze(page: Page) {
  await page.clock.install({ time: new Date('2026-12-07T07:00:00') });
  await page.clock.pauseAt(new Date('2026-12-07T07:00:01'));
}

const refuseCamera = (page: Page) => page.addInitScript(() => {
  navigator.mediaDevices.getUserMedia = () =>
    Promise.reject(new DOMException('denied by test', 'NotAllowedError'));
});

// The real camera path: Chromium's fake device feeds getUserMedia, the MediaPipe pose model
// loads from this site and runs on every frame. The fake picture has nobody in it.
test('the camera starts, the model loads, nobody is in view, and it stops', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto(APP);
  await page.getByTestId('start-camera').click();
  await expect(page.getByTestId('model-status')).toHaveAttribute('data-state', 'loading');
  await expect(page.getByTestId('model-status')).toHaveAttribute('data-state', 'ready', {
    timeout: 60_000,
  });
  await expect(page.getByTestId('camera-error')).toHaveCount(0);
  // The pose kernel is the Rust build in WebAssembly, not its TypeScript fallback.
  await expect(page.getByTestId('model-status')).toHaveAttribute('data-kernel', 'wasm');
  await expect(page.getByTestId('video')).toBeVisible();
  await expect(page.getByTestId('presence')).toHaveAttribute('data-present', 'false');
  await expect(page.getByTestId('presence')).toHaveText('Nikdo v záběru');
  await expect(page.getByTestId('detected-exercise')).toHaveAttribute('data-exercise', '');
  await page.getByTestId('stop').click();
  await expect(page.getByTestId('model-status')).toBeHidden();
  await expect(page.getByTestId('stage-camera')).toBeVisible();
  const live = await page.getByTestId('video').evaluate((v: HTMLVideoElement) =>
    (v.srcObject as MediaStream | null)?.getTracks().some((t) => t.readyState === 'live'));
  expect(live ?? false).toBe(false);
});

test('a refused camera is explained in Czech and the demo takes over', async ({ page }) => {
  await refuseCamera(page);
  await page.goto(`${APP}#/trenink?mode=auto&src=camera&go=1`);
  const err = page.getByTestId('camera-error');
  await expect(err).toHaveAttribute('data-code', 'denied');
  await expect(err).toContainText('Kamera není povolená');
  await expect(page.getByTestId('model-status')).toHaveAttribute('data-state', 'error');
  await page.getByTestId('stage-demo').click();
  await expect(page.getByTestId('camera-error')).toHaveCount(0);
  await expect(page.getByTestId('presence')).toHaveAttribute('data-present', 'true');
});

test('a refused camera in a run offers the demo over the picture', async ({ page }) => {
  await refuseCamera(page);
  await page.goto(`${APP}#/trenink?mode=single&ex=pushups&src=camera`);
  await expect(page.getByTestId('camera-error')).toHaveAttribute('data-code', 'denied');
  await page.getByTestId('fallback-demo').click();
  await expect(page.getByTestId('camera-error')).toHaveCount(0);
  await expect(page.getByTestId('presence')).toHaveAttribute('data-present', 'true');
});

for (const [width, height] of [[360, 640], [375, 812], [412, 915]]) {
  test(`both start buttons need no scrolling at ${width}x${height}, also after a refused camera`,
    async ({ page, isMobile }) => {
      onItsDevice(isMobile, width);
      await page.setViewportSize({ width, height });
      await refuseCamera(page);
      await page.goto(`${APP}#/trenink`);
      /** Between the header and the bottom bar, on a page nobody scrolled. */
      const inReach = async (what: Locator) => {
        await expect(what).toBeVisible();
        const box = (await what.boundingBox())!;
        const top = (await page.getByRole('navigation', { name: 'Hlavní' }).boundingBox())!;
        const bar = (await page.getByRole('navigation', { name: 'Dolní navigace' })
          .boundingBox())!;
        expect(box.y).toBeGreaterThanOrEqual(top.y + top.height);
        expect(box.y + box.height).toBeLessThanOrEqual(bar.y);
        expect(await page.evaluate(() => window.scrollY)).toBe(0);
        return box.y;
      };
      const camera = page.getByTestId('stage-camera');
      const demo = page.getByTestId('stage-demo');
      const before = [await inReach(camera), await inReach(demo)];
      await expect(page.getByTestId('stage')).toHaveAttribute('data-idle', 'true');
      await camera.click();
      const error = page.getByTestId('camera-error');
      await expect(error).toHaveAttribute('data-code', 'denied');
      // The message says why under the buttons, which stay where the thumb left them.
      expect([await inReach(camera), await inReach(demo)]).toEqual(before);
      await inReach(error.getByText('Kamera není povolená'));
      await expectUsable(page);
      // Once something runs the picture comes first again.
      await demo.click();
      await expect(page.getByTestId('stage')).toHaveAttribute('data-idle', 'false');
      const picture = (await page.getByTestId('overlay').boundingBox())!;
      expect((await page.getByTestId('current-exercise').boundingBox())!.y)
        .toBeGreaterThan(picture.y + picture.height);
    });
}

test('a deep link without go waits for a tap', async ({ page }) => {
  await page.goto(`${APP}#/trenink?mode=auto&src=camera`);
  await expect(page.getByTestId('stage-camera')).toBeVisible();
  await expect(page.getByTestId('stage-demo')).toBeVisible();
  await expect(page.getByTestId('model-status')).toBeHidden();
  await page.getByTestId('stage-demo').click();
  await expect(page.getByTestId('model-status')).toHaveAttribute('data-state', 'ready');
});

test('the camera counts push-ups into the set and ends it at the target', async ({ page }) => {
  await freeze(page);
  await page.goto(`${APP}#/trenink?mode=single&ex=pushups&src=demo&demo=pushups`);
  await page.clock.runFor(5000 + 8000);
  const n = Number(await page.getByTestId('rep-count').getAttribute('data-count'));
  expect(n).toBeGreaterThanOrEqual(3);
  await page.clock.runFor(20000);
  // Twelve counted: the set closes by itself and the rest begins.
  await expect(page.getByTestId('stage')).toContainText('Pauza');
  await expect(page.getByTestId('next')).toContainText('Kliky: 8 kliků');
});

test('a sagging plank is diagnosed during the set, and a miscount can be taken back', async ({
  page,
}) => {
  await freeze(page);
  await page.goto(`${APP}#/trenink?mode=single&ex=pushups&src=demo&demo=faults`);
  await page.clock.runFor(5000 + 4500);
  await expect(page.getByTestId('form-alert').first()).toContainText('Propadlá záda');
  const reps = async () => Number(await page.getByTestId('rep-count').getAttribute('data-count'));
  await page.getByTestId('add-rep').click();
  const before = await reps();
  await page.getByTestId('remove-rep').click();
  expect(await reps()).toBe(before - 1);
});

test('arm circles the wrong way round are corrected', async ({ page }) => {
  await freeze(page);
  await page.goto(`${APP}#/trenink?mode=single&ex=armCircles&src=demo&demo=circles`);
  await page.clock.runFor(5000 + 90000 + 3000);
  await expect(page.getByTestId('current-exercise')).toHaveText('Točení rukama dozadu');
  await expect(page.getByTestId('form-alert')).toContainText('Teď dozadu');
  await page.getByTestId('end').click();
  await page.getByTestId('end').click();
  await expect(page.getByTestId('final-table')).toContainText('Dopředu');
});

test('the stage goes full screen and Escape brings it back', async ({ page }) => {
  await page.goto(`${APP}#/trenink?mode=auto`);
  await page.evaluate(() => {
    // Some browsers refuse full screen; the stage then fills the viewport by itself.
    Element.prototype.requestFullscreen = () => Promise.reject(new Error('refused'));
  });
  await page.getByTestId('fullscreen').click();
  await expect(page.getByTestId('stage')).toHaveClass(/stage-max/);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('stage')).not.toHaveClass(/stage-max/);
  await page.getByTestId('mute').click();
  await expect(page.getByTestId('mute')).toHaveAttribute('aria-pressed', 'true');
});
