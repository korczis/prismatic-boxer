import type { Page } from '@playwright/test';
import { CSP } from '../../src/privacy/local';
import { METRICS_URL } from '../../src/privacy/metrics';
import { expect, test } from './fixtures';

// Roadmap R07: nothing leaves the device, proved in a real browser rather than read from the
// source. Every request a page makes is recorded; each must be this site's own (or memory of
// the page: data:, blob:). Every page carries the policy, and the browser reports no violation
// of it while BoxER works.

/**
 * Records from before a page's first load every request, WebSocket, popup and peer connection,
 * and every policy violation. A request to another origin is recorded and then aborted, so a
 * failing run sends nothing either.
 */
async function audit(page: Page) {
  const requests: string[] = [];
  const other: string[] = [];
  const context = page.context();
  context.on('request', (r) => requests.push(r.url()));
  page.on('websocket', (w) => other.push(`websocket ${w.url()}`));
  page.on('popup', (p) => other.push(`popup ${p.url()}`));
  const own = new URL(test.info().project.use.baseURL!).origin;
  await context.route((u) => /^https?:$/.test(u.protocol) && u.origin !== own, (r) => r.abort());
  await page.exposeFunction('auditPeer', () => other.push('peer connection'));
  await page.addInitScript(() => {
    const w = window as unknown as { cspViolations: string[]; auditPeer(): void };
    w.cspViolations = [];
    document.addEventListener('securitypolicyviolation', (e) =>
      w.cspViolations.push(`${e.violatedDirective} ${e.blockedURI}`));
    window.RTCPeerConnection = new Proxy(window.RTCPeerConnection, {
      construct(target, args) {
        w.auditPeer();
        return Reflect.construct(target, args);
      },
    });
  });
  return {
    foreign: (origin: string) => [...other, ...requests.filter((u) => {
      const p = new URL(u).protocol;
      return p !== 'data:' && p !== 'blob:' && new URL(u).origin !== origin;
    })],
    count: () => requests.length,
    violations: () => page.evaluate(() =>
      (window as unknown as { cspViolations: string[] }).cspViolations),
    /** Every request the page has made so far is recorded: one more, made after them, is. */
    async settle() {
      await page.evaluate(() => fetch('?settle').then((r) => r.text()));
      await expect.poll(() => requests.some((u) => u.endsWith('?settle'))).toBe(true);
    },
  };
}

/**
 * The camera from start to stop, past the minute after which MediaPipe first reports its usage;
 * closing the pose model is its other moment. The page's clock jumps, so it takes seconds.
 */
async function cameraSession(page: Page) {
  await page.clock.install();
  await page.goto('app/');
  await page.getByTestId('start-camera').click();
  await expect(page.getByTestId('model-status')).toHaveAttribute('data-state', 'ready',
    { timeout: 60_000 });
  await page.clock.fastForward(61_000);
  await page.getByTestId('stop').click();
  await expect(page.getByTestId('stop')).toHaveCount(0);
}

const originOf = (page: Page) => new URL(page.url()).origin;

async function expectPolicy(page: Page) {
  await expect(page.locator('meta[http-equiv="Content-Security-Policy"]'))
    .toHaveAttribute('content', CSP);
}

for (const [name, path] of [['landing', ''], ['under the hood', 'projekt/']]) {
  test(`the ${name} page loads nothing from another origin and carries the policy`,
    async ({ page }) => {
      const a = await audit(page);
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      await page.mouse.wheel(0, 20000);
      await page.waitForLoadState('networkidle');
      await expectPolicy(page);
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
  await expectPolicy(page);
  await page.clock.runFor(70_000);
  await expect(page.getByTestId('auto-saved-item')).not.toHaveCount(0);
  const kept = await page.evaluate(() =>
    (globalThis as { boxerFrames?: unknown[] }).boxerFrames?.length ?? 0);
  expect(kept, 'the trace was captured').toBeGreaterThan(1000);
  await page.getByTestId('stop').click();
  expect(a.foreign(originOf(page))).toEqual([]);
  expect(await a.violations()).toEqual([]);
});

test('a camera session, past a minute and closed, sends nothing anywhere but this site',
  async ({ page }) => {
    test.setTimeout(90_000);
    const a = await audit(page);
    await cameraSession(page);
    await a.settle();
    await expectPolicy(page);
    expect(a.foreign(originOf(page))).toEqual([]);
    expect(await a.violations(), 'not even an attempt the policy had to block').toEqual([]);
  });

test.describe('without the protection', () => {
  test.use({ bypassCSP: true });

  // The control: the same session with the policy off and the guard kept from installing. If it
  // stops seeing the report, the test above proves nothing (or MediaPipe no longer reports).
  test('the same camera session is caught reporting to Google', async ({ page, isMobile }) => {
    test.skip(isMobile, 'one project is enough for a control');
    test.setTimeout(90_000);
    const a = await audit(page);
    await page.addInitScript(() => {
      const real = window.fetch.bind(window);
      Object.defineProperty(window, 'fetch', { get: () => real, set: () => undefined });
    });
    await cameraSession(page);
    await a.settle();
    expect(a.foreign(originOf(page))).toContain(METRICS_URL);
  });
});

test('settings show what left the device, and delete-all leaves nothing behind',
  async ({ page }) => {
    // No fake clock here: it replaces `performance`, whose resource entries the card counts.
    await page.goto('app/#/nastaveni');
    await page.getByTestId('f-bodyMass').fill('83');
    await page.getByTestId('f-muted').check();
    await page.getByTestId('save-settings').click();
    await expect(page.getByTestId('toast')).toContainText('Nastavení uloženo');
    await page.getByTestId('f-theme').selectOption('ruzova');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'ruzova');
    const sent = page.getByTestId('privacy-sent');
    await expect(sent).toHaveAttribute('data-off-device', '0');
    expect(Number(await sent.getAttribute('data-requests'))).toBeGreaterThan(1);
    await expect(sent).toContainText('žádný požadavek jinam');
    const kept = page.getByTestId('privacy-kept');
    expect(Number(await kept.getAttribute('data-count'))).toBeGreaterThan(0);

    await page.getByTestId('delete-all').click();
    await page.getByTestId('delete-all-cancel').click();
    expect(Number(await kept.getAttribute('data-count'))).toBeGreaterThan(0);
    await page.getByTestId('delete-all').click();
    await page.getByTestId('delete-all-confirm').click();
    await expect(page.getByTestId('toast')).toContainText('Smazáno:');
    await expect(page.getByTestId('privacy-kept')).toHaveAttribute('data-count', '0');
    // The form holds no deleted value either: saving it again would bring the value back.
    await expect(page.getByTestId('f-bodyMass')).toHaveValue('');
    await expect(page.getByTestId('f-muted')).not.toBeChecked();
    await expect(page.getByTestId('delete-all')).toBeFocused();
    // The theme goes too: a remembered Růžová would hint at the Po porodu programme.
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    await page.reload();
    const left = await page.evaluate(async () => ({
      keys: Object.keys(localStorage).filter((k) => k.startsWith('boxer.')),
      theme: localStorage.getItem('color-theme'),
      databases: (await indexedDB.databases()).length,
    }));
    expect(left).toEqual({ keys: [], theme: null, databases: 0 });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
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
