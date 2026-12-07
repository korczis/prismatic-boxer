import type { Page } from '@playwright/test';
import { CSP } from '../../src/privacy/local';
import { expect, test } from './fixtures';

// Roadmap R07: nothing leaves the device, proved in a real browser rather than read from the
// source. Every request a page makes is recorded; each must be this site's own (or memory of
// the page: data:, blob:). Every page carries the policy, and the browser reports no violation
// of it while BoxER works.

/** Records every request and every policy violation of a page from before its first load. */
async function audit(page: Page) {
  const requests: string[] = [];
  page.on('request', (r) => requests.push(r.url()));
  await page.addInitScript(() => {
    const w = window as unknown as { cspViolations: string[] };
    w.cspViolations = [];
    document.addEventListener('securitypolicyviolation', (e) =>
      w.cspViolations.push(`${e.violatedDirective} ${e.blockedURI}`));
  });
  return {
    foreign: (origin: string) => requests.filter((u) => {
      const p = new URL(u).protocol;
      return p !== 'data:' && p !== 'blob:' && new URL(u).origin !== origin;
    }),
    count: () => requests.length,
    violations: () => page.evaluate(() =>
      (window as unknown as { cspViolations: string[] }).cspViolations),
  };
}

const originOf = (page: Page) => new URL(page.url()).origin;

async function policyOf(page: Page) {
  return page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
}

for (const [name, path] of [['landing', ''], ['under the hood', 'projekt/']]) {
  test(`the ${name} page loads nothing from another origin and carries the policy`,
    async ({ page }) => {
      const a = await audit(page);
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      await page.mouse.wheel(0, 20000);
      await page.waitForLoadState('networkidle');
      expect(await policyOf(page)).toBe(CSP);
      expect(a.count()).toBeGreaterThan(1);
      expect(a.foreign(originOf(page))).toEqual([]);
      expect(await a.violations()).toEqual([]);
    });
}

test('the demo routine with recording on sends nothing anywhere but this site', async ({ page }) => {
  test.setTimeout(90_000);
  const a = await audit(page);
  await page.clock.install();
  // record=1 keeps every pose in the tab: the trace capture the pilot builds on.
  await page.goto('app/#/trenink?mode=auto&src=demo&demo=demo&record=1');
  expect(await policyOf(page)).toBe(CSP);
  await page.clock.runFor(70_000);
  await expect(page.getByTestId('auto-saved-item')).not.toHaveCount(0);
  const kept = await page.evaluate(() =>
    (globalThis as { boxerFrames?: unknown[] }).boxerFrames?.length ?? 0);
  expect(kept, 'the trace was captured').toBeGreaterThan(1000);
  await page.getByTestId('stop').click();
  expect(a.foreign(originOf(page))).toEqual([]);
  expect(await a.violations()).toEqual([]);
});

test('the camera path loads the pose model from this site only', async ({ page }) => {
  test.setTimeout(90_000);
  const a = await audit(page);
  await page.goto('app/');
  await page.getByTestId('start-camera').click();
  await expect(page.getByTestId('model-status')).toHaveAttribute('data-state', 'ready',
    { timeout: 60_000 });
  expect(a.foreign(originOf(page))).toEqual([]);
  expect(await a.violations()).toEqual([]);
});

test('settings show what left the device, and delete-all leaves nothing behind',
  async ({ page }) => {
    // No fake clock here: it replaces `performance`, whose resource entries the card counts.
    await page.goto('app/#/nastaveni');
    await page.getByTestId('save-settings').click();
    await expect(page.getByTestId('toast')).toContainText('Nastavení uloženo');
    await page.reload();
    const sent = page.getByTestId('privacy-sent');
    await expect(sent).toHaveAttribute('data-off-device', '0');
    expect(Number(await sent.getAttribute('data-requests'))).toBeGreaterThan(1);
    await expect(sent).toContainText('neodešel žádný bajt');
    const kept = page.getByTestId('privacy-kept');
    expect(Number(await kept.getAttribute('data-count'))).toBeGreaterThan(0);

    await page.getByTestId('delete-all').click();
    await page.getByTestId('delete-all-cancel').click();
    expect(Number(await kept.getAttribute('data-count'))).toBeGreaterThan(0);
    await page.getByTestId('delete-all').click();
    await page.getByTestId('delete-all-confirm').click();
    await expect(page.getByTestId('toast')).toContainText('Smazáno:');
    await expect(page.getByTestId('privacy-kept')).toHaveAttribute('data-count', '0');

    await page.reload();
    const left = await page.evaluate(async () => ({
      keys: Object.keys(localStorage).filter((k) => k.startsWith('boxer.')),
      databases: (await indexedDB.databases()).length,
    }));
    expect(left).toEqual({ keys: [], databases: 0 });
  });

test('a recorded training is gone after delete-all and a reload', async ({ page }) => {
  await page.clock.install();
  await page.goto('app/#/trenink?mode=auto&src=demo&demo=demo');
  await page.clock.runFor(24_000);
  await expect(page.getByTestId('auto-saved-item')).toHaveCount(1);
  await page.goto('app/#/nastaveni');
  await page.getByTestId('delete-all').click();
  await page.getByTestId('delete-all-confirm').click();
  await page.reload();
  await page.goto('app/#/');
  await expect(page.getByTestId('recent-entry')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('boxer.journal.v1'))).toBeNull();
});
