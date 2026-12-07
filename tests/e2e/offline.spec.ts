import { expect, test } from './fixtures';

// Plan issue I014: "With the network cut, the installed app still serves a training session."
// The rest of the suite blocks service workers (playwright.config.ts); this spec is the app as
// an installed visitor has it: the worker registered, the build precached, then no network.
test.use({ serviceWorkers: 'allow' });

test('with the network cut, the installed app still serves a training session', async ({
  page, context,
}) => {
  test.setTimeout(120_000);
  await page.goto('app/');
  // Installed: the worker is active (install precached the build) and controls the page.
  const scope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope);
  expect(scope).toBe(await page.evaluate(() => new URL('../', location.href).href));
  await expect(page.locator('html')).toHaveAttribute('data-sw', scope);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  const cached = await page.evaluate(async (base) => {
    const name = (await caches.keys()).find((k) => k.startsWith('boxer-'))!;
    const reqs = await (await caches.open(name)).keys();
    return { name, paths: reqs.map((r) => r.url.slice(base.length)) };
  }, scope);
  expect(cached.name).toMatch(/^boxer-[0-9a-z]+-[0-9a-f]{8}$/);
  for (const p of ['app/', 'site.webmanifest', 'wasm/boxer_kernel.wasm',
    'models/pose_landmarker_full.task', 'mediapipe/wasm/vision_wasm_internal.js',
    'mediapipe/wasm/vision_wasm_internal.wasm']) {
    expect(cached.paths).toContain(p);
  }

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
  const res = await page.goto('app/?offline=1#/trenink?mode=auto&src=demo&demo=demo&speed=3');
  expect(res?.fromServiceWorker()).toBe(true);
  await expect(page.getByTestId('offline')).toBeVisible();
  await expect(page.getByTestId('presence')).toHaveAttribute('data-present', 'true', {
    timeout: 20_000,
  });
  const count = page.getByTestId('rep-count');
  await expect.poll(async () => Number(await count.getAttribute('data-count')), {
    timeout: 45_000,
  }).toBeGreaterThan(0);
  // The camera's runtime and model would load from the cache too.
  const model = await page.evaluate(async (base) => {
    const r = await fetch(`${base}models/pose_landmarker_full.task`);
    return { status: r.status, size: (await r.arrayBuffer()).byteLength };
  }, scope);
  expect(model.status).toBe(200);
  expect(model.size).toBeGreaterThan(1_000_000);
  // Any view of the app opens offline, its 404 view too.
  await page.goto('app/#/neexistuje');
  await expect(page.getByTestId('not-found')).toBeVisible();

  await context.setOffline(false);
  await expect(page.getByTestId('offline')).toBeHidden();
});
