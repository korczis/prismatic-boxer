import type { Page } from '@playwright/test';
import { COUNT_MIN_FPS, CUES_MIN_FPS } from '../../src/analysis/gate';
import { axeOn } from './axe';
import { expect, test } from './fixtures';

// I007: while the input is unreliable nothing counts, the training view says why, and one prompt
// says what to do. The demo athlete hides joints with ?hide= and stands in for a slower camera
// with ?fps=: that many poses a second, of the wall clock and of the movement alike. (?speed=
// only plays it faster; the movement is still sampled at 30 fps, src/vision/demo.ts.)

async function open(page: Page, query: string) {
  await page.addInitScript(() => {
    const said: string[] = [];
    (window as unknown as { said: string[] }).said = said;
    window.SpeechSynthesisUtterance = class {
      constructor(readonly text: string) {}
    } as unknown as typeof SpeechSynthesisUtterance;
    window.speechSynthesis.getVoices = () =>
      [{ lang: 'cs-CZ', localService: true }] as SpeechSynthesisVoice[];
    window.speechSynthesis.speak = (u: SpeechSynthesisUtterance) => {
      said.push(u.text);
    };
  });
  await page.clock.install({ time: new Date('2026-12-07T07:00:00') });
  await page.clock.pauseAt(new Date('2026-12-07T07:00:01'));
  await page.goto(`app/#/trenink?src=demo&${query}`);
}
const paused = async (page: Page) => (await page.evaluate(() =>
  (window as unknown as { said: string[] }).said)).filter((s) => s.startsWith('Počítání stojí'));
const count = async (page: Page) =>
  Number(await page.getByTestId('rep-count').getAttribute('data-count'));

test('squats without the ankles in sight: nothing counts, the view says why, one prompt in 10 s',
  async ({ page }) => {
    await open(page, 'mode=single&ex=squats&demo=squats&hide=ankles');
    const note = page.getByTestId('counting-paused');
    // The countdown asks for nothing yet.
    await page.clock.runFor(3000);
    await expect(note).toBeHidden();
    expect(await paused(page)).toEqual([]);
    await page.clock.runFor(2000 + 9000);
    await expect(note).toBeVisible();
    await expect(note).toHaveAttribute('data-why', 'unseen');
    await expect(note).toHaveAttribute('data-joints', 'ankles');
    await expect(note).toContainText('nevidím dost dobře kotníky. Ustup dál');
    expect(await count(page)).toBe(0);
    await expect(page.getByTestId('form-alert')).toHaveCount(0);
    expect(await paused(page)).toHaveLength(1);
    await page.clock.runFor(4000);
    expect(await paused(page)).toHaveLength(2);
    // Axe waits on timers of the page.
    await page.clock.resume();
    const axe = (await axeOn(page)).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']);
    expect((await axe.analyze()).violations).toEqual([]);
  });

test('the same squats in full sight count and show no pause', async ({ page }) => {
  await open(page, 'mode=single&ex=squats&demo=squats');
  await page.clock.runFor(5000 + 9000);
  expect(await count(page)).toBeGreaterThanOrEqual(2);
  await expect(page.getByTestId('counting-paused')).toBeHidden();
  expect(await paused(page)).toEqual([]);
});

test('push-ups with the feet out of the picture count, and the view says what it cannot judge',
  async ({ page }) => {
    await open(page, 'mode=single&ex=pushups&demo=faults&hide=ankles');
    // Sagging push-ups for 4 s of the set: in full view they are corrected (camera.spec.ts).
    await page.clock.runFor(5000 + 4500);
    const note = page.getByTestId('counting-paused');
    await expect(note).toHaveAttribute('data-why', 'unjudged');
    await expect(note).toContainText('Počítám dál. Nevidím ale dost dobře kotníky');
    await expect(note).toContainText('„Propadlá záda“');
    expect(await count(page)).toBeGreaterThanOrEqual(1);
    await expect(page.locator('[data-fault="hipsSag"]')).toHaveCount(0);
    expect(await paused(page)).toEqual([]);
  });

test('a camera too slow for lunges pauses them; stopping takes the note away', async ({
  page,
}) => {
  // A 12 fps camera (a phone in poor light), under the rate lunges are counted within their
  // error budget from (COUNT_MIN_FPS, from content/quality/).
  const fps = 12;
  expect(fps).toBeLessThan(COUNT_MIN_FPS.lunges);
  await open(page, `mode=single&ex=lunges&demo=lunges&fps=${fps}`);
  const note = page.getByTestId('counting-paused');
  await page.clock.runFor(5000 + 4000);
  await expect(note).toHaveAttribute('data-why', 'slow');
  await expect(note).toContainText(`potřeba je aspoň ${COUNT_MIN_FPS.lunges}`);
  expect(await count(page)).toBe(0);
  expect((await paused(page)).length).toBeGreaterThan(0);
  await page.getByTestId('stop').click();
  await expect(note).toBeHidden();
});

test('between the two limits lunges count, and the view says it does not correct them', async ({
  page,
}) => {
  // A camera between the rate lunges are counted from and the rate their depth is within its
  // budget from.
  const fps = (COUNT_MIN_FPS.lunges + CUES_MIN_FPS.lunges) / 2;
  expect(fps).toBeGreaterThan(COUNT_MIN_FPS.lunges);
  expect(fps).toBeLessThan(CUES_MIN_FPS.lunges);
  await open(page, `mode=single&ex=lunges&demo=lunges&fps=${fps}`);
  await page.clock.runFor(14000);
  await expect(page.getByTestId('counting-paused')).toHaveAttribute('data-why', 'fewer');
  await expect(page.getByTestId('counting-paused')).toContainText('na opravy techniky je kamera '
    + 'pomalá');
  expect(await count(page)).toBeGreaterThan(0);
  expect(await paused(page)).toEqual([]);
});

