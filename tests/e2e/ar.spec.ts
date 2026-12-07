import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';

const APP = 'app/';
/** Four combinations of two pads: eight pads, the seventh too slow for the partner. */
const DRILL = `${APP}#/ar?src=demo&rounds=4`;

// AR pads on the demo athlete, on a fake clock: the sparring partner throws the punch each pad
// asks for, the judge counts it, the drill lands in the journal.

const score = (page: Page, k: string) => page.getByTestId('ar-score').getAttribute(`data-${k}`);

/** Clicks the i-th of n bars of an ECharts bar chart, just above its axis. */
async function clickBar(chart: Locator, i: number, n: number) {
  const box = (await chart.boundingBox())!;
  const left = 48;
  const right = 12;
  const w = (box.width - left - right) / n;
  await chart.click({ position: { x: left + w * (i + 0.5), y: box.height - 34 } });
}

test('pads appear at the athlete, hits are counted live and the drill is saved', async ({
  page,
}) => {
  await page.clock.install();
  await page.goto(DRILL);
  await expect(page.getByTestId('ar-stage')).toHaveAttribute('data-state', 'running');
  await expect(page.getByTestId('ar-model')).toHaveAttribute('data-state', 'ready');
  // The athlete gets two seconds in guard; then the first pad goes up.
  await page.clock.runFor(2300);
  expect(Number(await score(page, 'live'))).toBe(1);
  await expect(page.getByTestId('ar-presence')).toHaveAttribute('data-present', 'true');
  await expect(page.getByTestId('ar-results')).toBeVisible();
  await page.clock.runFor(1500);
  expect(Number(await score(page, 'hits'))).toBeGreaterThanOrEqual(1);
  await expect(page.getByTestId('ar-round')).toHaveCount(4);
  await page.clock.runFor(10_000);
  await expect(page.getByTestId('ar-stage')).toHaveAttribute('data-state', 'done');
  expect(await score(page, 'targets')).toBe('8');
  const hits = Number(await score(page, 'hits'));
  expect(hits).toBeGreaterThanOrEqual(6);
  expect(Number(await score(page, 'misses'))).toBe(8 - hits);
  await expect(page.getByTestId('ar-saved')).toContainText(`${hits} z 8 lap trefeno`);
  await expect(page.getByTestId('toast')).toContainText('Uloženo do deníku: AR lapy');
  const saved = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('boxer.journal.v1') ?? '{}').sessions);
  expect(saved).toHaveLength(1);
  expect(saved[0].blocks[0].detail).toMatchObject({ padTargets: 8, padHits: hits });
  // The 3D replay hook holds every pad's outcome as plain data.
  const events = JSON.parse((await page.getByTestId('ar-replay-3d')
    .getAttribute('data-events'))!);
  expect(events).toHaveLength(8);
  expect(events[0]).toMatchObject({ result: 'hit', target: 'jab', joint: 15 });

  // A combination opens its pads; a pad opens its detail.
  await page.getByTestId('ar-round').first().click();
  await expect(page.getByTestId('ar-detail')).toHaveAttribute('data-round', '0');
  await expect(page).toHaveURL(/round=0/);
  await page.getByTestId('ar-detail').getByTestId('ar-pad').nth(1).click();
  await expect(page.getByTestId('ar-detail')).toHaveAttribute('data-pad', '1');
  await expect(page.getByTestId('ar-detail')).toContainText('odhad síly');
  // A bar of the live reaction chart opens its pad.
  await clickBar(page.getByTestId('ar-chart-reaction'), 6, 8);
  await expect(page.getByTestId('ar-detail')).toHaveAttribute('data-pad', '6');
  await expect(page.getByTestId('ar-detail')).toContainText('minuto');
  // The tiles explain what they count.
  await page.getByTestId('ar-tile-hits').click();
  await expect(page.getByTestId('ar-guide-legend')).toHaveAttribute('open', '');

  // The same drill again, ended early: what was shown is saved as a second record.
  await page.getByTestId('ar-again').click();
  await expect(page.getByTestId('ar-stage')).toHaveAttribute('data-state', 'running');
  await page.clock.runFor(3000);
  await page.getByTestId('ar-stop').click();
  await expect(page.getByTestId('ar-stage')).toHaveAttribute('data-state', 'done');
  await expect(page.getByTestId('ar-saved')).toBeVisible();
  const n = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('boxer.journal.v1') ?? '{}').sessions.length);
  expect(n).toBe(2);
  await page.getByTestId('ar-open-entry').click();
  await expect(page).toHaveURL(/#\/historie\?day=/);
  await expect(page.getByTestId('detail-chip').filter({ hasText: 'Zásahy lap' }).first())
    .toBeVisible();
});

test('a pad type leads to its punch in the glossary', async ({ page }) => {
  await page.clock.install();
  await page.goto(`${APP}#/ar?src=demo&rounds=2`);
  await page.clock.runFor(4000);
  await expect(page.getByTestId('ar-kind')).toHaveCount(2);
  await expect(page.getByTestId('ar-kind').first()).toHaveAttribute('href', /term=jab/);
  // A bar of the hit-rate chart opens the same explanation.
  await clickBar(page.getByTestId('ar-chart-accuracy'), 0, 2);
  await expect(page).toHaveURL(/#\/slovnik\?term=jab/);
});

test('the drill is set in the address and restarts with new settings', async ({ page }) => {
  await page.clock.install();
  await page.goto(`${APP}#/ar?src=demo&rounds=2`);
  await page.clock.runFor(500);
  await page.getByTestId('ar-level').selectOption('hard');
  await expect(page).toHaveURL(/level=hard/);
  await expect(page.locator('[data-bind="rules"]')).toContainText('Těžká obtížnost');
  await page.getByTestId('ar-combo').selectOption('3');
  for (const [id, v] of [['ar-tempo', '120'], ['ar-rounds', '3']]) {
    await page.getByTestId(id).evaluate((el: HTMLInputElement, value) => {
      el.value = value;
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }, v);
  }
  await expect(page).toHaveURL(/tempo=120/);
  await expect(page).toHaveURL(/combo=3/);
  await expect(page).toHaveURL(/rounds=3/);
  await expect(page.locator('[data-bind="tempo-out"]')).toHaveText('120 / min');
  await expect(page.getByTestId('ar-stage')).toHaveAttribute('data-state', 'running');
  await page.clock.runFor(2500);
  await expect(page.getByTestId('ar-progress')).toContainText('z 9');
  // Idle settings change nothing but the address.
  await page.getByTestId('ar-stop').click();
  await page.getByTestId('ar-level').selectOption('easy');
  await expect(page.getByTestId('ar-stage')).toHaveAttribute('data-state', 'done');
});

test('the picture maximises in the page and Escape brings it back', async ({ page }) => {
  // No element full screen (Safari on iPhone): the page's own maximised layout takes over.
  await page.addInitScript(() => {
    for (const name of ['requestFullscreen', 'webkitRequestFullscreen']) {
      Object.defineProperty(Element.prototype, name, { value: undefined });
    }
  });
  await page.goto(`${APP}#/ar`);
  await expect(page.getByTestId('ar-xr')).toBeHidden();
  await page.getByTestId('ar-fullscreen').click();
  await expect(page.getByTestId('ar-stage')).toHaveClass(/stage-max/);
  await expect(page).toHaveURL(/max=1/);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('ar-stage')).not.toHaveClass(/stage-max/);
  await expect(page).not.toHaveURL(/max=1/);
  await page.goto(`${APP}#/ar?max=1`);
  await expect(page.getByTestId('ar-stage')).toHaveClass(/stage-max/);
  await page.getByTestId('ar-fullscreen').click();
  await expect(page.getByTestId('ar-stage')).not.toHaveClass(/stage-max/);
});

test('a refused camera is explained and the demo takes over', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () =>
      Promise.reject(new DOMException('denied by test', 'NotAllowedError'));
  });
  await page.goto(`${APP}#/ar?src=camera&go=1`);
  await expect(page.getByTestId('ar-error')).toHaveAttribute('data-code', 'denied');
  await expect(page.getByTestId('ar-model')).toHaveAttribute('data-state', 'error');
  await expect(page.getByTestId('ar-stage')).toHaveAttribute('data-state', 'idle');
  await page.getByTestId('ar-fallback-demo').click();
  await expect(page.getByTestId('ar-error')).toHaveCount(0);
  await expect(page.getByTestId('ar-presence')).toHaveAttribute('data-present', 'true');
});

test('the camera runs the pose model, and a failing frame stops it', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto(`${APP}#/ar`);
  await page.getByTestId('ar-camera').click();
  await expect(page.getByTestId('ar-model')).toHaveAttribute('data-state', 'ready', {
    timeout: 60_000,
  });
  await expect(page.getByTestId('ar-video')).toBeVisible();
  await expect(page.getByTestId('ar-presence')).toHaveAttribute('data-present', /true|false/);
  await page.evaluate(() => {
    CanvasRenderingContext2D.prototype.clearRect = () => {
      throw new Error('broken canvas');
    };
  });
  await expect(page.getByTestId('ar-error')).toHaveAttribute('data-code', 'model-failed', {
    timeout: 20_000,
  });
});

/** A browser with WebXR: a stub session that draws into a real WebGL canvas. */
async function stubXr(page: Page, opts: { fail?: boolean } = {}) {
  await page.addInitScript(({ fail }) => {
    const eye = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    const view = { projectionMatrix: eye, transform: { inverse: { matrix: eye } } };
    let asked = 0;
    // The first frame has no pose yet, as a real session's often does.
    const frame = { getViewerPose: () => (asked++ ? { views: [view, view] } : null) };
    class Session extends EventTarget {
      renderState: Record<string, unknown> = {};
      updateRenderState(s: Record<string, unknown>) {
        this.renderState = s;
      }
      async requestReferenceSpace() {
        return {};
      }
      requestAnimationFrame(cb: (t: number, f: unknown) => void) {
        return setTimeout(() => cb(performance.now(), frame), 16);
      }
      async end() {
        this.dispatchEvent(new Event('end'));
      }
    }
    Object.defineProperty(navigator, 'xr', { configurable: true, value: {
      isSessionSupported: async (m: string) => m === 'immersive-vr',
      requestSession: async () => {
        if (fail) throw new DOMException('no device', 'NotSupportedError');
        return new Session();
      },
    } });
    (window as unknown as Record<string, unknown>).XRWebGLLayer = class {
      framebuffer = null;
      getViewport() {
        return { x: 0, y: 0, width: 64, height: 64 };
      }
    };
  }, { fail: opts.fail ?? false });
}

test('where WebXR offers a session, the pads are drawn in it', async ({ page }) => {
  await stubXr(page);
  await page.goto(`${APP}#/ar?src=demo&rounds=2`);
  const xr = page.getByTestId('ar-xr');
  await expect(xr).toBeVisible();
  await expect(xr).toHaveAttribute('data-mode', 'immersive-vr');
  await expect(page.getByTestId('ar-score')).toHaveAttribute('data-live', '1', {
    timeout: 10_000 });
  await xr.click();
  await expect(xr).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => Number(await xr.getAttribute('data-frames')), {
    timeout: 10_000 }).toBeGreaterThan(3);
  await xr.click();
  await expect(xr).toHaveAttribute('aria-pressed', 'false');
  // Leaving the page with the session open ends it.
  await xr.click();
  await expect(xr).toHaveAttribute('aria-pressed', 'true');
  await page.goto(`${APP}#/`);
  await expect(page.getByTestId('ar-stage')).toHaveCount(0);
});

test('a WebXR session that cannot open says so', async ({ page }) => {
  await stubXr(page, { fail: true });
  await page.goto(`${APP}#/ar`);
  await page.getByTestId('ar-xr').click();
  await expect(page.getByTestId('toast')).toContainText('Režim XR se nepodařilo spustit');
  await expect(page.getByTestId('ar-xr')).toHaveAttribute('aria-pressed', 'false');
});

test('the guide explains the page and runs the demo', async ({ page }) => {
  await page.goto(`${APP}#/ar`);
  await expect(page.getByTestId('side-ar')).toHaveAttribute('aria-current', 'page');
  await expect(page.getByTestId('ar-guide-steps')).toHaveAttribute('open', '');
  await page.getByTestId('ar-guide-method').locator('summary').click();
  await expect(page.getByTestId('ar-levels')).toBeVisible();
  await expect(page.getByTestId('ar-progress')).toContainText('Dril ještě neběží');
  await page.getByTestId('ar-guide-demo').click();
  await expect(page.getByTestId('ar-stage')).toHaveAttribute('data-state', 'running');
});
