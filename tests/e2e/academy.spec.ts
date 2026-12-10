import type { Page } from '@playwright/test';
import { expectUsable, onItsDevice, WIDTHS } from './a11y';
import { translate } from '../../src/i18n/t';
import { expect, test } from './fixtures';
import { unmarkedCzech } from './language';

const APP = 'app/';
const KEY = 'boxer.academy.v1';

/** One training of shadowboxing: straight punches, hooks, a 1-2 and a slip. */
const JOURNAL = JSON.stringify({
  version: 1, goal: { daysPerWeek: 3 }, routines: [],
  sessions: [{
    id: 'a-1', startedAt: '2026-12-01T08:30:00.000Z', day: '2026-12-01', source: 'camera',
    hash: 'seed',
    blocks: [{ exercise: 'shadowbox', sets: 1, workMs: 60000, restMs: 0, reps: null,
      detail: { straight: 12, hook: 3, '1-2': 2, slip: 1, graded: 15, formPoints: 15 * 81 } }],
    totals: { workMs: 60000, restMs: 0, reps: 0, sets: 1, workIncomplete: false },
  }],
});

const count = async (page: Page, testid: string) =>
  Number((await page.getByTestId(testid).first().innerText()).split(/\D+/)[0]);

for (const w of WIDTHS) {
  test.describe(`at ${w.name}`, () => {
    test.use({ viewport: { width: w.width, height: w.height } });

    test('the academy is usable', async ({ page, isMobile }) => {
      onItsDevice(isMobile, w.width);
      await page.goto(`${APP}#/akademie`);
      await expect(page.getByTestId('course').first()).toBeVisible();
      await expectUsable(page);
    });
  });
}

test('every course is a kind, every lesson leads to its page, the demo and the camera',
  async ({ page }) => {
    await page.goto(`${APP}#/akademie`);
    await expect(page.locator('h1')).toHaveText('Akademie');
    const courses = page.getByTestId('course');
    await expect(courses.first()).toHaveAttribute('data-course', 'exercise');
    expect(await courses.count()).toBeGreaterThan(2);
    const lessons = page.getByTestId('lesson');
    const all = await lessons.count();
    await expect(page.getByTestId('academy-count')).toContainText(`0 z ${all}`);
    await expect(page.getByTestId('academy-progress')).toHaveAttribute('aria-valuemax', `${all}`);

    const first = lessons.first();
    const id = await first.getAttribute('data-id');
    await first.getByTestId('lesson-understand').click();
    await expect(page.getByTestId('entity-page')).toHaveAttribute('data-id', id!);
    await page.goBack();
    await page.getByTestId('lesson').first().getByTestId('lesson-practise').click();
    await expect(page).toHaveURL(/#\/trenink\?mode=single&ex=/);
    await page.goBack();
    await page.locator('[data-testid="lesson-watch"]').first().click();
    await expect(page).toHaveURL(/#\/trenink\?.*src=demo/);
    await page.goBack();

    // A combination names the lessons to take first, and they come before it.
    const combo = page.locator('[data-testid="lesson"]:has([data-testid="lesson-after"])').first();
    const before = await combo.getByTestId('lesson-after').first().innerText();
    await expect(page.getByTestId('lesson').filter({ hasText: before }).first()).toBeVisible();
    await combo.getByTestId('lesson-after').first().click();
    await expect(page.getByTestId('entity-page')).toBeVisible();
    await page.goBack();

    await page.getByTestId('academy-next-go').click();
    await expect(page.getByTestId('entity-page')).toHaveAttribute('data-id', id!);
  });

test('a tick finishes a lesson on this device, and comes back off', async ({ page }) => {
  await page.goto(`${APP}#/akademie`);
  const lesson = page.getByTestId('lesson').first();
  const id = await lesson.getAttribute('data-id');
  await lesson.getByTestId('lesson-tick').check();
  await expect(page.getByTestId('academy-count')).toContainText(/^1 z /);
  await expect(page.locator(`[data-testid="lesson"][data-id="${id}"]`))
    .toHaveAttribute('data-done', 'ticked');
  await expect(page.locator(`[data-testid="lesson-tick"][data-id="${id}"]`)).toBeFocused();
  expect(await page.evaluate((k) => localStorage.getItem(k), KEY)).toContain(`/${id}`);
  // The next lesson moves on to one not done.
  await page.getByTestId('academy-next-go').click();
  await expect(page.getByTestId('entity-page')).not.toHaveAttribute('data-id', id!);
  await page.goBack();
  await page.reload();
  const again = page.locator(`[data-testid="lesson-tick"][data-id="${id}"]`);
  await expect(again).toBeChecked();
  await again.uncheck();
  await expect(page.getByTestId('academy-count')).toContainText(/^0 z /);
});

test('the journal finishes what it holds, without a tick', async ({ page }) => {
  await page.addInitScript((j) => localStorage.setItem('boxer.journal.v1', j), JOURNAL);
  await page.goto(`${APP}#/akademie`);
  const hook = page.locator('[data-testid="lesson"][data-id="hook"]');
  await expect(hook).toHaveAttribute('data-done', 'journal');
  await expect(hook.getByTestId('lesson-journal')).toHaveText('V deníku: 1 trénink');
  await expect(hook.getByTestId('lesson-tick')).toHaveCount(0);
  expect(await count(page, 'academy-count')).toBeGreaterThan(0);
});

test('one course at a time lives in the address, and an unknown one shows them all',
  async ({ page }) => {
    await page.goto(`${APP}#/akademie`);
    const chip = page.locator('nav [data-testid^="course-"]:not([data-testid="course-all"])')
      .nth(1);
    const kind = (await chip.getAttribute('data-testid'))!.replace('course-', '');
    await chip.click();
    await expect(page.getByTestId('course')).toHaveCount(1);
    await expect(page.getByTestId('course')).toHaveAttribute('data-course', kind);
    await page.reload();
    await expect(page.getByTestId(`course-${kind}`)).toHaveAttribute('aria-current', 'true');
    await page.getByTestId('course-all').click();
    await expect(page.getByTestId('course-all')).toHaveAttribute('aria-current', 'true');
    await expect.poll(() => page.getByTestId('course').count()).toBeGreaterThan(1);
    await page.goto(`${APP}#/akademie?course=nic`);
    await expect(page.getByTestId('course-all')).toHaveAttribute('aria-current', 'true');
  });

test('with every lesson done there is no next one', async ({ page }) => {
  await page.goto(`${APP}#/akademie`);
  // The view waits for the exercise scripts: read the lessons once they are drawn.
  await expect(page.getByTestId('lesson').first()).toBeVisible();
  const keys = await page.getByTestId('lesson').evaluateAll((els) => els
    .map((e) => `${e.getAttribute('data-kind')}/${e.getAttribute('data-id')}`));
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [KEY, JSON.stringify(keys)]);
  await page.reload();
  await expect(page.getByTestId('academy-next')).toContainText('Všechny lekce máš hotové.');
  await expect(page.getByTestId('academy-next-go')).toHaveCount(0);
  await expect(page.getByTestId('academy-progress')).toHaveAttribute('aria-valuenow',
    `${keys.length}`);
});

test('the academy speaks English on the English page, and marks Czech what is Czech',
  async ({ page }) => {
    await page.goto(`en/${APP}#/akademie`);
    await expect(page.locator('h1')).toHaveText('Academy');
    await expect(page.getByTestId('lesson-understand').first()).toHaveText('Understand');
    await expect(page.getByTestId('academy-next')).toContainText('Next lesson');
    // The view is extracted: it inherits the page's English, not Czech.
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('#app')).not.toHaveAttribute('lang', /./);
    // The courses and most lessons are the registry's rows, still Czech, and each says so; an
    // exercise's title comes from the catalogue (CATALOGUE_TITLES) and is English.
    const exercise = page.locator('[data-testid="lesson"][data-kind="exercise"]').first();
    await expect(exercise.locator('h3')).not.toHaveAttribute('lang', /./);
    const id = (await exercise.getAttribute('data-id'))!;
    await expect(exercise.locator('h3')).toHaveText(translate(`labels.exercise.${id}`, {}, 'en'));
    await expect(exercise.locator('h3 + p')).toHaveAttribute('lang', 'cs');
    const other = page.locator('[data-testid="lesson"]:not([data-kind="exercise"])').first();
    await expect(other.locator('h3')).toHaveAttribute('lang', 'cs');
    await expect(page.locator('[data-testid="course"] h2').first()).toHaveAttribute('lang', 'cs');
    expect(await unmarkedCzech(page)).toEqual([]);
    await expectUsable(page);
    // The Czech page marks nothing: everything in it is Czech already.
    await page.goto(`${APP}#/akademie`);
    await expect(page.locator('h1')).toHaveText('Akademie');
    await expect(page.locator('#app [lang]')).toHaveCount(0);
  });
