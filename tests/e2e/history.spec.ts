import type { Page } from '@playwright/test';
import { translate } from '../../src/i18n/t';
import { HISTORY_WEEKS } from '../../src/ui/stats';
import { expect, test } from './fixtures';

const APP = 'app/';

const dayOf = (d: Date) => {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

function session(id: string, day: string) {
  return {
    id,
    startedAt: new Date(`${day}T09:15:00`).toISOString(),
    day,
    source: 'camera',
    blocks: [
      { exercise: 'shadowbox', sets: 1, workMs: 95000, restMs: 0, reps: null,
        detail: { straight: 12, hook: 4, uppercut: 3, left: 10, right: 9 },
        faults: { guardDown: 2 } },
      { exercise: 'pushups', sets: 1, workMs: null, restMs: 0, reps: 9,
        faults: { hipsSag: 1 } },
    ],
    totals: { workMs: 95000, restMs: 0, reps: 9, sets: 2, workIncomplete: true },
    hash: 'seed',
  };
}

async function seed(page: Page, sessions: unknown[]) {
  await page.addInitScript((s) => {
    if (!localStorage.getItem('boxer.journal.v1')) {
      localStorage.setItem('boxer.journal.v1', JSON.stringify({
        version: 1, sessions: s, goal: { daysPerWeek: 3 }, routines: [],
      }));
    }
  }, sessions);
}

const today = dayOf(new Date());

test('a day on the calendar opens its trainings, a training opens its detail', async ({ page }) => {
  await seed(page, [session('h-1', today)]);
  await page.goto(`${APP}#/historie`);
  const cal = page.getByTestId('chart-calendar');
  await expect(cal.locator('canvas').first()).toBeVisible();
  await expect(page.locator('#app')).toHaveAttribute('data-charts', '2');
  // A cell of the last week column opens a day of this week (the drill is the app's own).
  const box = (await cal.boundingBox())!;
  const cellW = (box.width - 40) / HISTORY_WEEKS;
  await page.mouse.click(box.x + 30 + 5.5 * cellW, box.y + 30 + 3.5 * 28);
  const monday = new Date();
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  const opened = await page.getByTestId('day-card').getAttribute('data-day');
  expect(opened! >= dayOf(monday)).toBe(true);
  await page.goto(`${APP}#/historie?day=${today}`);
  await expect(page.getByTestId('day-card')).toHaveAttribute('data-day', today);
  await page.getByTestId('open-session').click();
  const card = page.getByTestId('session-card');
  await expect(card).toHaveAttribute('data-id', 'h-1');
  await expect(card).toContainText('Přímé 12');
  await expect(card).toContainText('Kryt nahoru — ruce k bradě: 2×');
  await expect(card).toContainText('kliky neměřeny');
  await expect(page.getByTestId('session-block')).toHaveCount(2);
});

test('a week bar opens that week', async ({ page }) => {
  await seed(page, [session('h-2', today)]);
  await page.goto(`${APP}#/historie`);
  const bars = page.getByTestId('chart-weekly');
  await expect(bars.locator('canvas').first()).toBeVisible();
  await expect(page.locator('#app')).toHaveAttribute('data-charts', '2');
  // Centred in the viewport, clear of the phone's bottom navigation.
  await bars.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const b = (await bars.boundingBox())!;
  const last = (HISTORY_WEEKS - 0.5) / HISTORY_WEEKS;
  await page.mouse.click(b.x + 30 + last * (b.width - 40), b.y + b.height * 0.6);
  await expect(page.getByTestId('day-card')).toBeVisible();
  const monday = new Date();
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  await expect(page.getByTestId('day-card')).toHaveAttribute('data-day', dayOf(monday));
});

test('the charts name the weeks they cover from the number they draw', async ({ page }) => {
  await seed(page, [session('h-3', today)]);
  const words = { weeks: HISTORY_WEEKS };
  // The view is Czech until it is extracted (plan issue I061), on the English page too, where
  // it says so; its titles are written from HISTORY_WEEKS, never typed.
  for (const prefix of ['', 'en/']) {
    await page.goto(`${prefix}${APP}#/historie`);
    await expect(page.locator('[data-frame="calendar"] h2'))
      .toHaveText(translate('history.calendar.title', words, 'cs'));
    await expect(page.getByTestId('chart-calendar'))
      .toHaveAttribute('aria-label', translate('history.calendar.label', words, 'cs'));
    await expect(page.getByTestId('chart-weekly'))
      .toHaveAttribute('aria-label', translate('history.weekly.label', words, 'cs'));
  }
  await expect(page.locator('#app')).toHaveAttribute('lang', 'cs');
});

test('deleting needs a second tap and can be undone', async ({ page }) => {
  await seed(page, [session('h-3', today)]);
  await page.goto(`${APP}#/historie?day=${today}&session=h-3`);
  const del = page.getByTestId('delete-session');
  await del.click();
  await expect(del).toHaveAttribute('data-armed', 'true');
  await expect(page.getByTestId('session-card')).toBeVisible();
  await del.click();
  await expect(page.getByTestId('day-empty')).toBeVisible();
  await page.getByTestId('toast-action').click();
  await expect(page.getByTestId('session-card')).toHaveAttribute('data-id', 'h-3');
});

test('a chart maximises to the viewport and Escape restores it', async ({ page }) => {
  await page.goto(`${APP}#/historie`);
  await expect(page.getByTestId('history-empty')).toBeVisible();
  await page.getByTestId('max-calendar').click();
  await expect(page.locator('[data-frame="calendar"]')).toHaveClass(/viz-max/);
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-frame="calendar"]')).not.toHaveClass(/viz-max/);
  await expect(page.getByTestId('max-calendar')).toBeFocused();
  await page.getByTestId('max-weekly').click();
  await page.getByTestId('max-weekly').click();
  await expect(page.locator('[data-frame="weekly"]')).not.toHaveClass(/viz-max/);
  await page.keyboard.press('Escape');
});

test('the diary is exported and imported as JSON', async ({ page }) => {
  await seed(page, [session('h-4', today)]);
  await page.goto(`${APP}#/historie`);
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('export').click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^prismatic-boxer-\d{4}-\d{2}-\d{2}\.json$/);
  const other = session('h-5', today);
  await page.getByTestId('import').setInputFiles({
    name: 'zaloha.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ version: 1, sessions: [other] })),
  });
  await expect(page.getByTestId('toast').last()).toContainText('Nahráno: 1 nových');
  await page.getByTestId('import').setInputFiles({
    name: 'rozbita.json',
    mimeType: 'application/json',
    buffer: Buffer.from('not json'),
  });
  await expect(page.getByTestId('toast').last()).toContainText('Zálohu nejde nahrát');
  await page.goto(`${APP}#/historie?day=${today}`);
  await expect(page.getByTestId('open-session')).toHaveCount(2);
});

test('the charts follow the theme', async ({ page }) => {
  await seed(page, [session('h-6', today)]);
  await page.goto(`${APP}#/historie`);
  await expect(page.locator('#app')).toHaveAttribute('data-charts', '2');
  await page.getByTestId('theme-toggle').click();
  await expect(page.locator('#app')).toHaveAttribute('data-charts', '2');
  await expect(page.locator('html')).not.toHaveClass(/dark/);
});
