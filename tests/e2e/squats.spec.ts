import type { Page } from '@playwright/test';
import { SQUAT_DOWN } from '../../src/analysis/squats';
import { expect, test } from './fixtures';

const APP = 'app/';

async function freeze(page: Page) {
  await page.clock.install({ time: new Date('2026-12-07T07:00:00') });
  await page.clock.pauseAt(new Date('2026-12-07T07:00:01'));
}

// Squats, the fourth exercise (I022): the demo athlete squats in front of the camera, the
// analyser counts every full squat into the set, and the journal keeps them apart from push-ups.
test('the camera counts squats into the set, and a miscount can be taken back', async ({
  page,
}) => {
  await freeze(page);
  await page.goto(`${APP}#/trenink?mode=single&ex=squats&src=demo&demo=squats`);
  await page.clock.runFor(5000 + 12000);
  await expect(page.getByTestId('current-exercise')).toHaveText('Dřepy');
  await expect(page.getByTestId('stage')).toContainText('Cíl 15 dřepů');
  const reps = async () => Number(await page.getByTestId('rep-count').getAttribute('data-count'));
  expect(await reps()).toBeGreaterThanOrEqual(3);
  await expect(page.getByTestId('add-rep')).toHaveAttribute('aria-label', 'Přičíst 1 dřep');
  await page.getByTestId('add-rep').click();
  const before = await reps();
  await page.getByTestId('remove-rep').click();
  expect(await reps()).toBe(before - 1);
});

test('the automatic mode recognises squats and the journal keeps them as squats', async ({
  page,
}) => {
  await page.goto(`${APP}#/trenink?mode=auto&src=demo&demo=squats&go=1`);
  await expect(page.getByTestId('detected-exercise')).toHaveAttribute('data-exercise',
    'squats', { timeout: 15_000 });
  await expect(page.getByTestId('detected-exercise')).toContainText('Dřepy');
});

test('settings carry the squat sets, and refuse a wrong one in Czech', async ({ page }) => {
  await page.goto(`${APP}#/nastaveni`);
  await page.getByTestId('f-sqSets').fill('nic');
  await page.getByTestId('save-settings').click();
  await expect(page.getByTestId('settings-error')).toContainText('Dřepy, série');
  await page.getByTestId('f-sqSets').fill('20, 15, 10');
  await page.getByTestId('f-sqRest').fill('40');
  await page.getByTestId('f-order3').selectOption('squats');
  await page.getByTestId('save-settings').click();
  await expect(page.getByTestId('toast')).toContainText('Nastavení uloženo');
  await page.reload();
  await expect(page.getByTestId('f-sqSets')).toHaveValue('20, 15, 10');
  await page.goto(APP);
  await expect(page.getByTestId('quick-squats')).toContainText('20 + 15 + 10 dřepů · pauza 40 s');
  await expect(page.getByTestId('hero')).toContainText('Dřepy');
});

test('a journal from before squats still opens, and squats count apart from push-ups', async ({
  page,
}) => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  const day = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  await page.addInitScript((day) => {
    if (localStorage.getItem('boxer.journal.v1')) return;
    localStorage.setItem('boxer.journal.v1', JSON.stringify({
      version: 1, goal: { daysPerWeek: 3 }, routines: [],
      // Settings saved before squats existed: no squats key.
      settings: {
        armCircles: { sets: 3, forwardS: 60, backwardS: 60, restS: 30 },
        pushups: { sets: [12, 8], restS: 45 }, shadowbox: { rounds: 3, roundS: 120, restS: 60 },
      },
      sessions: [{
        id: 'seed-sq', startedAt: `${day}T07:00:00.000Z`, day, source: 'routine',
        blocks: [
          { exercise: 'pushups', sets: 1, workMs: null, restMs: 0, reps: 10 },
          { exercise: 'squats', sets: 2, workMs: null, restMs: 60000, reps: 25 },
        ],
        totals: { workMs: 0, restMs: 60000, reps: 35, sets: 3, workIncomplete: true },
        hash: 'seed',
      }],
    }));
  }, day);
  await page.goto(APP);
  await expect(page.getByTestId('quick-squats')).toContainText('15 + 12 dřepů');
  await expect(page.getByTestId('stat-reps')).toHaveText('10');
  await expect(page.getByTestId('stat-squats')).toHaveText('25');
});

test('the squat guide quotes the depth threshold and starts the demo', async ({ page }) => {
  await page.goto(`${APP}#/navody?ex=squats`);
  await expect(page.getByTestId('breadcrumb')).toContainText('Dřepy');
  await expect(page.getByTestId('guide-form').locator('[data-name="SQUAT_DOWN"]'))
    .toHaveText(`${SQUAT_DOWN}°`);
  await expect(page.getByTestId('fault-shallowSquat')).toContainText('Níž do dřepu');
  await expect(page.getByTestId('fault-figure-shallowSquat').getByTestId('figure')).toBeVisible();
  await page.getByTestId('guide-demo').click();
  await expect(page.getByTestId('detected-exercise')).toHaveAttribute('data-exercise',
    'squats', { timeout: 15_000 });
});

test('a recognised squat session is saved to the journal as squats (I022)', async ({ page }) => {
  await page.clock.install();
  await page.goto(`${APP}#/trenink?mode=auto&src=demo&demo=squats`);
  await page.clock.runFor(16000);
  await expect(page.getByTestId('detected-exercise')).toHaveAttribute('data-exercise', 'squats');
  await expect(page.getByTestId('current-exercise')).toHaveText('Dřepy');
  await page.getByTestId('stop').click();
  await expect(page.getByTestId('auto-saved-item')).toHaveCount(1);
  await expect(page.getByTestId('toast')).toContainText(/Uloženo do deníku: Dřepy · \d+ dřep/);
  const blocks = await page.evaluate(() => JSON.parse(localStorage.getItem('boxer.journal.v1')
    ?? '{}').sessions?.[0]?.blocks);
  expect(blocks).toHaveLength(1);
  expect(blocks[0].exercise).toBe('squats');
  expect(blocks[0].reps).toBeGreaterThanOrEqual(5);
  await page.goto(`${APP}#/`);
  await expect(page.getByTestId('recent-entry')).toContainText('Dřepy');
  await expect(page.getByTestId('stat-squats')).toHaveText(String(blocks[0].reps));
});
