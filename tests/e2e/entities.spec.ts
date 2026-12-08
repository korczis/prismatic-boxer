import type { Page } from '@playwright/test';
import { expectUsable, expectWideFigure, onItsDevice, WIDTHS } from './a11y';
import { expect, test } from './fixtures';

// The entity pages (#/k): one page of every kind, walked from the hub, at the desktop and the
// mobile project's widths; relations followed both ways; the live chart, the figure and every
// piece of state in the address driven through the UI.

const APP = 'app/';

/** One graded training that followed the first day of a plan, with a fault and a combo. */
const JOURNAL = JSON.stringify({
  version: 1, goal: { daysPerWeek: 3 }, routines: [],
  sessions: [{
    id: 'e-1', startedAt: '2026-12-01T08:30:00.000Z', day: '2026-12-01', source: 'camera',
    hash: 'seed',
    blocks: [{ exercise: 'shadowbox', sets: 1, workMs: 60000, restMs: 0, reps: null,
      detail: { straight: 12, hook: 3, '1-2': 2, slip: 1, graded: 15, formPoints: 15 * 81 },
      faults: { guardDown: 2 } }],
    totals: { workMs: 60000, restMs: 0, reps: 0, sets: 1, workIncomplete: false },
  }],
});

const seed = (page: Page) => page.addInitScript((j) => {
  if (!localStorage.getItem('boxer.journal.v1')) localStorage.setItem('boxer.journal.v1', j);
}, JOURNAL);

/** How much of the live chart's width its fullest row of threshold colour covers (0..1). */
const lineShare = (page: Page) => page.getByTestId('chart-demo').evaluate((box) => {
  const c = box.querySelector('canvas')!;
  const { data } = c.getContext('2d')!.getImageData(0, 0, c.width, c.height);
  // The accent of themeTokens (src/ui/charts.ts), in the theme of the moment.
  const [r, g, b] = document.documentElement.classList.contains('dark') ? [217, 246, 63]
    : [114, 132, 20];
  let best = 0;
  for (let y = 0; y < c.height; y++) {
    let n = 0;
    for (let x = 0; x < c.width; x++) {
      const i = 4 * (y * c.width + x);
      if (data[i + 3] > 128 && Math.abs(data[i] - r) + Math.abs(data[i + 1] - g)
        + Math.abs(data[i + 2] - b) < 60) n++;
    }
    best = Math.max(best, n);
  }
  return best / c.width;
});

test('every kind has an index and pages, each leading to its neighbours', async ({ page }) => {
  test.setTimeout(180_000);
  await seed(page);
  await page.goto(`${APP}#/k`);
  await expect(page.getByTestId('entity-hub')).toBeVisible();
  const kinds = await page.getByTestId('kind-card').evaluateAll((as) => as.map((a) => [
    a.getAttribute('data-kind')!, Number(a.querySelector('.digits')!.textContent)] as const));
  expect(kinds.length).toBeGreaterThanOrEqual(15);
  for (const [kind, count] of kinds) {
    await page.goto(`${APP}#/k/${kind}`);
    await expect(page.getByTestId('entity-index')).toHaveAttribute('data-kind', kind);
    await expect(page.getByTestId('entity-card')).toHaveCount(count);
    await page.getByTestId('entity-card').first().click();
    const article = page.getByTestId('entity-page');
    await expect(article).toHaveAttribute('data-kind', kind);
    await expect(page).toHaveTitle(new RegExp(await page.getByTestId('entity-title')
      .innerText().then((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))));
    await expect(page.getByTestId('entity-related')).toBeVisible();
    await expect(page.getByTestId('entity-backlinks')).toBeVisible();
    // Every card on the page is a whole link with a target a thumb can hit.
    const cards = await page.locator('#app [data-card]:visible').evaluateAll((els) => els
      .filter((e) => e.tagName !== 'A' || e.getBoundingClientRect().height < 44).length);
    expect(cards).toBe(0);
    if (count > 1) {
      const next = await page.getByTestId('entity-next').getAttribute('href');
      await page.getByTestId('entity-next').click();
      await expect(page).toHaveURL(new RegExp(`${next!.replace(/[?]/g, '\\?')}$`));
    }
  }
});

test('relations walk both ways and the crumbs lead back', async ({ page }) => {
  await page.goto(`${APP}#/k/fault/shallow`);
  const rel = page.locator('[data-testid="rel-group"][data-kind="exercise"] [data-card]').first();
  await expect(rel).toHaveAttribute('data-id', 'pushups');
  await rel.click();
  await expect(page.getByTestId('entity-page')).toHaveAttribute('data-id', 'pushups');
  // The exercise declares its faults too: one card under Souvisí, not a second one below.
  await expect(page.locator('[data-testid="back-group"] [data-kind="fault"]')).toHaveCount(0);
  await page.locator('[data-testid="rel-group"][data-kind="fault"] [data-id="shallow"]').click();
  await expect(page.getByTestId('entity-page')).toHaveAttribute('data-id', 'shallow');
  await page.locator('[data-testid="piece-constant"]').first().click();
  await expect(page.getByTestId('entity-page')).toHaveAttribute('data-kind', 'constant');
  await expect(page.getByTestId('entity-link')).toHaveAttribute('href', /#L\d+$/);
  await page.locator('#crumbs a', { hasText: 'Prahy' }).click();
  await expect(page.getByTestId('entity-index')).toHaveAttribute('data-kind', 'constant');
  await page.getByTestId('entity-kind-section').first().locator('summary').click();
  // On a phone the trail keeps the parent and the page; the crumbs between show from `sm` up.
  const library = page.locator('#crumbs a', { hasText: 'Knihovna' });
  if (page.viewportSize()!.width < 640) await expect(library).toBeHidden();
  else await expect(library).toBeVisible();
  await page.locator('#crumbs a', { hasText: 'Rejstřík' }).click();
  await expect(page.getByTestId('entity-hub')).toBeVisible();
  await library.click();
  await expect(page.getByTestId('library-search')).toBeVisible();
  await expect(page.locator('[data-nav="sidebar"] [aria-current="page"]')).toHaveAttribute(
    'href', '#/knihovna');
});

test('the live chart streams the kernel, and its metric, side and size live in the address',
  async ({ page }) => {
    await page.goto(`${APP}#/k/exercise/shadowbox`);
    const chart = page.locator('[data-testid="entity-chart"][data-chart-type="demo"]');
    const box = chart.getByTestId('chart-demo');
    await expect(box.locator('canvas').first()).toBeVisible();
    // The stream runs only on screen; on a phone the chart is below the fold.
    await box.scrollIntoViewIfNeeded();
    await expect.poll(async () => Number(await box.getAttribute('data-points'))).toBeGreaterThan(9);
    // Hover reads a value (the tooltip formats it in the metric's unit).
    await box.hover();
    const before = Number(await box.getAttribute('data-points'));
    await expect.poll(async () => Number(await box.getAttribute('data-points')))
      .toBeGreaterThan(before);
    // Paused, it stands still; again, it streams.
    await chart.getByTestId('chart-pause').click();
    await expect(chart.getByTestId('chart-pause')).toHaveAttribute('aria-pressed', 'true');
    const paused = Number(await box.getAttribute('data-points'));
    await page.waitForTimeout(400);
    expect(Number(await box.getAttribute('data-points'))).toBe(paused);
    await chart.getByTestId('chart-pause').click();
    await expect.poll(async () => Number(await box.getAttribute('data-points')))
      .toBeGreaterThan(paused);
    await expect(box).toHaveAttribute('data-metric', 'elbowAngle');
    await chart.getByTestId('chart-metric').selectOption('wristSpeed');
    await expect(page).toHaveURL(/m=wristSpeed/);
    await expect(box).toHaveAttribute('data-metric', 'wristSpeed');
    await expect(chart.getByTestId('chart-text')).toContainText('rychlost');
    await page.getByTestId('chart-side-1').click();
    await expect(page).toHaveURL(/side=1/);
    await expect(page.getByTestId('chart-side-1')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('chart-side-0')).toHaveAttribute('aria-pressed', 'false');
    await page.locator('[data-chart-type="demo"] [data-testid="chart-max"]').click();
    await expect(page).toHaveURL(/max=chart-0/);
    await expect(page.locator('[data-chart-type="demo"]')).toHaveAttribute('data-max', 'true');
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-chart-type="demo"]')).toHaveAttribute('data-max', 'false');
    await page.reload();
    await expect(page.locator('[data-testid="chart-demo"]')).toHaveAttribute('data-metric',
      'wristSpeed');
    await expect(page.getByTestId('chart-side-1')).toHaveAttribute('aria-pressed', 'true');
    // Off screen the stream stops.
    await page.getByTestId('entity-backlinks').scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    const off = Number(await page.locator('[data-testid="chart-demo"]').getAttribute(
      'data-points'));
    await page.waitForTimeout(400);
    expect(Number(await page.locator('[data-testid="chart-demo"]').getAttribute('data-points')))
      .toBe(off);
  });

test('the figure plays, scrubs and fills the screen; sections fold into the address',
  async ({ page }) => {
    await page.goto(`${APP}#/k/technique/jab`);
    const figure = page.getByTestId('entity-figure');
    await expect(figure.getByTestId('skeleton-slot')).toHaveAttribute('data-skeleton-slot',
      'technique:jab');
    await expect(page.getByTestId('figure-play')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('figure-play').click();
    await expect(page.getByTestId('figure-play')).toHaveAttribute('aria-pressed', 'false');
    await page.getByTestId('figure-at').fill('20');
    await expect(page).toHaveURL(/t=0\.20/);
    await page.getByTestId('figure-play').click();
    await expect(page.getByTestId('figure-play')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('figure-max').click();
    await expect(page.getByTestId('entity-figure')).toHaveAttribute('data-max', 'true');
    await expect(page).toHaveURL(/max=figure/);
    await expectWideFigure(page, figure);
    await page.getByTestId('figure-max').click();
    await expect(page.getByTestId('entity-figure')).toHaveAttribute('data-max', 'false');
    await page.getByTestId('figure-play').click();
    await expect(page).toHaveURL(/t=[01]\.\d\d/);
    const limits = page.locator('[data-testid="entity-section"][data-section="limits"]');
    await limits.locator('summary').click();
    await expect(page).toHaveURL(/open=signal%2Climits|open=signal,limits/);
    await page.reload();
    await expect(limits).toHaveAttribute('open', '');
    await expect(page.getByTestId('figure-play')).toHaveAttribute('aria-pressed', 'false');
  });

test('the journal chart drills into a training, and an empty journal says so',
  async ({ page }) => {
    await page.goto(`${APP}#/k/fault/guardDown`);
    const journal = page.locator('[data-testid="entity-chart"][data-chart-type="journal"]');
    await expect(journal.getByTestId('chart-empty')).toBeVisible();
    await seed(page);
    await page.reload();
    const box = page.getByTestId('chart-journal');
    await expect(box).toHaveAttribute('data-points', '1');
    await box.scrollIntoViewIfNeeded();
    const b = (await box.boundingBox())!;
    await page.mouse.move(b.x + b.width / 2 + 16, b.y + b.height * 0.75);
    await page.mouse.click(b.x + b.width / 2 + 16, b.y + b.height * 0.75);
    await expect(page.getByTestId('entity-page')).toHaveAttribute('data-kind', 'session');
    await expect(page.getByTestId('entity-page')).toHaveAttribute('data-id', 'e-1');
    await expect(page.locator('[data-testid="rel-group"][data-kind="combo"]')).toBeVisible();
  });

test('reduced motion draws the window still; the reader starts it', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`${APP}#/k/metric/elbowAngle`);
  const box = page.getByTestId('chart-demo');
  await expect(box).toHaveAttribute('data-points', /^[1-9]\d+$/);
  const still = Number(await box.getAttribute('data-points'));
  await page.waitForTimeout(400);
  expect(Number(await box.getAttribute('data-points'))).toBe(still);
  await expect(page.getByTestId('entity-figure')).toHaveCount(0);
  await expect(page.getByTestId('skeleton-slot')).toHaveAttribute('data-skeleton-slot',
    'metric:elbowAngle');
  await expect(page.getByTestId('chart-pause')).toHaveAccessibleName('Spustit graf');
  await page.getByTestId('chart-pause').click();
  await expect(page.getByTestId('chart-pause')).toHaveAccessibleName('Pozastavit graf');
  await expect.poll(async () => Number(await box.getAttribute('data-points')))
    .toBeGreaterThan(still);
});

test('the threshold lines are on the canvas, only where the metric has any', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`${APP}#/k/constant/PUSHUP_DOWN`);
  await expect.poll(() => lineShare(page)).toBeGreaterThan(0.3);
  await page.goto(`${APP}#/k/metric/wristSpeed`);
  await expect(page.getByTestId('chart-demo')).toHaveAttribute('data-metric', 'wristSpeed');
  expect(await lineShare(page)).toBeLessThan(0.05);
});

test('a theme switch repaints the charts', async ({ page }) => {
  await seed(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`${APP}#/k/fault/shallow`);
  await expect.poll(() => lineShare(page)).toBeGreaterThan(0.3);
  const was = await page.evaluate(() => document.documentElement.classList.contains('dark'));
  // The line's colour is the new theme's accent: lineShare reads the theme of the moment.
  await page.locator('#theme-toggle').click();
  await expect.poll(() => page.evaluate(() =>
    document.documentElement.classList.contains('dark'))).toBe(!was);
  await expect.poll(() => lineShare(page)).toBeGreaterThan(0.3);
  // A journal chart repaints too; a page left behind no longer listens.
  await page.goto(`${APP}#/k/technique/hook`);
  await expect(page.getByTestId('chart-journal')).toHaveAttribute('data-points', '1');
  await page.locator('#theme-toggle').click();
  await page.goto(`${APP}#/k`);
  await page.locator('#theme-toggle').click();
  await expect(page.getByTestId('entity-hub')).toBeVisible();
});

test('a choice keeps the focus, the pause, the opened list and the figure', async ({ page }) => {
  await page.goto(`${APP}#/k/technique/cross`);
  const box = page.getByTestId('chart-demo');
  // The cross is the right hand's: its chart opens on the right side.
  await expect(page.getByTestId('chart-side-1')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('figure-play')).toHaveAttribute('aria-pressed', 'true');
  const more = page.getByTestId('rel-more').first();
  await more.locator('summary').click();
  await page.getByTestId('chart-pause').click();
  await page.getByTestId('chart-metric').focus();
  await page.getByTestId('chart-metric').selectOption('wristSpeed');
  await expect(box).toHaveAttribute('data-metric', 'wristSpeed');
  await expect(page.getByTestId('chart-metric')).toBeFocused();
  await page.getByTestId('chart-side-0').focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/side=0/);
  await expect(page.getByTestId('chart-side-0')).toBeFocused();
  await expect(page.getByTestId('chart-pause')).toHaveAttribute('aria-pressed', 'true');
  const still = await box.getAttribute('data-points');
  await page.getByTestId('chart-max').first().click();
  await expect(page.getByTestId('entity-chart').first()).toHaveAttribute('data-max', 'true');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('entity-chart').first()).toHaveAttribute('data-max', 'false');
  await expect(page.getByTestId('chart-max').first()).toBeFocused();
  expect(await box.getAttribute('data-points')).toBe(still);
  await expect(more).toHaveAttribute('open', '');
  await expect(page.getByTestId('figure-play')).toHaveAttribute('aria-pressed', 'true');
  // A metric with one value for the whole body hides the sides.
  await page.goto(`${APP}#/k/joint/wrists`);
  await expect(page.getByTestId('chart-sides')).toBeVisible();
  await page.getByTestId('chart-metric').selectOption('ke_handLeft');
  await expect(page.getByTestId('chart-sides')).toBeHidden();
});

test('an id in the address is text: markup in it never runs', async ({ page }) => {
  const evil = '<img src=x onerror="window.__ran=1">';
  for (const path of [`fault/${encodeURIComponent(evil)}`, `session/${encodeURIComponent(evil)}`]) {
    await page.goto(`${APP}#/k/${path}`);
    await expect(page.getByTestId('entity-missing')).toContainText(evil);
    await expect(page.locator('#app img[src="x"]')).toHaveCount(0);
  }
  await expect(page.getByTestId('entity-missing')).toContainText('v deníku tohoto prohlížeče');
  await page.goto(`${APP}#/k/fault?q=${encodeURIComponent(evil)}&f=${encodeURIComponent(evil)}`);
  await expect(page.getByTestId('entity-search')).toHaveValue(evil);
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => (window as { __ran?: number }).__ran)).toBeUndefined();
});

test('an address named like an object\'s own method is unknown, not a crash', async ({ page }) => {
  await page.goto(`${APP}#constructor`);
  await expect(page.locator('#app h1')).toBeVisible();
  await page.goto(`${APP}#/k`);
  await expect(page.getByTestId('entity-hub')).toBeVisible();
});

test('a rank says what it still needs from the journal', async ({ page }) => {
  await seed(page);
  await page.goto(`${APP}#/k/rank/rank-ucen`);
  await expect(page.locator('[data-section="missing"]')).toContainText('máš 15 z 200');
});

test('an index searches and filters in the address; unknown pages say so', async ({ page }) => {
  await page.goto(`${APP}#/k/technique`);
  const cards = page.getByTestId('entity-card');
  await expect(cards.first()).toBeVisible();
  const all = await cards.count();
  await page.getByTestId('entity-search').fill('hak');
  await expect.poll(() => cards.count()).toBeLessThan(all);
  await expect(page).toHaveURL(/q=hak/);
  await page.getByTestId('entity-search').press('Enter');
  // The filter counts what the search found, and a click on it keeps the search.
  await expect(page.locator('[data-testid="facet"][data-facet=""] .digits')).toHaveText(
    String(await cards.count()));
  await page.locator('[data-testid="facet"][data-facet="Spolehlivé"]').click();
  await expect(page).toHaveURL(/f=/);
  await expect(page).toHaveURL(/q=hak/);
  await expect(page.getByTestId('entity-search')).toHaveValue('hak');
  await page.getByTestId('entity-search').fill('nesmysl');
  await expect(cards).toHaveCount(0);
  await expect(page.getByTestId('entity-count')).toContainText('Nic takového');
  await page.goto(`${APP}#/k/session`);
  await expect(page.getByTestId('entity-count')).toContainText('Deník je zatím prázdný');
  await page.goto(`${APP}#/k/fault/nic`);
  await expect(page.getByTestId('entity-missing')).toContainText('nic');
  await page.goto(`${APP}#/k/nic`);
  await expect(page.getByTestId('entity-missing')).toBeVisible();
});

for (const w of WIDTHS) {
  test.describe(`at ${w.name}`, () => {
    test.use({ viewport: { width: w.width, height: w.height } });

    test('the hub, an index and pages of every shape are usable', async ({ page, isMobile }) => {
      onItsDevice(isMobile, w.width);
      test.setTimeout(120_000);
      await seed(page);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      for (const url of ['#/k', '#/k/metric', '#/k/technique/jab', '#/k/exercise/pushups',
        '#/k/constant/PUSHUP_DOWN', '#/k/session/e-1', '#/k/planDay/zacatecnik-1']) {
        await page.goto(`${APP}${url}`);
        await expect(page.locator('#app h1')).toBeVisible();
        await expectUsable(page);
      }
    });
  });
}
