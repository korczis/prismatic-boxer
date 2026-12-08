import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

const APP = 'app/';

// The demo athlete through automatic mode, on a fake clock: the same frames a camera would
// feed, at the athlete's own pace, with nothing to wait for in real time.

test('the demo athlete is recognised, counted and saved by itself', async ({ page }) => {
  await page.clock.install();
  await page.goto(APP);
  await page.getByTestId('start-demo').click();
  await expect(page.getByTestId('stage')).toHaveAttribute('data-mode', 'auto');
  await page.clock.runFor(1000);
  await expect(page.getByTestId('presence')).toHaveAttribute('data-present', 'true');
  await expect(page.getByTestId('model-status')).toHaveAttribute('data-state', 'ready');
  // Lying down is no push-up yet: the first whole one, done at 4 s, is.
  await page.clock.runFor(5000);
  await expect(page.getByTestId('detected-exercise'))
    .toHaveAttribute('data-exercise', 'pushups');
  await expect(page.getByTestId('current-exercise')).toHaveText('Kliky');
  await page.clock.runFor(9000);
  const count = Number(await page.getByTestId('rep-count').getAttribute('data-count'));
  expect(count).toBeGreaterThanOrEqual(5);
  // Seven idle seconds after the push-ups: the session closes and lands in the diary.
  await page.clock.runFor(8000);
  await expect(page.getByTestId('toast')).toContainText('Uloženo do deníku: Kliky · 6 kliků');
  await expect(page.getByTestId('auto-saved-item')).toHaveCount(1);
  // Arm circles follow and are recognised with their direction.
  await page.clock.runFor(6000);
  await expect(page.getByTestId('detected-exercise'))
    .toHaveAttribute('data-exercise', 'armCircles');
  await page.getByTestId('stop').click();
  await expect(page.getByTestId('auto-saved-item')).toHaveCount(2);
  await expect(page.getByTestId('model-status')).toBeHidden();

  await page.goto(`${APP}#/historie`);
  await expect(page.getByTestId('chart-calendar')).toBeVisible();
  await page.goto(`${APP}#/`);
  await expect(page.getByTestId('recent-entry')).toHaveCount(2);
});

test('a saved session can be taken back from the toast', async ({ page }) => {
  await page.clock.install();
  await page.goto(`${APP}#/trenink?mode=auto&src=demo&demo=demo`);
  await page.clock.runFor(24000);
  await expect(page.getByTestId('auto-saved-item')).toHaveCount(1);
  await page.getByTestId('toast-action').click();
  await expect(page.getByTestId('auto-saved-item')).toHaveCount(0);
  const n = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('boxer.journal.v1') ?? '{}').sessions?.length ?? 0);
  expect(n).toBe(0);
});

/** A browser with one Czech voice, on the device or online, that records what it is told to say. */
async function oneVoice(page: Page, localService: boolean) {
  await page.addInitScript((local) => {
    const said: string[] = [];
    (window as unknown as { said: string[] }).said = said;
    // The real utterance takes only a real voice; headless Chromium has none.
    window.SpeechSynthesisUtterance = class {
      constructor(readonly text: string) {}
    } as unknown as typeof SpeechSynthesisUtterance;
    window.speechSynthesis.getVoices = () =>
      [{ lang: 'cs-CZ', localService: local }] as SpeechSynthesisVoice[];
    window.speechSynthesis.speak = (u: SpeechSynthesisUtterance) => {
      said.push(u.text);
    };
  }, localService);
}
const saidBy = (page: Page) => page.evaluate(() => (window as unknown as { said: string[] }).said);

for (const [spoken, local] of [['spoken in Czech', true],
  ['never handed to an online voice', false]] as const) {
  test(`form faults are shown and ${spoken}`, async ({ page }) => {
    await oneVoice(page, local);
    await page.clock.install();
    await page.goto(`${APP}#/trenink?mode=auto&src=demo&demo=faults`);
    await page.clock.runFor(4500);
    await expect(page.getByTestId('form-alert').first())
      .toContainText('Propadlá záda — zpevni střed');
    if (local) expect(await saidBy(page)).toContain('Propadlá záda — zpevni střed');
    else expect(await saidBy(page)).toEqual([]);
    await page.goto(`${APP}#/nastaveni`);
    await expect(page.getByTestId('privacy-voice')).toHaveAttribute('data-local', String(local));
    await expect(page.getByTestId('privacy-voice')).toContainText(local
      ? 'uložený v tomto zařízení' : 'opravy jen ukazuje');
  });
}
