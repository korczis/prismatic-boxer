import type { Page } from '@playwright/test';
import { expectUsable, onItsDevice, WIDTHS } from './a11y';
import { expect, test } from './fixtures';

const APP = 'app/';
const PAGE = `${APP}#/analyza`;

const dayOf = (d: Date) => {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
const ago = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d;
};

/** One training of the person's own: shadowboxing with graded punches, push-ups, circles. */
function training(id: string, daysAgo: number, reps: number) {
  const day = dayOf(ago(daysAgo));
  const blocks = [
    { exercise: 'shadowbox', sets: 1, workMs: 90000, restMs: 0, reps: null,
      detail: { straight: 12, hook: 4, uppercut: 3, left: 10, right: 9, graded: 19,
        formPoints: 19 * (60 + reps) }, faults: { guardDown: 2 } },
    { exercise: 'pushups', sets: 1, workMs: null, restMs: 0, reps, faults: { hipsSag: 1 } },
    { exercise: 'armCircles', sets: 1, workMs: 60000, restMs: 30000, reps: null,
      detail: { forward: 20, backward: 18 } },
  ];
  return {
    id, day, startedAt: new Date(`${day}T09:15:00`).toISOString(), source: 'camera', blocks,
    totals: { workMs: 150000, restMs: 30000, reps, sets: 3, workIncomplete: true }, hash: 'seed',
  };
}

const OWN = [training('a-1', 14, 10), training('a-2', 7, 14), training('a-3', 0, 18)];

const journalOf = (sessions: unknown[]) => JSON.stringify({
  version: 1, sessions, goal: { daysPerWeek: 3 }, routines: [],
});

async function seed(page: Page, sessions: unknown[]) {
  await page.addInitScript((j) => {
    if (!localStorage.getItem('boxer.journal.v1')) localStorage.setItem('boxer.journal.v1', j);
  }, journalOf(sessions));
}

const stored = (page: Page) => page.evaluate(() => (JSON.parse(localStorage
  .getItem('boxer.journal.v1') ?? '{"sessions":[]}') as { sessions: Array<{ source: string }> })
  .sessions);

const app = (page: Page) => page.locator('#app');
/**
 * The demo's six charts, once drawn; its journal is computed in workers (issue #117), which on a
 * loaded CI runner takes longer than the default 5 s (train 11, run 48380490571).
 */
const demoDrawn = (page: Page) => expect(app(page)).toHaveAttribute('data-charts', '6', {
  timeout: 30_000,
});
const drillCard = (page: Page) => page.getByTestId('drill-card');

test('an empty journal explains the page and offers the demo, never written to the journal',
  async ({ page }) => {
    await page.goto(PAGE);
    await expect(page.getByTestId('analyses-empty')).toBeVisible();
    await expect(page.getByTestId('analyses-intro')).toBeVisible();
    await expect(page.getByTestId('analyses-guide')).toBeVisible();
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('dark-mode')));
    await page.getByTestId('demo-on').click();
    await expect(page).toHaveURL(/demo=1/);
    // The banner comes with the drawn demo, once the workers have computed its journal.
    await demoDrawn(page);
    await expect(page.getByTestId('demo-banner')).toBeVisible();
    await expect(app(page)).toHaveAttribute('data-streaming', 'false');
    expect(await stored(page)).toEqual([]);
    // Every tile drills; a demo training opens here, with the 3D replay's data in its slot.
    await page.getByTestId('kpi-trainings').click();
    await expect(drillCard(page)).toHaveAttribute('data-drill', 'all:range');
    expect(await page.getByTestId('drill-item').count()).toBeGreaterThan(3);
    await page.getByTestId('drill-open').first().click();
    await expect(drillCard(page)).toHaveAttribute('data-drill', /^session:demo-/);
    await expect(page.getByTestId('replay-slot')).toHaveAttribute('data-programme', /"motion"/);
    await page.getByTestId('demo-off').click();
    await expect(page.getByTestId('analyses-empty')).toBeVisible();
    await expect(page).not.toHaveURL(/demo=1/);
  });

test('the demo journal is computed in workers, off the page\'s main thread', async ({ page }) => {
  await page.goto(PAGE);
  const workers: string[] = [];
  page.on('worker', (w) => workers.push(w.url()));
  const started = page.waitForEvent('worker');
  await page.getByTestId('demo-on').click();
  expect((await started).url()).toMatch(/demo\.worker/);
  await demoDrawn(page);
  expect(workers.length).toBeGreaterThan(0);
  expect(workers.every((u) => /demo\.worker/.test(u))).toBe(true);
  await expect(page.getByTestId('demo-computing')).toHaveCount(0);
  // Away and back to the demo: the page reuses the templates the workers ran.
  const before = workers.length;
  await page.goto(`${APP}#/historie`);
  await page.goto(`${PAGE}?demo=1`);
  await demoDrawn(page);
  expect(workers.length).toBe(before);
});

test('the demo saved on request becomes the journal, with its biomechanics', async ({ page }) => {
  await page.goto(`${PAGE}?demo=1`);
  await demoDrawn(page);
  await page.getByTestId('demo-save').click();
  await expect(page.getByTestId('toast')).toContainText('Uloženo do deníku');
  await expect(page.getByTestId('demo-banner')).toHaveCount(0);
  const saved = await stored(page);
  expect(saved.length).toBeGreaterThan(3);
  expect(saved.every((s) => s.source === 'demo')).toBe(true);
  await expect(app(page)).toHaveAttribute('data-charts', '6');
  const bio = page.getByTestId('bio-select');
  const second = await bio.locator('option').nth(1).getAttribute('value');
  await bio.selectOption(second!);
  await expect(page).toHaveURL(new RegExp(`bio=${second}`));
  await expect(bio).toHaveValue(second!);
  await page.getByTestId('kpi-trainings').click();
  const open = page.getByTestId('drill-open').first();
  await expect(open).toHaveAttribute('href', /#\/historie\?day=.*&session=demo-/);
  await open.click();
  await expect(page.getByTestId('session-card')).toBeVisible();
});

// I007: a stored punch speed was measured by a phone's camera, whose error carries nothing as a
// number: the page compares the trainings with each other only, and shows no m/s.
test('stored punch speeds are compared with your own trainings, never shown in m/s',
  async ({ page }) => {
    await page.goto(`${PAGE}?demo=1&bio=punchSpeed`);
    const frame = page.locator('[data-frame="biomech"]');
    await expect(page.getByTestId('bio-select')).toHaveValue('punchSpeed');
    await expect(page.getByTestId('bio-select').locator('option[value="punchSpeed"]'))
      .toContainText('orientačně');
    await expect(page.getByTestId('chart-biomech')).toBeVisible();
    await expect(frame).not.toContainText('m/s');
    await expect(frame.getByTestId('bio-relative')).toHaveText('Orientačně');
    const table = page.getByTestId('table-biomech');
    await table.locator('summary').click();
    await expect(table).toContainText('Proti tvému průměru');
    await expect(table).toContainText(/(rychlejší|pomalejší) než tvůj průměr|jako tvůj průměr/);
    await expect(table).toContainText(/minulý trénink/);
    // Another reading keeps its number and unit.
    const other = await page.getByTestId('bio-select').locator('option:not([value="punchSpeed"])')
      .first().getAttribute('value');
    await page.getByTestId('bio-select').selectOption(other!);
    await expect(frame.getByTestId('bio-relative')).toHaveCount(0);
    // A force is a model of an assumed mass: every number of it carries the label beside it.
    await page.getByTestId('bio-select').selectOption('punchForce');
    const cells = table.locator('tbody tr td:nth-child(3)');
    expect(await cells.count()).toBeGreaterThan(0);
    for (const text of await cells.allTextContents()) {
      expect(text).toMatch(/^≈\d+ N · Hypotetické: model, předpokládaná hmotnost [\d,]+ kg$/);
    }
    await expect(frame).toContainText('Hypotetické: model, předpokládaná hmotnost');
  });

test('filters, measures, insights and drill-downs live in the address', async ({ page }) => {
  await seed(page, OWN);
  await page.goto(PAGE);
  await expect(app(page)).toHaveAttribute('data-charts', '5');
  await expect(page.getByTestId('empty-biomech')).toBeVisible();
  await page.getByTestId('filter-ex').selectOption('pushups');
  await expect(page).toHaveURL(/ex=pushups/);
  await expect(page.getByTestId('empty-punches')).toBeVisible();
  await expect(page.getByTestId('empty-grades')).toBeVisible();
  await page.getByTestId('metric-select').selectOption('sets');
  await expect(page).toHaveURL(/metric=sets/);
  await page.getByTestId('filter-from').fill(dayOf(ago(10)));
  await page.getByTestId('filter-from').press('Enter');
  await expect(page).toHaveURL(new RegExp(`from=${dayOf(ago(10))}`));
  await expect(page.getByTestId('filter-from')).toBeFocused();
  await page.getByTestId('filter-to').fill(dayOf(ago(0)));
  await page.getByTestId('filter-to').press('Enter');
  await expect(page).toHaveURL(new RegExp(`to=${dayOf(ago(0))}`));
  await expect(page.getByTestId('kpi-trainings').locator('[data-value]')).toHaveText('2');
  await page.reload();
  await expect(page.getByTestId('filter-ex')).toHaveValue('pushups');
  await expect(page.getByTestId('metric-select')).toHaveValue('sets');
  await page.getByTestId('filter-reset').click();
  await expect(page).not.toHaveURL(/ex=|from=|to=/);
  await expect(page.getByTestId('kpi-trainings').locator('[data-value]')).toHaveText('3');

  // Inferred: push-ups rise 10 → 14 → 18; the most frequent fault leads to its fix.
  const rising = page.locator('[data-testid="insight-trend"][data-direction="up"]').first();
  await expect(rising).toBeVisible();
  await expect(page.getByTestId('insight-fault')).toHaveAttribute('href', /#\/navody\?ex=/);
  await expect(page.getByTestId('insight-fault')).toContainText('Oprava:');
  await rising.click();
  await expect(page).toHaveURL(/ex=/);
  await page.getByTestId('filter-reset').click();
  await page.getByTestId('insight-goal').click();
  await expect(drillCard(page)).toHaveAttribute('data-drill', 'goal:3');

  // A table row drills to the trainings behind it, with the glossary entry beside them.
  await page.getByTestId('table-faults').locator('summary').click();
  await page.getByTestId('table-faults').getByTestId('drill-fault').first().click();
  await expect(drillCard(page)).toHaveAttribute('data-drill', 'fault:guardDown');
  await expect(page.getByTestId('drill-term')).toHaveAttribute('href', /term=guardDown/);
  await expect(page).toHaveURL(/drill=fault%3AguardDown|drill=fault:guardDown/);
  await page.getByTestId('drill-close').click();
  await expect(drillCard(page)).toHaveCount(0);
  await page.getByTestId('best').first().click();
  await expect(drillCard(page)).toHaveAttribute('data-drill', /^session:a-/);
  await page.getByTestId('kpi-work').click();
  await expect(page).toHaveURL(/metric=work/);
  await page.getByTestId('kpi-days').click();
  await expect(page).toHaveURL(/#\/historie$/);
  await expect(page.getByTestId('to-analyses')).toBeVisible();
});

/** A day whose number is its month's, before the seeded journal: typed the same in every
 *  locale's order of day and month. */
function sameDayMonth() {
  let n = 15;
  while (ago(n).getDate() !== ago(n).getMonth() + 1) n++;
  return ago(n);
}

test('a date typed digit by digit applies when the field is left, and focus moves on',
  async ({ page }) => {
    await seed(page, OWN);
    await page.goto(PAGE);
    await expect(app(page)).toHaveAttribute('data-charts', '5');
    const from = page.getByTestId('filter-from');
    const day = dayOf(sameDayMonth());
    const [year, month, date] = day.split('-');
    await from.focus();
    // Every digit makes a valid date already: a repaint then would eat the rest.
    await page.keyboard.type(`${date}${month}${year}`);
    await expect(from).toHaveValue(day);
    await expect(from).toBeFocused();
    await expect(page).not.toHaveURL(/from=/);
    // The field's own calendar button is a Tab stop too; the next one leaves the field.
    await page.keyboard.press('Tab');
    if (await from.evaluate((el) => el === document.activeElement)) {
      await page.keyboard.press('Tab');
    }
    await expect(page).toHaveURL(new RegExp(`from=${day}`));
    // Redrawn (the new field was rendered with the date), with focus on the next field.
    await expect(from).toHaveAttribute('value', day);
    await expect(page.getByTestId('filter-to')).toBeFocused();
  });

test('a date left by a click applies, and the click still lands', async ({ page }) => {
  await seed(page, OWN);
  await page.goto(PAGE);
  await expect(app(page)).toHaveAttribute('data-charts', '5');
  await page.getByTestId('filter-from').fill(dayOf(ago(10)));
  await page.getByTestId('kpi-trainings').click();
  await expect(page).toHaveURL(new RegExp(`from=${dayOf(ago(10))}`));
  await expect(drillCard(page)).toHaveAttribute('data-drill', 'all:range');
  await expect(page.getByTestId('kpi-trainings').locator('[data-value]')).toHaveText('2');
  // A click on nothing leaves the field as well.
  await page.getByTestId('filter-from').fill(dayOf(ago(3)));
  await page.locator('h1').first().click();
  await expect(page.getByTestId('kpi-trainings').locator('[data-value]')).toHaveText('1');
});

test('focus follows a new drill, and stays where it was on any other repaint',
  async ({ page }) => {
    await seed(page, OWN);
    await page.goto(PAGE);
    await expect(app(page)).toHaveAttribute('data-charts', '5');
    const about = page.getByTestId('about-trend');
    await about.locator('summary').click();
    await page.getByTestId('metric-select').selectOption('sets');
    await expect(page).toHaveURL(/metric=sets/);
    await expect(page.getByTestId('about-trend')).toHaveAttribute('open', '');
    const best = page.getByTestId('best').nth(1);
    await best.click();
    await expect(page.getByTestId('drill-heading')).toBeFocused();
    await expect(page.getByTestId('drill-heading')).toBeInViewport();
    // The same drill again changes nothing: focus stays on that one of many bests.
    await page.getByTestId('best').nth(1).click();
    await expect(page.getByTestId('best').nth(1)).toBeFocused();
    await page.getByTestId('kpi-work').click();
    await expect(page.getByTestId('kpi-work')).toBeFocused();
    await expect(page.getByTestId('about-trend')).toHaveAttribute('open', '');
  });

test('a drill the address cannot mean is dropped, and the page still works',
  async ({ page }) => {
    await seed(page, OWN);
    for (const drill of ['grade:9', 'week:x', 'goal:8', 'week:2026-11-03']) {
      await page.goto(`${PAGE}?drill=${drill}`);
      await page.reload();
      await expect(app(page)).toHaveAttribute('data-charts', '5');
      await expect(page.getByTestId('kpi-trainings')).toBeVisible();
      await expect(drillCard(page)).toHaveCount(0);
    }
    await page.goto(`${PAGE}?drill=all:range`);
    await page.reload();
    await expect(drillCard(page)).toHaveAttribute('data-drill', 'all:range');
    await expect(page.getByTestId('drill-heading')).toBeFocused();
  });

test('every chart drills from a tap anywhere in its plot', async ({ page }) => {
  await seed(page, OWN);
  await page.goto(PAGE);
  for (const [id, drill] of [
    ['trend', /^session:a-/], ['weekly', /^week:/], ['punches', /^punch:/],
    ['grades', /^grade:/], ['faults', /^fault:/],
  ] as const) {
    await expect(app(page)).toHaveAttribute('data-charts', '5');
    const chart = page.getByTestId(`chart-${id}`);
    // Centred, clear of the phone's bottom navigation.
    await chart.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await expect(chart.locator('canvas').first()).toBeVisible();
    const box = (await chart.boundingBox())!;
    await chart.click({ position: { x: box.width / 2, y: box.height / 2 } });
    await expect(drillCard(page)).toHaveAttribute('data-drill', drill);
  }
  // Outside the plot (the legend's corner) nothing opens.
  await page.getByTestId('drill-close').click();
  await expect(app(page)).toHaveAttribute('data-charts', '5');
  const trend = page.getByTestId('chart-trend');
  await trend.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await trend.click({ position: { x: 2, y: 2 } });
  await expect(drillCard(page)).toHaveCount(0);
  await page.goto(`${PAGE}?demo=1`);
  await demoDrawn(page);
  const bio = page.getByTestId('chart-biomech');
  await bio.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const b = (await bio.boundingBox())!;
  await bio.click({ position: { x: b.width / 2, y: b.height / 2 } });
  await expect(drillCard(page)).toHaveAttribute('data-drill', /^session:demo-/);
  // A drill that names no training says so.
  await page.goto(`${PAGE}?drill=session:none&demo=1`);
  await expect(drillCard(page)).toContainText('Žádný takový trénink');
});

test('a chart maximises to the viewport and Escape restores it', async ({ page }) => {
  await seed(page, OWN);
  await page.goto(PAGE);
  await expect(app(page)).toHaveAttribute('data-charts', '5');
  await page.getByTestId('max-trend').click();
  await expect(page.locator('[data-frame="trend"]')).toHaveClass(/viz-max/);
  await expect(page.getByTestId('max-trend')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Shift');
  await expect(page.locator('[data-frame="trend"]')).toHaveClass(/viz-max/);
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-frame="trend"]')).not.toHaveClass(/viz-max/);
  await expect(page.getByTestId('max-trend')).toBeFocused();
  await expect(page.getByTestId('max-trend')).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('Escape');
  await page.getByTestId('max-weekly').click();
  await page.getByTestId('max-weekly').click();
  await expect(page.locator('[data-frame="weekly"]')).not.toHaveClass(/viz-max/);
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('dark-mode')));
  await expect(app(page)).toHaveAttribute('data-charts', '5');
});

test('a training saved in another tab shows up at once', async ({ page, context }) => {
  await seed(page, OWN.slice(0, 1));
  await page.goto(PAGE);
  const trainings = page.getByTestId('kpi-trainings').locator('[data-value]');
  await expect(trainings).toHaveText('1');
  const other = await context.newPage();
  await other.goto(`${APP}#/historie`);
  await other.evaluate((j) => {
    localStorage.setItem('unrelated', '1');
    localStorage.setItem('boxer.journal.v1', j);
  }, journalOf(OWN));
  await expect(trainings).toHaveText('3');
  await other.close();
});

for (const w of WIDTHS) {
  test.describe(`at ${w.name}`, () => {
    test.use({ viewport: { width: w.width, height: w.height } });

    test('the analyses, a drill and the explanations are usable', async ({ page, isMobile }) => {
      onItsDevice(isMobile, w.width);
      await page.goto(`${PAGE}?demo=1&drill=fault:guardDown`);
      await demoDrawn(page);
      await expect(drillCard(page)).toBeVisible();
      await expectUsable(page);
      for (const id of ['about-trend', 'table-weekly', 'guide-use', 'guide-mistakes']) {
        await page.getByTestId(id).locator('summary').click();
      }
      await expectUsable(page);
    });
  });
}
