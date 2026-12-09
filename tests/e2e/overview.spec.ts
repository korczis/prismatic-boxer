import { readFileSync } from 'node:fs';
import { EXERCISE_NAME } from '../../src/ui/labels';
import { EXERCISES } from '../../src/vision/types';
import { expect, test } from './fixtures';

const APP = 'app/';
/** The plans of the catalogue the app is built from. */
const PLAN_COUNT = (JSON.parse(readFileSync(new URL('../../src/workout/plans.json',
  import.meta.url), 'utf8')) as { plans: unknown[] }).plans.length;

/** A valid journal record for today, with totals derived the way the journal derives them. */
function seedSession(id: string, day: string) {
  return {
    id,
    startedAt: `${day}T08:30:00.000Z`,
    day,
    source: 'routine',
    blocks: [
      { exercise: 'pushups', sets: 2, workMs: null, restMs: 45000, reps: 20 },
      { exercise: 'shadowbox', sets: 3, workMs: 360000, restMs: 120000, reps: null,
        detail: { straight: 30, hook: 10, uppercut: 5, left: 22, right: 23 } },
    ],
    totals: { workMs: 360000, restMs: 165000, reps: 20, sets: 5, workIncomplete: true },
    hash: 'seed',
  };
}

const today = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

test('an empty diary offers the camera, the routine and the demo', async ({ page }) => {
  await page.goto(APP);
  await expect(page.getByTestId('hero')).toBeVisible();
  for (const id of ['start-camera', 'start-routine', 'start-demo']) {
    await expect(page.getByTestId(id)).toBeVisible();
  }
  await expect(page.getByTestId('no-entries')).toBeVisible();
  // Two lines on the screen, two words to a screen reader; the lead names every exercise.
  await expect(page.getByRole('heading', { level: 1, name: 'Tréninkový deník.' })).toBeVisible();
  for (const ex of EXERCISES) {
    await expect(page.getByTestId('hero-lead')).toContainText(new RegExp(EXERCISE_NAME[ex], 'i'));
  }
  await expect(page.getByTestId('goal-done')).toHaveText('0');
  await expect(page.getByTestId('draft-card')).toHaveCount(0);
  await expect(page.getByTestId('brand')).toHaveAttribute('href', '../');
  await expect(page.locator('img[alt*="portrét"]')).toHaveJSProperty('complete', true);
  const quick = page.getByTestId('quick-pushups');
  await expect(quick).toContainText('Kliky');
  await expect(quick).toContainText('12 + 8 kliků');
});

test('the week, the goal and the latest entries come from the journal', async ({ page }) => {
  const day = today();
  await page.addInitScript((s) => {
    if (!localStorage.getItem('boxer.journal.v1')) {
      localStorage.setItem('boxer.journal.v1', JSON.stringify({
        version: 1, sessions: [s], goal: { daysPerWeek: 2 },
        settings: undefined, routines: [],
      }));
    }
  }, seedSession('seed-1', day));
  await page.goto(APP);
  await expect(page.getByTestId('goal-done')).toHaveText('1');
  await expect(page.getByTestId(`day-${day}`)).toHaveAttribute('data-trained', 'true');
  await expect(page.getByTestId('stat-trainings')).toHaveText('1');
  await expect(page.getByTestId('stat-reps')).toHaveText('20');
  await expect(page.getByTestId('stat-punches')).toHaveText('45');
  await expect(page.getByTestId('stat-work')).toHaveText('6 min');
  await expect(page.getByTestId('recent-entry')).toHaveCount(1);
  await page.getByTestId('recent-entry').click();
  await expect(page.getByTestId('session-card')).toHaveAttribute('data-id', 'seed-1');
});

test('the theme cycles dark, light, Růžová, system and survives a reload', async ({ page }) => {
  await page.goto(APP);
  const html = page.locator('html');
  await expect(html).toHaveClass(/dark/);
  await page.getByTestId('theme-toggle').click();
  await expect(html).not.toHaveClass(/dark/);
  await page.reload();
  await expect(html).not.toHaveClass(/dark/);
  await expect(html).toHaveAttribute('data-theme', 'light');
  await page.getByTestId('theme-toggle').click();
  await expect(html).toHaveAttribute('data-theme', 'ruzova');
  await expect(page.getByTestId('theme-toggle')).toHaveAttribute('title', /růžová/);
  await page.reload();
  await expect(html).toHaveAttribute('data-theme', 'ruzova');
  await page.getByTestId('theme-toggle').click();
  expect(await page.evaluate(() => localStorage.getItem('color-theme'))).toBe('system');
  await page.getByTestId('theme-toggle').click();
  await expect(html).toHaveClass(/dark/);
});

test('every place is one tap away', async ({ page, isMobile }) => {
  await page.goto(APP);
  const nav = (id: string) => page.getByTestId(`${isMobile ? 'tab' : 'side'}-${id}`);
  await nav('historie').click();
  await expect(page.locator('h1')).toHaveText('Historie');
  // Settings are in the bar's sheet on a phone.
  if (isMobile) await page.getByTestId('tab-more').click();
  await page.getByTestId(`${isMobile ? 'more' : 'side'}-nastaveni`).click();
  await expect(page.getByTestId('settings-form')).toBeVisible();
  await nav('trenink').click();
  await expect(page.getByTestId('stage')).toHaveAttribute('data-mode', 'auto');
  await nav('home').click();
  await expect(page.getByTestId('hero')).toBeVisible();
  await expect(nav('home')).toHaveAttribute('aria-current', 'page');
  await expect(page.getByTestId('breadcrumb')).toContainText('Aplikace');
});

test('on a phone the Pro sidebar opens as a drawer from the menu', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(APP);
  const side = page.locator('#sidebar');
  await expect(side).not.toBeInViewport();
  await page.getByTestId('menu').click();
  await expect(side).toBeInViewport();
  await page.getByTestId('side-historie').click();
  await expect(page.getByTestId('breadcrumb')).toContainText('Historie');
  await expect(side).not.toBeInViewport();
});

test('controls used in training are at least 48 by 48 at 360 px', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.clock.install();
  await page.goto(`${APP}#/trenink?mode=single&ex=pushups`);
  await page.clock.runFor(5200);
  await expect(page.getByTestId('add-rep')).toBeVisible();
  for (const id of ['add-rep', 'remove-rep', 'confirm', 'pause', 'end', 'mute', 'fullscreen']) {
    const box = await page.getByTestId(id).boundingBox();
    expect(box, id).not.toBeNull();
    expect(box!.width, `${id} width`).toBeGreaterThanOrEqual(48);
    expect(box!.height, `${id} height`).toBeGreaterThanOrEqual(48);
  }
  // Ending is away from +1: not in the same row, and it needs a second tap.
  const end = (await page.getByTestId('end').boundingBox())!;
  const rep = (await page.getByTestId('add-rep').boundingBox())!;
  expect(Math.abs(end.y - rep.y)).toBeGreaterThan(100);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(overflow).toBeLessThanOrEqual(360);
});

test('with no plan, the overview suggests three to begin with, each one tap away', async ({
  page,
}) => {
  await page.goto(APP);
  const picks = page.getByTestId('overview-suggest');
  await expect(picks).toHaveCount(3);
  expect(await picks.evaluateAll((els) => els.map((e) => e.getAttribute('data-plan'))))
    .toEqual(['zacatecnik', 'ranni-rozcvicka', 'prestavka-u-stolu']);
  await expect(page.getByTestId('overview-plan')).toContainText(
    `${PLAN_COUNT} plánů na výběr`);
  await picks.nth(1).click();
  await expect(page.getByTestId('plan-detail')).toHaveAttribute('data-plan', 'ranni-rozcvicka');
});

test('with a plan under way, the overview leads with the next training and starts it', async ({
  page,
}) => {
  const day = today();
  // One record of the desk-break plan's first day: the plan is the person's, day 2 is next.
  await page.addInitScript((j) => localStorage.setItem('boxer.journal.v1', j), JSON.stringify({
    version: 1, goal: { daysPerWeek: 3 }, routines: [], sessions: [{
      id: 'plan-1', startedAt: `${day}T08:30:00.000Z`, day, source: 'routine', hash: 'seed',
      routineId: 'plan:prestavka-u-stolu:1',
      blocks: [
        { exercise: 'armCircles', sets: 1, workMs: 90000, restMs: 15000, reps: null },
        { exercise: 'shadowbox', sets: 1, workMs: 60000, restMs: 0, reps: null },
      ],
      totals: { workMs: 150000, restMs: 15000, reps: 0, sets: 2, workIncomplete: false },
    }],
  }));
  await page.goto(APP);
  const next = page.getByTestId('overview-next');
  await expect(next).toHaveAttribute('data-day', '2');
  await expect(page.getByTestId('overview-next-focus'))
    .toHaveText('Dnes: Lehké údery bez napětí: uvolnit krk a ramena po sezení.');
  await expect(page.getByTestId('overview-next-step')).toHaveCount(2);
  await page.getByTestId('overview-plan-start').click();
  await expect(page.getByTestId('stage-title')).toHaveText('Přestávka u stolu · trénink 2');
});
