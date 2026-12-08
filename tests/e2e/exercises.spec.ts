import type { Page } from '@playwright/test';
import { LUNGE_DOWN, LUNGE_UP } from '../../src/analysis/lunges';
import { PLANK_LINE } from '../../src/analysis/plank';
import { EXERCISES } from '../../src/vision/types';
import { expectUsable } from './a11y';
import { expect, test } from './fixtures';

const APP = 'app/';

// Lunges, jumping jacks, high knees and the plank, end to end on the demo athlete: recognised by
// themselves, counted, charted live, saved, explained in their guides, planned and set up.
// Both the desktop and the mobile project run every test; the last block adds 320 px.

async function freeze(page: Page) {
  await page.clock.install({ time: new Date('2026-12-07T07:00:00') });
  await page.clock.pauseAt(new Date('2026-12-07T07:00:01'));
}

const count = async (page: Page) =>
  Number(await page.getByTestId('rep-count').getAttribute('data-count'));

const DEMOS = [
  { demo: 'lunges', exercise: 'lunges', name: 'Výpady', saved: /Výpady\s+\d+ výpad/ },
  { demo: 'jacks', exercise: 'jumpingJacks', name: 'Panáky', saved: /Panáky\s+\d+ panák/ },
  { demo: 'highKnees', exercise: 'highKnees', name: 'Vysoká kolena',
    saved: /Vysoká kolena\s+\d+ kole?n/ },
  { demo: 'plank', exercise: 'plank', name: 'Plank', saved: /Plank\s+\d+ sekund/ },
] as const;

for (const d of DEMOS) {
  test(`automatic mode recognises ${d.exercise}, charts it live and saves it`, async ({
    page,
  }) => {
    await page.clock.install();
    await page.goto(`${APP}#/trenink?mode=auto&src=demo&demo=${d.demo}`);
    await page.clock.runFor(1000);
    await expect(page.getByTestId('model-status')).toHaveAttribute('data-state', 'ready');
    await page.clock.runFor(9000);
    await expect(page.getByTestId('detected-exercise'))
      .toHaveAttribute('data-exercise', d.exercise);
    await expect(page.getByTestId('current-exercise')).toHaveText(d.name);
    expect(await count(page)).toBeGreaterThanOrEqual(2);
    // The live chart of this exercise, fed from the coach's own snapshot.
    const live = page.getByTestId('exercise-live');
    await expect(live).toBeVisible();
    await expect(live).toHaveAttribute('data-exercise', d.exercise);
    await expect(live).toContainText(`Průběh: ${d.name}`);
    await expect.poll(async () => Number(await live.getAttribute('data-samples')))
      .toBeGreaterThan(5);
    await expect(live.locator('[data-chart="exercise-live"] canvas').first()).toBeVisible();
    await page.getByTestId('stop').click();
    await expect(page.getByTestId('auto-saved-item')).toHaveCount(1);
    await expect(page.getByTestId('auto-saved-item')).toContainText(d.saved);
    await expect(live).toBeHidden();
  });
}

test('lunge, jack and plank faults are shown in Czech while they happen', async ({ page }) => {
  await page.clock.install();
  await page.goto(`${APP}#/trenink?mode=auto&src=demo&demo=legFaults`);
  await page.clock.runFor(6000);
  await expect(page.getByTestId('detected-exercise')).toHaveAttribute('data-exercise', 'lunges');
  await expect(page.locator('[data-testid="form-alert"][data-fault="kneeForward"]').first())
    .toContainText('Koleno');
  // Two whole jacks open the set at 14.2 s; from 16.2 s each low-armed one raises the alert.
  await page.clock.runFor(13000);
  await expect(page.locator('[data-testid="form-alert"][data-fault="armsLow"]').first())
    .toBeVisible();
});

test('a single set of lunges counts the camera\'s reps into the set', async ({ page }) => {
  await freeze(page);
  await page.goto(`${APP}#/trenink?mode=single&ex=lunges&src=demo&demo=lunges`);
  await expect(page.getByTestId('stage-title')).toHaveText('Cvik');
  await page.clock.runFor(5000 + 15000);
  expect(await count(page)).toBeGreaterThanOrEqual(3);
  // The clock leads a timed set; the counted reps stand under it.
  await expect(page.getByTestId('stage')).toContainText(/Napočítáno \d+ výpad/);
  await expect(page.getByTestId('exercise-live')).toHaveAttribute('data-exercise', 'lunges');
  await page.getByTestId('end').click();
  await page.getByTestId('end').click();
  await expect(page.getByTestId('final-table')).toContainText('Výpady');
  expect(Number(await page.getByTestId('total-reps').textContent())).toBeGreaterThanOrEqual(3);
  // The diary counts lunges as lunges, not as push-ups.
  // A single set is saved by hand; only then is there an entry to open.
  await page.getByTestId('save').click();
  await page.getByTestId('open-entry').click();
  await expect(page.getByTestId('session-block')).toContainText(/\d+ výpad/);
  await expect(page.getByTestId('session-block')).not.toContainText('kliků');
});

test('a single plank set holds for its seconds', async ({ page }) => {
  await freeze(page);
  await page.goto(`${APP}#/trenink?mode=single&ex=plank&src=demo&demo=plank`);
  await page.clock.runFor(5000 + 10000);
  await expect(page.getByTestId('current-exercise')).toContainText('Plank');
  expect(await count(page)).toBeGreaterThanOrEqual(5);
  await expect(page.getByTestId('stage')).toContainText(/Napočítáno \d+ sekund/);
  await expect(page.getByTestId('exercise-live')).toHaveAttribute('data-exercise', 'plank');
  await page.getByTestId('end').click();
  await page.getByTestId('end').click();
  await expect(page.getByTestId('final-table')).toContainText('Plank');
  await expect(page.getByTestId('final-table')).toContainText(/Nejdelší výdrž \(s\) \d+/);
});

test('the guide list shows every exercise of the table as a whole-card link', async ({
  page,
}) => {
  await page.goto(`${APP}#/navody`);
  await expect(page.getByTestId('guide-list').locator('a')).toHaveCount(EXERCISES.length);
  for (const ex of EXERCISES) {
    await expect(page.getByTestId(`guide-card-${ex}`)).toHaveAttribute('href',
      new RegExp(`ex=${ex}`));
  }
  await page.getByTestId('guide-card-plank').click();
  await expect(page.getByTestId('guide')).toHaveAttribute('data-exercise', 'plank');
});

const GUIDE_FAULTS = {
  lunges: ['lungeShallow', 'kneeForward', 'kneeValgus', 'torsoLean'],
  jumpingJacks: ['armsLow', 'feetNarrow'],
  highKnees: ['kneesLow', 'leanBack'],
  plank: ['plankSag', 'plankPike'],
} as const;

for (const [ex, faults] of Object.entries(GUIDE_FAULTS)) {
  test(`the ${ex} guide is written out in full, with its faults and folds`, async ({ page }) => {
    await page.goto(`${APP}#/navody?ex=${ex}`);
    await expect(page.getByTestId('guide')).toHaveAttribute('data-exercise', ex);
    await expect(page.getByTestId('guide-purpose')).toContainText('Co posiluje');
    for (const f of faults) await expect(page.getByTestId(`fault-${f}`)).toBeVisible();
    // Reliability, variations and safety fold away and open on a tap.
    for (const id of ['reliability', 'variations', 'safety']) {
      const fold = page.getByTestId(`guide-${id}`);
      await expect(fold).not.toHaveAttribute('open', '');
      await fold.locator('summary').click();
      await expect(fold).toHaveAttribute('open', '');
      await expect(fold.locator('li').first()).toBeVisible();
    }
    await expect(page.getByTestId('guide-demo')).toHaveAttribute('href', /src=demo/);
    await expectUsable(page);
  });
}

test('the lunge guide quotes the analyser\'s knee thresholds', async ({ page }) => {
  await page.goto(`${APP}#/navody?ex=lunges`);
  await expect(page.locator('[data-testid="threshold"][data-name="LUNGE_DOWN"]').first())
    .toHaveText(`${LUNGE_DOWN}°`);
  await expect(page.locator('[data-testid="threshold"][data-name="LUNGE_UP"]').first())
    .toHaveText(`${LUNGE_UP}°`);
  await page.goto(`${APP}#/navody?ex=plank`);
  await expect(page.locator('[data-testid="threshold"][data-name="PLANK_LINE"]').first())
    .toHaveText(`${PLANK_LINE}°`);
});

test('the whole-body plan writes its timed sets in Czech', async ({ page }) => {
  await page.goto(`${APP}#/plany?plan=cele-telo`);
  await expect(page.getByTestId('plan-detail')).toHaveAttribute('data-plan', 'cele-telo');
  const steps = page.getByTestId('plan-day').first().getByTestId('plan-step');
  await expect(steps.nth(0)).toContainText('2 série po 30 s · pauza 20 s');
  await expect(steps.nth(2)).toContainText('2 série po 20 s výdrž · pauza 30 s');
  await expect(page.getByTestId('plan-camera').first()).toHaveAttribute('data-camera', 'room');
});

test('the timed sets of the new exercises are set up and validated', async ({ page }) => {
  await page.goto(`${APP}#/nastaveni`);
  await page.getByTestId('f-luSets').fill('4');
  await page.getByTestId('f-jjWork').fill('50');
  await page.getByTestId('f-hkWork').fill('25');
  await page.getByTestId('f-plRest').fill('45');
  await page.getByTestId('save-settings').click();
  await expect(page.getByTestId('toast')).toContainText('Nastavení uloženo');
  await page.reload();
  await expect(page.getByTestId('f-luSets')).toHaveValue('4');
  await expect(page.getByTestId('f-jjWork')).toHaveValue('50');
  await expect(page.getByTestId('f-hkWork')).toHaveValue('25');
  await expect(page.getByTestId('f-plRest')).toHaveValue('45');
  await page.getByTestId('f-luSets').fill('0');
  await page.getByTestId('save-settings').click();
  await expect(page.getByTestId('settings-error')).toContainText('Výpady, série');
});

test('the analyses show each new exercise: its trend and its bests', async ({ page }) => {
  for (const [ex, metric] of [['lunges', 'volume'], ['jumpingJacks', 'tempo'],
    ['highKnees', 'tempo'], ['plank', 'work']] as const) {
    await page.goto(`${APP}#/analyza?demo=1&ex=${ex}&metric=${metric}`);
    await expect(page.getByTestId('filter-ex')).toHaveValue(ex);
    await expect(page.getByTestId('chart-trend')).toBeVisible();
    await expect(page.getByTestId(`bests-${ex}`).getByTestId('best').first()).toBeVisible();
  }
});

test('the camera hint says which exercises need the whole body', async ({ page }) => {
  await page.goto(`${APP}#/trenink?mode=auto`);
  await expect(page.getByTestId('stage')).toContainText('Celé tělo potřebují:');
  await expect(page.getByTestId('stage')).toContainText('výpady');
});

test.describe('at 320 px', () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test('the new guides and the training stage fit a small phone', async ({ page }) => {
    for (const ex of Object.keys(GUIDE_FAULTS)) {
      await page.goto(`${APP}#/navody?ex=${ex}`);
      await expect(page.getByTestId('guide')).toBeVisible();
      await expectUsable(page);
    }
    await page.clock.install();
    await page.goto(`${APP}#/trenink?mode=auto&src=demo&demo=jacks`);
    await page.clock.runFor(10000);
    await expect(page.getByTestId('exercise-live')).toBeVisible();
    const width = await page.evaluate(() => document.documentElement.clientWidth);
    const scroll = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scroll).toBeLessThanOrEqual(width);
  });
});
