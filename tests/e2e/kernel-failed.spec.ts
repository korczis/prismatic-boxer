import type { Page } from '@playwright/test';
import { threshold } from '../../src/content';
import { KERNEL_FAILED } from '../../src/ui/labels';
import { expect, test } from './fixtures';

// Push-ups, squats and arm circles are counted by Rhai scripts in the WebAssembly kernel
// (ADR 0012), which have no TypeScript twin. When the kernel does not load, or a script fails on
// a frame, the page says so and everything else counts on: the other exercises, the timer and the
// manual count. A download is tried again until it succeeds, and the page takes its words back.

const WASM = '**/wasm/boxer_kernel.wasm';
const missing = (page: Page) => page.route(WASM, (route) => route.fulfill({ status: 404 }));

/** The kernel can be had again, and the browser says it is back online: the next try is now. */
const back = async (page: Page) => {
  await page.unroute(WASM);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
};

/** Every frame of a script fails, as one over its operation budget does. */
const failing = (page: Page) => page.addInitScript(() => {
  const instantiate = WebAssembly.instantiate.bind(WebAssembly) as (
    bytes: BufferSource, imports?: WebAssembly.Imports) =>
  Promise<WebAssembly.WebAssemblyInstantiatedSource>;
  const broken = async (bytes: BufferSource, imports?: WebAssembly.Imports) => {
    const { module, instance } = await instantiate(bytes, imports);
    if (!('kernel_script_step' in instance.exports)) return { module, instance };
    return { module, instance: { exports: { ...instance.exports, kernel_script_step: () => -2 } } };
  };
  WebAssembly.instantiate = broken as unknown as typeof WebAssembly.instantiate;
});

const pageErrors = (page: Page): string[] => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
};

const counted = (page: Page) => async () =>
  Number(await page.getByTestId('rep-count').getAttribute('data-count'));

for (const [name, fail] of [['that did not load', missing], ['that fails', failing]] as const) {
  test(`training with a script ${name}: the error is shown, shadowboxing counts`, async ({ page }) => {
    const errors = pageErrors(page);
    await fail(page);
    await page.goto('app/#/trenink?mode=auto&src=demo&demo=shadowbox&speed=3');
    const alert = page.getByTestId('kernel-failed');
    await expect(alert).toContainText(KERNEL_FAILED.title);
    // The stage carries it too, for the full screen.
    await expect(page.getByTestId('stage-scripts')).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-scripts', 'failed');
    await expect(page.getByTestId('detected-exercise'))
      .toHaveAttribute('data-exercise', 'shadowbox', { timeout: 30_000 });
    await expect.poll(counted(page), { timeout: 30_000 }).toBeGreaterThan(2);
    expect(errors).toEqual([]);
  });
}

test('the alert reloads the page, and push-ups count again', async ({ page }) => {
  await missing(page);
  await page.goto('app/#/trenink?mode=auto&src=demo&demo=pushups&speed=3');
  const alert = page.getByTestId('kernel-failed');
  await expect(alert).toBeVisible();
  const loaded = page.waitForEvent('load');
  await alert.getByRole('button', { name: 'Obnovit stránku' }).click();
  await loaded;
  await page.unroute(WASM);
  await expect(page.getByTestId('detected-exercise'))
    .toHaveAttribute('data-exercise', 'pushups', { timeout: 30_000 });
  await expect(alert).toBeHidden();
  await expect(page.getByTestId('stage-scripts')).toBeHidden();
});

/** Push-ups are recognised and counted, and nothing on the page says otherwise. */
async function pushupsCount(page: Page) {
  await expect(page.getByTestId('detected-exercise'))
    .toHaveAttribute('data-exercise', 'pushups', { timeout: 30_000 });
  await expect.poll(counted(page), { timeout: 30_000 }).toBeGreaterThan(0);
  await expect(page.getByTestId('kernel-failed')).toBeHidden();
  await expect(page.getByTestId('stage-scripts')).toBeHidden();
}

test('a kernel delayed past the limit: the stage says so, and push-ups count', async ({ page }) => {
  await page.clock.install();
  let asked = 0;
  // The first request, the scripts' own, never gets an answer.
  await page.route(WASM, async (route) => {
    if (++asked > 1) await route.continue();
  });
  await page.goto('app/#/trenink?mode=auto&src=demo&demo=pushups&speed=3', { waitUntil: 'commit' });
  await expect(page.getByTestId('stage-scripts')).toHaveText(KERNEL_FAILED.loading);
  await expect(page.getByTestId('kernel-failed')).toBeHidden();
  await page.clock.fastForward(threshold('KERNEL_STALL') + 1000);
  await expect(page.getByTestId('kernel-failed')).toBeVisible();
  await page.clock.fastForward(threshold('KERNEL_RETRY'));
  await pushupsCount(page);
});

test('one failed request, then success: push-ups count without a reload', async ({ page }) => {
  let loads = 0;
  const said: string[] = [];
  page.on('load', () => loads++);
  page.on('console', (m) => said.push(m.text()));
  await page.route(WASM, (route) => route.abort(), { times: 1 });
  await page.goto('app/#/trenink?mode=auto&src=demo&demo=pushups&speed=3');
  await pushupsCount(page);
  expect(said.join()).toContain('exercise scripts (ADR 0012): Failed to fetch');
  expect(loads).toBe(1);
});

test('the views that run the analysers open under the alert', async ({ page }) => {
  const errors = pageErrors(page);
  await missing(page);
  await page.goto('app/#/analyzator?ex=shadowbox');
  await expect(page.getByTestId('kernel-failed')).toBeVisible();
  await expect(page.getByTestId('analyser-count')).not.toHaveText('0');
  for (const ex of ['pushups', 'squats', 'lunges', 'plank']) {
    await page.goto(`app/#/analyzator?ex=${ex}`);
    await expect(page.getByTestId('analyser-count')).toHaveText('0');
  }
  for (const path of ['knihovna', 'analyza', 'k/constant/PUSHUP_DOWN']) {
    await page.goto(`app/#/${path}`);
    await expect(page.locator('#app h1').first()).toBeVisible();
    await expect(page.getByTestId('kernel-failed')).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test('an analyser opened without the kernel draws again once it is here', async ({ page }) => {
  const errors = pageErrors(page);
  await missing(page);
  await page.goto('app/#/analyzator?ex=pushups');
  await expect(page.getByTestId('kernel-failed')).toBeVisible();
  await expect(page.getByTestId('analyser-count')).toHaveText('0');
  await back(page);
  await expect(page.getByTestId('analyser-count')).not.toHaveText('0', { timeout: 30_000 });
  await expect(page.getByTestId('kernel-failed')).toBeHidden();
  expect(errors).toEqual([]);
});

test('the landing draws what it can, says what it cannot, then draws the rest', async ({
  page,
}) => {
  const errors = pageErrors(page);
  await missing(page);
  await page.goto('?motion=pushups&lab=pushups');
  await expect(page.getByTestId('sim-detected')).toHaveText(KERNEL_FAILED.title);
  for (const id of ['vitalni-funkce', 'laborator', 'replay']) {
    await page.locator(`#${id}`).scrollIntoViewIfNeeded();
    await expect(page.locator(`#${id}`).getByTestId('kernel-failed').first()).toBeVisible();
  }
  // The arm circles are a script too (I043): their chart says so.
  await expect(page.locator('[data-chart="circles"]').getByTestId('kernel-failed')).toBeVisible();
  // Once the kernel is here, what could not be drawn is drawn.
  await back(page);
  await expect(page.getByTestId('kernel-failed')).toHaveCount(0, { timeout: 30_000 });
  await expect(page.locator('#replay')).toHaveAttribute('data-state', 'done');
  for (const chart of ['elbow', 'circles']) {
    await expect(page.locator(`[data-chart="${chart}"]`)).toHaveAttribute('data-rendered', /./);
  }
  expect(errors).toEqual([]);
});

/** The landing's threshold gauge, on screen, its section ready. */
const gauge = async (page: Page) => {
  await page.locator('#cviky').scrollIntoViewIfNeeded();
  await expect(page.locator('#cviky')).toHaveAttribute('data-ready', 'true');
  const card = page.getByTestId('landing-gauge');
  await card.scrollIntoViewIfNeeded();
  return card;
};

test('the landing gauge of push-ups waits for a late kernel, says it failed, then reads', async ({
  page,
}) => {
  const errors = pageErrors(page);
  let answer = () => {};
  const late = new Promise<void>((done) => { answer = done; });
  await page.route(WASM, async (route) => {
    await late;
    await route.fulfill({ status: 404 });
  });
  // Not waiting for the scripts to settle (tests/e2e/fixtures.ts): while the kernel is held, they
  // settle only when the download gives up (KERNEL_STALL), and the loading is over by then.
  await page.goto('?gauge=pushups', { waitUntil: 'commit' });
  const card = await gauge(page);
  await expect(card.getByTestId('gauge-loading')).toHaveText(KERNEL_FAILED.loading);
  await expect(card.getByTestId('gauge-value')).toHaveCount(0);
  answer();
  await expect(card.getByTestId('kernel-failed')).toContainText(KERNEL_FAILED.title);
  await expect(card.getByTestId('gauge-loading')).toHaveCount(0);
  await back(page);
  await expect(card.getByTestId('gauge-value')).toHaveText(/\d/, { timeout: 30_000 });
  await expect(card.getByTestId('kernel-failed')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('with a script that fails, the landing gauge says so for scripted exercises only', async ({
  page,
}) => {
  const errors = pageErrors(page);
  await failing(page);
  await page.goto('?gauge=pushups');
  const card = await gauge(page);
  await expect(card.getByTestId('kernel-failed')).toBeVisible();
  await page.getByTestId('gauge-shadowbox').click();
  await expect(card.getByTestId('gauge-value')).toHaveText(/\d/);
  await expect(card.getByTestId('kernel-failed')).toHaveCount(0);
  for (const ex of ['squats', 'pushups', 'lunges', 'plank']) {
    await page.getByTestId(`gauge-${ex}`).click();
    await expect(card.getByTestId('kernel-failed')).toBeVisible();
  }
  expect(errors).toEqual([]);
});
