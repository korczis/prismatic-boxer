import type { Page } from '@playwright/test';
import { COUNT_MIN_FPS, CUES_MIN_FPS } from '../../src/analysis/gate';
import { GAUGE_OF, hypotheticalText, slowText } from '../../src/biomech/evidence';
import { BUDGET_FILES, QUALITY_FILES, shownFrom, SOURCE_FILES } from '../../src/content';
import { DEMO_FPS } from '../../src/vision/demo';
import { axeOn } from './axe';
import { expect, test } from './fixtures';

// I007: while the input is unreliable nothing counts, the training view says why, and one prompt
// says what to do. The demo athlete hides joints with ?hide= and stands in for a slower camera
// with ?fps=: that many poses a second, of the wall clock and of the movement alike. (?speed=
// only plays it faster; the movement is still sampled at 30 fps, src/vision/demo.ts.)

async function open(page: Page, query: string, prefix = '') {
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
  await page.goto(`${prefix}app/#/trenink?src=demo&${query}`);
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
  // A single exercise is a timed set: it ends with two taps, the second confirming the first.
  await page.getByTestId('end').click();
  await page.getByTestId('end').click();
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

// I007 item 4, the third tier: a biomechanical number is shown only from the pose rate its
// quality file is within its error from (content/quality/), and then with its class and error.
const CIRCLE_SPEED_FROM = shownFrom(QUALITY_FILES[GAUGE_OF.circlingSpeed]).fps!;

async function metricsOf(page: Page, query: string, demo = 'circles') {
  await open(page, `mode=auto&demo=${demo}&panel=metrics&${query}`);
  const panel = page.getByTestId('bio-panel');
  // The kernel loads beside the demo; the panel fills once it is in and the clock moves.
  await expect(async () => {
    await page.clock.runFor(500);
    await expect(panel.locator('[data-m="framesPosed"]')).toHaveText(/^[1-9]\d*$/, { timeout: 1 });
  }).toPass();
  await page.clock.runFor(4000);
  return { value: panel.locator('[data-m="circlingSpeed"]'),
    note: panel.locator('[data-ev="circlingSpeed"]') };
}

test('a camera too slow for a biomechanical number hides it and says why, and counts on',
  async ({ page }) => {
    // Fast enough to count circles, too slow for their speed.
    const fps = Math.floor(CIRCLE_SPEED_FROM / 2);
    expect(fps).toBeGreaterThanOrEqual(COUNT_MIN_FPS.armCircles);
    const { value, note } = await metricsOf(page, `fps=${fps}`);
    await expect(note).toHaveText(slowText(CIRCLE_SPEED_FROM).cs);
    await expect(note).toHaveAttribute('data-label', 'slow');
    await expect(value).toHaveText('–');
    await expect(value).toHaveAttribute('data-slow', String(CIRCLE_SPEED_FROM));
    await expect(page.getByTestId('counting-paused')).not.toHaveAttribute('data-why', 'slow');
    // Force stays a model, whatever the rate.
    await expect(page.locator('[data-ev="punchForce"]')).toHaveText(hypotheticalText().cs);
    // The live chart of the circles leaves the speed out, and says why.
    await expect(async () => {
      await page.clock.runFor(1000);
      await expect(page.getByTestId('exercise-live-evidence'))
        .toContainText(`Rychlost: ${slowText(CIRCLE_SPEED_FROM).cs}`, { timeout: 1 });
    }).toPass();
  });

test('at the demo\'s rate the number shows with its class and its error at that rate',
  async ({ page }) => {
    expect(CIRCLE_SPEED_FROM).toBeLessThanOrEqual(DEMO_FPS);
    const { value, note } = await metricsOf(page, '');
    await expect(value).toHaveText(/^-?\d+\.\d rad\/s$/);
    await expect(value).toHaveAttribute('data-slow', '');
    await expect(note)
      .toHaveText(new RegExp(`^(Odhad|Měřeno) ±\\d+ % při ${DEMO_FPS} snímcích/s$`));
    await expect(async () => {
      await page.clock.runFor(1000);
      await expect(page.getByTestId('exercise-live-evidence')).toContainText(
        new RegExp(`Rychlost: (Odhad|Měřeno) ±\\d+ % při ${DEMO_FPS} snímcích/s`), { timeout: 1 });
    }).toPass();
  });

test('no punch speed is written as a number at the demo\'s 30 fps, only against the average',
  async ({ page }) => {
    await metricsOf(page, '', 'shadowbox');
    const panel = page.getByTestId('bio-panel');
    const why = 'Orientačně · kamera je na toto měření pomalá (potřeba ≥ 120 snímků/s)';
    // Two punches a hand make an average to compare with.
    await expect(async () => {
      await page.clock.runFor(1000);
      await expect(panel.locator('[data-m="punchSpeed"]'))
        .toHaveText(/(rychlejší|pomalejší) než tvůj průměr|jako tvůj průměr/, { timeout: 1 });
    }).toPass();
    for (const id of ['punchSpeed', 'peakSpeed', 'sessionPeak']) {
      await expect(panel.locator(`[data-m="${id}"]`)).not.toHaveText(/\d/);
      await expect(panel.locator(`[data-ev="${id}"]`)).toHaveText(why);
    }
    await page.getByTestId('bio-tab-charts').click();
    await page.clock.runFor(1000);
    await expect(page.getByTestId('chart-evidence-bio-speed')).toContainText(why);
  });

// I007 item 6: every budget is a page with its sources, reached from the quality gate's term.
test('the gate\'s term leads to the budgets its limits come from, each with its sources',
  async ({ page }) => {
    const b = BUDGET_FILES.BUDGET_REP_COUNT;
    await page.goto('app/#/k/term/inputGate');
    await expect(page.getByTestId('entity-page')).toHaveAttribute('data-id', 'inputGate');
    // A group of more than six cards shows the rest behind "show more".
    const group = page.locator('[data-testid="rel-group"][data-kind="budget"]');
    const more = group.getByTestId('rel-more');
    if (await more.count()) await more.locator('summary').click();
    await group.locator(`[data-id="${b.name}"]`).click();
    await expect(page.getByTestId('entity-page')).toHaveAttribute('data-kind', 'budget');
    await expect(page.getByTestId('entity-page')).toHaveAttribute('data-id', b.name);
    for (const id of b.sources) {
      await expect(page.getByTestId('entity-page')).toContainText(SOURCE_FILES[id].title);
    }
    await expect(page.getByTestId('entity-page')).toContainText('pushups.count');
  });

// ADR 0014: the gate's words come from content/i18n in both languages; on an English page the
// pause note, the budgets' pages and the relative punch speeds read in English.
test('the gate\'s words in English: the pause note, a budget\'s page, relative punch speeds',
  async ({ page }) => {
    await open(page, 'mode=single&ex=squats&demo=squats&hide=ankles', 'en/');
    const note = page.getByTestId('counting-paused');
    await page.clock.runFor(3000 + 2000 + 9000);
    await expect(note).toHaveAttribute('data-why', 'unseen');
    await expect(note).toContainText('I cannot see your ankles well enough. Step back');
    await page.clock.resume();

    await page.goto(`en/app/#/k/budget/${BUDGET_FILES.BUDGET_PEAK_SPEED.name}`);
    const entity = page.getByTestId('entity-page');
    await expect(entity).toHaveAttribute('data-kind', 'budget');
    await expect(entity).toContainText('Error limit');
    await expect(entity).toContainText('Gauges and the frame rate they hold from');
    await expect(entity).toContainText('a biomechanical number (below its rate it is hidden)');
    await expect(entity).toContainText('±5 % of the value');

    await page.goto('en/app/#/analyza?demo=1&bio=punchSpeed');
    // The demo journal is computed in workers first (#117): every chart drawn, then the readings.
    await expect(page.locator('#app')).toHaveAttribute('data-charts', '6', { timeout: 30_000 });
    await expect(page.getByTestId('bio-select')).toHaveValue('punchSpeed');
    await expect(page.getByTestId('bio-select').locator('option[value="punchSpeed"]'))
      .toContainText('indicative');
    await expect(page.getByTestId('bio-relative')).toHaveText('Indicative');
    const table = page.getByTestId('table-biomech');
    await table.locator('summary').click();
    await expect(table).toContainText('Against your average');
    await expect(table).toContainText(/(faster|slower) than your average|as your average/);
    await expect(table).toContainText('the previous training');
  });
