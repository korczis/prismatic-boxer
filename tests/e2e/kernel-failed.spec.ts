import { expect, test } from './fixtures';

// The exercise scripts run only in the WebAssembly kernel (ADR 0012). Without it nothing counts
// the exercises, so the app and the landing say so instead of guessing.

test.beforeEach(async ({ page }) => {
  await page.route('**/wasm/boxer_kernel.wasm', (route) => route.fulfill({ status: 404 }));
});

test('training without the kernel says so and offers a reload', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('app/#/trenink?mode=auto&src=demo&demo=pushups');
  const alert = page.getByTestId('camera-error');
  await expect(alert).toHaveAttribute('data-code', 'kernel-failed');
  await expect(alert).toContainText('Jádro pro počítání se nenačetlo');
  expect(errors).toEqual([]);
  await page.unroute('**/wasm/boxer_kernel.wasm');
  const back = page.waitForEvent('load');
  await alert.getByRole('button', { name: 'Obnovit stránku' }).click();
  await back;
  await expect(page.getByTestId('model-status')).toHaveAttribute('data-state', 'ready');
  await expect(alert).toHaveCount(0);
});

test('the analyser laboratory without the kernel says so and draws nothing', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('app/#/analyzator?ex=pushups');
  await expect(page.getByTestId('kernel-failed')).toContainText('se nenačetlo');
  await expect(page.getByTestId('analyser-canvas')).toHaveCount(0);
  // Leaving the view runs its empty clean-up; a threshold's page needs no kernel.
  await page.goto('app/#/k/constant/PUSHUP_DOWN');
  await expect(page.getByRole('heading', { name: 'PUSHUP_DOWN' }).first()).toBeVisible();
  await expect(page.getByTestId('kernel-failed')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('the landing without the kernel keeps its athlete and says why nothing counts', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('');
  await expect(page.getByText('Jádro pro počítání se nenačetlo').first()).toBeVisible();
  for (const id of ['vitalni-funkce', 'laborator']) {
    await page.locator(`#${id}`).scrollIntoViewIfNeeded();
    await expect(page.locator(`#${id}`).getByTestId('kernel-failed').first()).toBeVisible();
  }
  expect(errors).toEqual([]);
});
