import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

// Push-ups are counted by a Rhai script in the WebAssembly kernel (ADR 0012), which has no
// TypeScript twin. When it does not load, or fails on a frame, the page says so and everything
// else counts on: the other exercises, the timer and the manual count.

const missing = (page: Page) =>
  page.route('**/wasm/boxer_kernel.wasm', (route) => route.fulfill({ status: 404 }));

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
  test(`training with a script ${name}: the error is shown and squats count`, async ({ page }) => {
    const errors = pageErrors(page);
    await fail(page);
    await page.goto('app/#/trenink?mode=auto&src=demo&demo=squats&speed=3');
    const alert = page.getByTestId('kernel-failed');
    await expect(alert).toContainText('Kliky se teď nepočítají');
    // The stage carries it too, for the full screen.
    await expect(page.getByTestId('stage-scripts')).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-scripts', 'failed');
    await expect(page.getByTestId('detected-exercise'))
      .toHaveAttribute('data-exercise', 'squats', { timeout: 30_000 });
    await expect.poll(counted(page), { timeout: 30_000 }).toBeGreaterThan(2);
    expect(errors).toEqual([]);
  });
}

test('the alert reloads the page, and push-ups count again', async ({ page }) => {
  await missing(page);
  await page.goto('app/#/trenink?mode=auto&src=demo&demo=pushups&speed=3');
  const alert = page.getByTestId('kernel-failed');
  await expect(alert).toBeVisible();
  await page.unroute('**/wasm/boxer_kernel.wasm');
  const back = page.waitForEvent('load');
  await alert.getByRole('button', { name: 'Obnovit stránku' }).click();
  await back;
  await expect(page.getByTestId('detected-exercise'))
    .toHaveAttribute('data-exercise', 'pushups', { timeout: 30_000 });
  await expect(alert).toBeHidden();
  await expect(page.getByTestId('stage-scripts')).toBeHidden();
});

test('the views that run the analysers open under the alert', async ({ page }) => {
  const errors = pageErrors(page);
  await missing(page);
  await page.goto('app/#/analyzator?ex=squats');
  await expect(page.getByTestId('kernel-failed')).toBeVisible();
  await expect(page.getByTestId('analyser-count')).not.toHaveText('0');
  await page.goto('app/#/analyzator?ex=pushups');
  await expect(page.getByTestId('analyser-count')).toHaveText('0');
  for (const path of ['knihovna', 'analyza', 'k/constant/PUSHUP_DOWN']) {
    await page.goto(`app/#/${path}`);
    await expect(page.locator('#app h1').first()).toBeVisible();
    await expect(page.getByTestId('kernel-failed')).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test('the landing draws what it can and says what it cannot', async ({ page }) => {
  const errors = pageErrors(page);
  await missing(page);
  await page.goto('?motion=pushups&lab=pushups');
  await expect(page.getByTestId('sim-detected')).toHaveText('Kliky se teď nepočítají');
  for (const id of ['vitalni-funkce', 'laborator', 'replay']) {
    await page.locator(`#${id}`).scrollIntoViewIfNeeded();
    await expect(page.locator(`#${id}`).getByTestId('kernel-failed').first()).toBeVisible();
  }
  // The arm circles need no script.
  await expect(page.locator('[data-chart="circles"]')).toHaveAttribute('data-rendered', /./);
  expect(errors).toEqual([]);
});
