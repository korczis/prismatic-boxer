import { CAMERA_FILES } from '../../src/pwa/precache';
import { LOCAL_FLAG } from '../../src/pwa/register';
import { expect, test } from './fixtures';

// Plan issue I014: "With the network cut, the installed app still serves a training session."
// The rest of the suite blocks service workers (playwright.config.ts); this spec is the app as
// an installed visitor has it: the worker registered, the build precached, then no network.
test.use({ serviceWorkers: 'allow' });

test('with the network cut, the installed app still serves a training session', async ({
  page, context,
}) => {
  test.setTimeout(240_000);
  await context.addInitScript((k) => localStorage.setItem(k, 'on'), LOCAL_FLAG);
  await page.goto('app/');
  // Stored: the worker is active (install precached the build) and controls the page.
  const scope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope);
  expect(scope).toBe(await page.evaluate(() => new URL('../', location.href).href));
  await expect(page.locator('html')).toHaveAttribute('data-sw', scope);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  // A first install is no update to offer.
  await expect(page.getByTestId('toast')).toHaveCount(0);
  const stored = () => page.evaluate(async (base) => {
    const name = (await caches.keys()).find((k) => k.startsWith('boxer-'))!;
    const reqs = await (await caches.open(name)).keys();
    return { name, paths: reqs.map((r) => r.url.slice(base.length)) };
  }, scope);
  const cached = await stored();
  expect(cached.name).toMatch(/^boxer-[0-9a-z]+-[0-9a-f]{8}$/);
  for (const p of ['app/', 'site.webmanifest', 'wasm/boxer_kernel.wasm']) {
    expect(cached.paths).toContain(p);
  }
  // A visitor who only looks around does not download the pose model and its runtime.
  expect(cached.paths.filter((p) => /^(?:models|mediapipe)\//.test(p))).toEqual([]);
  // Nor three.js: the gallery itself is stored, the renderer of its skeletons is not.
  const renderer = /^assets\/view-[^/]+\.js$/;
  expect(cached.paths.filter((p) => renderer.test(p))).toEqual([]);
  expect(cached.paths.some((p) => /^assets\/gallery-/.test(p))).toBe(true);

  // The app's own address without its slash, with the network cut: the app, at its address.
  await context.setOffline(true);
  await page.goto(`${scope}app?x=1#/plany`);
  await expect(page).toHaveURL(`${scope}app/?x=1#/plany`);
  // The notice tells the truth about the camera before the model is stored.
  await page.getByTestId('offline').locator('summary').click();
  await expect(page.locator('[data-offline-camera="missing"]')).toBeVisible();
  await expect(page.locator('[data-offline-camera="stored"]')).toBeHidden();
  // The 3D gallery opens and says why its skeletons are missing.
  await page.goto(`${scope}app/?x=2#/galerie?group=stance`);
  await expect(page.getByTestId('gallery-card').first()).toBeVisible();
  await expect(page.getByTestId('skeleton-failed').first()).toContainText('Jsi bez připojení');
  await context.setOffline(false);
  await page.goto('app/');

  // Installing the app stores both (the browser's offer, stood in for by its event).
  await page.evaluate(() => window.dispatchEvent(Object.assign(new Event('beforeinstallprompt'),
    { prompt: async () => undefined })));
  await page.locator('[data-install]').first().evaluate((b) => (b as HTMLElement).click());
  await expect.poll(async () => (await stored()).paths, { timeout: 60_000 })
    .toEqual(expect.arrayContaining([...CAMERA_FILES, 'mediapipe/wasm/vision_wasm_internal.js']));

  expect((await stored()).paths.some((p) => renderer.test(p))).toBe(true);

  // Online, the worker passes what it has not cached through untouched: a missing page gets
  // the server's own answer (404 on Pages; vite preview answers its fallback), never the shell.
  const direct = await page.request.get(`${scope}no-such-page/`);
  const viaWorker = await page.goto('no-such-page/');
  expect(viaWorker?.status()).toBe(direct.status());
  expect(await viaWorker?.text()).toBe(await direct.text());
  await page.goto('app/');

  await context.setOffline(true);
  await expect(page.getByTestId('offline')).toBeVisible();
  // A new document, not a hash change: the page itself comes from the worker.
  const res = await page.goto('app/?offline=1#/trenink?mode=auto&src=demo&demo=pushups&speed=3');
  expect(res?.fromServiceWorker()).toBe(true);
  await page.getByTestId('offline').locator('summary').click();
  await expect(page.locator('[data-offline-camera="stored"]')).toBeVisible();
  await expect(page.locator('[data-offline-camera="missing"]')).toBeHidden();
  await expect(page.getByTestId('presence')).toHaveAttribute('data-present', 'true', {
    timeout: 20_000,
  });
  // Push-ups: their script runs in the kernel, stored with the first install (ADR 0012).
  await expect(page.getByTestId('detected-exercise')).toHaveAttribute('data-exercise', 'pushups', {
    timeout: 45_000,
  });
  const count = page.getByTestId('rep-count');
  await expect.poll(async () => Number(await count.getAttribute('data-count')), {
    timeout: 45_000,
  }).toBeGreaterThan(0);
  // The camera too: its model and runtime start from the cache.
  await page.goto('app/?offline=2#/trenink?mode=auto&src=camera&go=1');
  await expect(page.getByTestId('model-status')).toHaveAttribute('data-state', 'ready', {
    timeout: 60_000,
  });
  // The 3D skeletons too.
  await page.goto('app/?offline=3#/galerie?group=stance');
  await expect(page.getByTestId('skeleton').first()).toHaveAttribute('data-state', 'playing', {
    timeout: 20_000,
  });
  // Any view of the app opens offline, its 404 view too.
  await page.goto('app/#/neexistuje');
  await expect(page.getByTestId('not-found')).toBeVisible();

  await context.setOffline(false);
  await expect(page.getByTestId('offline')).toBeHidden();
});
