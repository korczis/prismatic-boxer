import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expectUsable, unfold, WIDTHS } from './a11y';
import { expect, test } from './fixtures';

const APP = 'app/';
const S = 1000;
/** The plan catalogue the app is built from. */
const catalogue = JSON.parse(readFileSync(new URL('../../src/workout/plans.json',
  import.meta.url), 'utf8')) as { plans: Array<{ id: string; name: string;
  days: Array<{ focus: string; steps: Array<{ exercise: string }> }> }> };

async function freeze(page: Page) {
  await page.clock.install({ time: new Date('2026-12-07T07:00:00') });
  await page.clock.pauseAt(new Date('2026-12-07T07:00:01'));
}

const sessions = (page: Page) => page.evaluate(() =>
  (JSON.parse(localStorage.getItem('boxer.journal.v1') ?? '{}').sessions ?? []) as Array<{
    routineId?: string; source: string; blocks: Array<{ exercise: string; sets: number }>;
  }>);

test('every plan of the catalogue is listed with its derived camera and progress', async ({
  page,
}) => {
  await page.goto(`${APP}#/plany`);
  await expect(page.getByTestId('breadcrumb')).toContainText('Plány');
  const cards = page.getByTestId('plan-list').locator('article');
  await expect(cards).toHaveCount(catalogue.plans.length);
  for (const p of catalogue.plans) {
    const card = page.getByTestId(`plan-card-${p.id}`);
    await expect(card).toContainText(p.name);
    // The arms and the boxing fit a desk's camera; everything else needs the whole body in view.
    const desk = p.days.every((d) => d.steps.every((s) => ['armCircles', 'shadowbox']
      .includes(s.exercise)));
    await expect(card.getByTestId('plan-camera')).toHaveAttribute('data-camera',
      desk ? 'desk' : 'room');
    await expect(card.getByTestId('plan-met')).toHaveAttribute('data-met', '0');
  }
  // Czech after "z": "0 z 3 tréninků", "0 z 2 tréninků".
  await expect(page.getByTestId('plan-card-zacatecnik')).toContainText('0 z 3 tréninků');
  await page.getByTestId('plan-open-zacatecnik').click();
  await expect(page.getByTestId('plan-detail')).toHaveAttribute('data-plan', 'zacatecnik');
  const days = page.getByTestId('plan-day');
  await expect(days).toHaveCount(3);
  await expect(days.first()).toHaveAttribute('data-status', 'todo');
  // Every day says what to concentrate on, in the catalogue's own words.
  const plan = catalogue.plans.find((p) => p.id === 'zacatecnik')!;
  for (const [i, d] of plan.days.entries()) {
    await expect(days.nth(i).getByTestId('plan-day-focus')).toHaveText(`Dnes: ${d.focus}`);
  }
  await expect(days.first().getByTestId('plan-step').nth(1)).toContainText('5 + 5 kliků');
  await expect(days.first().getByTestId('plan-step').first()).toContainText('2 série');
  await expect(days.first().getByTestId('plan-step').last()).toContainText('2 kola po 1:00');
  // An exercise of a plan leads to its guide.
  await days.first().getByRole('link', { name: 'Kliky' }).click();
  await expect(page.getByTestId('guide')).toHaveAttribute('data-exercise', 'pushups');
});

test('a plan with squats shows their sets and total, and starts as a guided routine', async ({
  page,
}) => {
  await page.goto(`${APP}#/plany?plan=silne-nohy`);
  const day = page.getByTestId('plan-day').first();
  await expect(day.getByTestId('plan-step').nth(1)).toContainText('10 + 10 dřepů');
  await expect(day).toContainText('20 dřepů');
  await unfold(page, 'plan');
  await page.getByTestId('explain-plan-example').locator('summary').click();
  await page.getByTestId('explain-plan-run').click();
  await expect(page.getByTestId('stage')).toHaveAttribute('data-mode', 'routine');
  await expect(page.getByTestId('stage')).toContainText('Panáky');
});

test('a plan day runs as a guided routine and its record moves the plan on', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await freeze(page);
  await page.goto(`${APP}#/plany?plan=prestavka-u-stolu`);
  await page.getByTestId('plan-day-start').first().click();
  await expect(page.getByTestId('stage-title')).toHaveText('Přestávka u stolu · trénink 1');
  await expect(page.getByTestId('current-exercise')).toHaveText('Točení rukama');
  // Countdown, 45 s forward, 45 s backward, then straight on (no wait at a desk): one round.
  await page.clock.runFor(5 * S + 45 * S);
  await expect(page.getByTestId('current-exercise')).toHaveText('Točení rukama dozadu');
  await page.clock.runFor(45 * S);
  await expect(page.getByTestId('current-exercise')).toHaveText('Shadowboxing');
  await page.clock.runFor(60 * S + S);
  await expect(page.getByTestId('final')).toBeVisible();
  await expect(page.getByTestId('total-work')).toHaveAttribute('data-ms', '150000');
  await page.getByTestId('save').click();
  await expect(page.getByTestId('saved-ok')).toBeVisible();
  const saved = await sessions(page);
  expect(saved).toHaveLength(1);
  expect(saved[0]).toMatchObject({ source: 'routine', routineId: 'plan:prestavka-u-stolu:1' });
  // A reload of the saved screen still offers the way back to the plan.
  await page.reload();
  await page.getByTestId('back-to-plan').click();
  const days = page.getByTestId('plan-day');
  await expect(days.first()).toHaveAttribute('data-status', 'met');
  await expect(days.first().getByTestId('plan-result').first()).toContainText('1/1 série');
  await expect(days.first().getByTestId('plan-record')).toBeVisible();
  await expect(days.nth(1)).toHaveAttribute('data-status', 'todo');
  await expect(page.getByTestId('plan-met')).toHaveAttribute('data-met', '1');
  // The overview follows the plan read from the journal.
  await page.goto(APP);
  await expect(page.getByTestId('overview-plan')).toHaveAttribute('data-plan',
    'prestavka-u-stolu');
  await expect(page.getByTestId('overview-plans')).toHaveText('Pokračovat: trénink 2');
});

test('a training cut short is recorded but does not meet the plan', async ({ page }) => {
  await freeze(page);
  await page.goto(`${APP}#/trenink?mode=routine&plan=prestavka-u-stolu&day=2`);
  await expect(page.getByTestId('stage-title')).toHaveText('Přestávka u stolu · trénink 2');
  await page.clock.runFor(5 * S + 10 * S);
  await page.getByTestId('end').click();
  await page.getByTestId('end').click();
  await page.getByTestId('save').click();
  await page.getByTestId('back-to-plan').click();
  await expect(page.getByTestId('plan-day').nth(1)).toHaveAttribute('data-status', 'short');
  await expect(page.getByTestId('plan-day').nth(1).getByTestId('plan-day-start'))
    .toContainText('Znovu');
});

test('a finished plan says so, and an unknown plan falls back to the list', async ({
  page,
}) => {
  await page.goto(APP);
  // Two met trainings of the desk break, as the journal holds them.
  await page.evaluate(() => {
    const block = (exercise: string, sets: number) =>
      ({ exercise, sets, workMs: 1000, restMs: 0, reps: null });
    const record = (n: number) => {
      const blocks = [block('armCircles', n), block('shadowbox', n)];
      return {
        id: `r${n}`, startedAt: `2026-12-0${n}T07:00:00.000Z`, day: `2026-12-0${n}`,
        source: 'routine', routineId: `plan:prestavka-u-stolu:${n}`, blocks,
        totals: { workMs: 2000, restMs: 0, reps: 0, sets: 2 * n, workIncomplete: false },
        hash: 'x',
      };
    };
    localStorage.setItem('boxer.journal.v1', JSON.stringify({ version: 1,
      sessions: [record(1), record(2)] }));
  });
  await page.goto(`${APP}#/plany`);
  await expect(page.getByTestId('plan-done-prestavka-u-stolu')).toBeVisible();
  await page.goto(`${APP}#/`);
  await expect(page.getByTestId('overview-plans')).toHaveText('Plán je hotový: otevřít');
  await page.goto(`${APP}#/plany?plan=no-such-plan`);
  await expect(page.getByTestId('plan-list')).toBeVisible();
  await page.goto(`${APP}#/trenink?mode=routine&plan=no-such-plan`);
  await expect(page.getByTestId('stage-title')).toHaveText('Sestava');
});

for (const w of WIDTHS) {
  test(`plans at ${w.name}: mobile first, Flowbite Pro, axe`, async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'the widths are set here, not by the project');
    await page.setViewportSize({ width: w.width, height: w.height });
    await page.goto(`${APP}#/plany`);
    await expect(page.getByTestId('plan-list')).toBeVisible();
    await expectUsable(page);
    await page.goto(`${APP}#/plany?plan=boxerska-kondice`);
    await expect(page.getByTestId('plan-days')).toBeVisible();
    await expectUsable(page);
    await page.goto(APP);
    await expect(page.getByTestId('overview-plan')).toBeVisible();
    await page.getByTestId('overview-plans').click();
    await expect(page.getByTestId('plan-list')).toBeVisible();
  });
}

test('the longest plan opens with its six days, each with its focus', async ({ page }) => {
  await page.goto(`${APP}#/plany?plan=kliky-zebricek`);
  await expect(page.getByTestId('plan-detail')).toHaveAttribute('data-plan', 'kliky-zebricek');
  await expect(page.getByTestId('plan-day')).toHaveCount(6);
  await expect(page.getByTestId('plan-day-focus')).toHaveCount(6);
  await expect(page.getByTestId('plan-day').first().getByTestId('plan-step').nth(1))
    .toContainText('4 + 5 + 6 + 7 kliků');
});
