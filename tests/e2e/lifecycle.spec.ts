import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

// The training view's lifecycle in a real Chromium: starting and stopping the camera at the
// wrong moment, the screen wake lock, a frame that fails, a draft left for hours, and what a
// reload or leaving the page does to a training. Each test names the review finding it holds.

const APP = 'app/';
const S = 1000;

const sessions = (page: Page) => page.evaluate(() =>
  (JSON.parse(localStorage.getItem('boxer.journal.v1') ?? '{}').sessions ?? []) as Array<{
    id: string; source: string; totals: Record<string, number | boolean>;
  }>);

async function freeze(page: Page) {
  await page.clock.install({ time: new Date('2026-12-07T07:00:00') });
  await page.clock.pauseAt(new Date('2026-12-07T07:00:01'));
}

/** Records every camera track the page opens, to count those still live. */
async function trackCameras(page: Page) {
  await page.addInitScript(() => {
    const tracks: MediaStreamTrack[] = [];
    const w = window as unknown as { liveTracks: () => number };
    w.liveTracks = () => tracks.filter((t) => t.readyState === 'live').length;
    const md = navigator.mediaDevices;
    const original = md.getUserMedia.bind(md);
    md.getUserMedia = async (c) => {
      const s = await original(c);
      tracks.push(...s.getTracks());
      return s;
    };
  });
}
const liveTracks = (page: Page) =>
  page.evaluate(() => (window as unknown as { liveTracks: () => number }).liveTracks());

// The camera tests load the real pose model, which takes long on a busy machine (and longer in
// the unminified coverage build), as in camera.spec.ts.
const CAMERA_TIMEOUT = 90_000;

test('a double tap on the camera leaves one camera running (review 2)', async ({ page }) => {
  test.setTimeout(CAMERA_TIMEOUT);
  await trackCameras(page);
  await page.goto(`${APP}#/trenink?mode=auto`);
  await page.getByTestId('stage-camera').evaluate((b: HTMLElement) => {
    b.click();
    b.click();
  });
  await expect(page.getByTestId('model-status')).toHaveAttribute('data-state', 'ready', {
    timeout: 60_000,
  });
  await expect.poll(() => liveTracks(page)).toBe(1);
  await expect(page.getByTestId('camera-error')).toHaveCount(0);
});

test('stopping while the model loads closes the camera it opened (review 1)', async ({
  page,
}) => {
  test.setTimeout(CAMERA_TIMEOUT);
  await trackCameras(page);
  let release!: () => void;
  const held = new Promise<void>((ok) => { release = ok; });
  await page.route('**/models/pose_landmarker_full.task', async (route) => {
    await held;
    await route.continue();
  });
  await page.goto(`${APP}#/trenink?mode=auto`);
  await page.getByTestId('stage-camera').click();
  await expect.poll(() => liveTracks(page)).toBe(1);
  await page.getByTestId('stop').click();
  release();
  await expect.poll(() => liveTracks(page), { timeout: 30_000 }).toBe(0);
  await expect(page.getByTestId('model-status')).not.toHaveAttribute('data-state', 'ready');
});

test('a frame that fails stops the camera and says so (review 4)', async ({ page }) => {
  test.setTimeout(CAMERA_TIMEOUT);
  await trackCameras(page);
  await page.goto(`${APP}#/trenink?mode=auto`);
  await page.getByTestId('stage-camera').click();
  await expect(page.getByTestId('model-status')).toHaveAttribute('data-state', 'ready', {
    timeout: 60_000,
  });
  await page.evaluate(() => {
    CanvasRenderingContext2D.prototype.clearRect = () => {
      throw new Error('broken canvas');
    };
  });
  await expect(page.getByTestId('camera-error')).toHaveAttribute('data-code', 'model-failed', {
    timeout: 20_000,
  });
  await expect.poll(() => liveTracks(page)).toBe(0);
});

test('the screen wake lock is taken once and again only on return (review 5)', async ({
  page,
}) => {
  await page.addInitScript(() => {
    let n = 0;
    (window as unknown as { locks: () => number }).locks = () => n;
    Object.defineProperty(navigator, 'wakeLock', {
      configurable: true,
      value: { request: async () => { n++; return { release: async () => {} }; } },
    });
  });
  const locks = () => page.evaluate(() => (window as unknown as { locks: () => number }).locks());
  await page.goto(`${APP}#/trenink?mode=single&ex=pushups&src=demo&demo=pushups`);
  await expect(page.getByTestId('model-status')).toHaveAttribute('data-state', 'ready');
  await expect.poll(locks).toBe(1);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect.poll(locks).toBe(2);
  // Leaving gives it back; a lock still being taken then is released when it arrives.
  await page.goto(`${APP}#/`);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  expect(await locks()).toBe(2);
});

test('a draft left for hours comes back paused, without phantom work (review 3)', async ({
  page,
}) => {
  await freeze(page);
  await page.goto(`${APP}#/trenink?mode=single&ex=shadowbox`);
  await page.clock.runFor(5 * S + 30 * S);
  await page.goto(`${APP}#/`);
  await page.clock.runFor(10 * 3600 * S);
  await page.goto(`${APP}#/historie`);
  await page.goto(`${APP}#/`);
  await expect(page.getByTestId('draft-card')).toContainText('pozastaveno');
  await page.getByTestId('resume').click();
  await expect(page.getByTestId('current-exercise')).toHaveText('Shadowboxing');
  await expect(page.getByTestId('resume-run')).toBeVisible();
  await page.getByTestId('end').click();
  await page.getByTestId('end').click();
  const work = Number(await page.getByTestId('total-work').getAttribute('data-ms'));
  expect(work).toBeGreaterThanOrEqual(29_000);
  expect(work).toBeLessThanOrEqual(30_000);
});

test('resuming a draft from another page continues it as what it was (review 10)', async ({
  page,
}) => {
  await freeze(page);
  await page.goto(`${APP}#/trenink?mode=routine`);
  await page.clock.runFor(10 * S);
  await page.goto(`${APP}#/trenink?mode=single&ex=pushups`);
  await expect(page.getByTestId('draft-choice')).toBeVisible();
  await page.getByTestId('draft-resume').click();
  await expect(page).toHaveURL(/mode=routine/);
  await expect(page.getByTestId('current-exercise')).toContainText('Točení rukama');
  await page.getByTestId('end').click();
  await page.getByTestId('end').click();
  await page.getByTestId('save').click();
  await expect(page.getByTestId('saved-ok')).toBeVisible();
  expect((await sessions(page)).map((s) => s.source)).toEqual(['routine']);
});

test('reloading the saved screen shows the record, not a new training (review 11)', async ({
  page,
}) => {
  await freeze(page);
  await page.goto(`${APP}#/trenink?mode=single&ex=shadowbox`);
  await page.clock.runFor(5 * S + 20 * S);
  await page.getByTestId('end').click();
  await page.getByTestId('end').click();
  await page.getByTestId('save').click();
  await expect(page.getByTestId('saved-ok')).toBeVisible();
  await expect(page).not.toHaveURL(/resume=1/);
  await page.reload();
  await expect(page.getByTestId('saved-ok')).toBeVisible();
  await expect(page.getByTestId('open-entry')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('boxer.draft.v1'))).toBeNull();
  expect(await sessions(page)).toHaveLength(1);
});

test('leaving automatic mode mid-set saves the set (review 12)', async ({ page }) => {
  await freeze(page);
  await page.goto(`${APP}#/trenink?mode=auto&src=demo&demo=pushups`);
  await page.clock.runFor(9 * S);
  await expect.poll(async () =>
    Number(await page.getByTestId('rep-count').getAttribute('data-count'))).toBeGreaterThan(0);
  await page.goto(`${APP}#/historie`);
  await expect.poll(async () => (await sessions(page)).length).toBe(1);
});

test('a reload in automatic mode saves the set in progress', async ({ page }) => {
  await freeze(page);
  await page.goto(`${APP}#/trenink?mode=auto&src=demo&demo=pushups`);
  await page.clock.runFor(9 * S);
  const big = page.getByTestId('rep-count');
  await expect.poll(async () => Number(await big.getAttribute('data-count'))).toBeGreaterThan(0);
  const n = Number(await big.getAttribute('data-count'));
  await page.reload();
  await expect.poll(async () => (await sessions(page)).map((s) => s.totals.reps)).toEqual([n]);
});

test('sessions the journal refuses share one toast, and one tap saves them all', async ({
  page,
}) => {
  await freeze(page);
  await page.goto(`${APP}#/trenink?mode=auto&demo=pushups`);
  // The storage stays full until the test frees it.
  await page.evaluate(() => {
    const { setItem } = Storage.prototype;
    const w = window as unknown as { free: () => void };
    w.free = () => { Storage.prototype.setItem = setItem; };
    Storage.prototype.setItem = function full(k: string, v: string) {
      if (k === 'boxer.journal.v1') throw new Error('full');
      setItem.call(this, k, v);
    };
  });
  const toasts = page.getByTestId('toast').filter({ hasText: 'Zápis do deníku se nepodařil' });
  for (let i = 0; i < 2; i++) {
    await page.getByTestId('stage-demo').click();
    await page.clock.runFor(9 * S);
    await page.getByTestId('stop').click();
    await expect(toasts).toHaveCount(1);
  }
  await expect(toasts).toContainText(/Kliky.*Kliky/);
  // Still full: the offer stays.
  await toasts.getByTestId('toast-action').click();
  await expect(toasts).toHaveCount(1);
  expect(await sessions(page)).toHaveLength(0);
  await page.evaluate(() => (window as unknown as { free: () => void }).free());
  await toasts.getByTestId('toast-action').click();
  await expect(toasts).toHaveCount(0);
  expect(await sessions(page)).toHaveLength(2);
});

test('a malformed day in the address shows the history, not a blank page (review 13a)', async ({
  page,
}) => {
  await page.goto(`${APP}#/historie?day=2026-13-99`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Historie');
  await expect(page.getByTestId('chart-calendar')).toBeVisible();
});
