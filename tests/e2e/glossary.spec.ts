import { expectUsable, expectWideFigure, onItsDevice, WIDTHS } from './a11y';
import { expect, test } from './fixtures';

const APP = 'app/';
const DEMO = `${APP}#/trenink?mode=auto&src=demo&demo=techniques&go=1`;

/** A journal with one graded shadowboxing session of the given source. */
const seed = (source: string, graded: number, score: number) => JSON.stringify({
  version: 1, goal: { daysPerWeek: 3 }, routines: [],
  sessions: [{
    id: 'graded', startedAt: '2026-12-01T08:30:00.000Z', day: '2026-12-01', source, hash: 'seed',
    blocks: [{ exercise: 'shadowbox', sets: 1, workMs: 60000, restMs: 0, reps: null,
      detail: { straight: graded, bodyHook: 2, slip: 1, '1-2': 3, left: 9, graded,
        formPoints: graded * score },
      faults: { guardDown: 1 } }],
    totals: { workMs: 60000, restMs: 0, reps: 0, sets: 1, workIncomplete: false },
  }],
});

for (const w of WIDTHS) {
  test.describe(`at ${w.name}`, () => {
    test.use({ viewport: { width: w.width, height: w.height } });

    test('the glossary list, an entry, the rank and the graded entry are usable', async ({
      page, isMobile,
    }) => {
      onItsDevice(isMobile, w.width);
      await page.addInitScript((j) => localStorage.setItem('boxer.journal.v1', j),
        seed('camera', 300, 78));
      for (const [url, id] of [
        ['#/slovnik', 'glossary-list'],
        ['#/slovnik?term=bodyUppercut&t=0.5', 'term-detail'],
        ['#/', 'rank-name'],
        ['#/historie?day=2026-12-01&session=graded', 'block-grade'],
      ]) {
        await page.goto(`${APP}${url}`);
        await page.reload();
        await expect(page.getByTestId(id)).toBeVisible();
        await expectUsable(page);
        const links = page.locator('#app a[data-term]:visible, #app [data-testid^="group-"]:visible');
        const small = await links.evaluateAll((els) => els.filter((e) => {
          const r = e.getBoundingClientRect();
          return r.width < 44 || r.height < 44;
        }).map((e) => e.textContent?.trim()));
        expect(small, `${url}: links under 44 px`).toEqual([]);
      }
    });

    test('the live technique line is usable', async ({ page, isMobile }) => {
      onItsDevice(isMobile, w.width);
      await page.goto(DEMO);
      await expect(page.getByTestId('last-punch')).toBeVisible();
      await expect(page.getByTestId('stance')).toBeVisible();
      await page.getByTestId('stop').click();
      await expectUsable(page);
    });
  });
}

test('the menu opens the glossary; search and groups narrow it', async ({ page, isMobile }) => {
  await page.goto(APP);
  if (isMobile) await page.getByTestId('menu').click();
  await page.getByTestId('side-slovnik').click();
  await expect(page.getByTestId('glossary-entry').first()).toBeVisible();
  const all = await page.getByTestId('glossary-entry').count();
  await page.getByTestId('glossary-search').fill('hak telo');
  await expect(page.locator('[data-testid="glossary-entry"][data-term="bodyHook"]')).toBeVisible();
  expect(await page.getByTestId('glossary-entry').count()).toBeLessThan(all);
  await expect(page).toHaveURL(/q=hak/);
  await page.getByTestId('glossary-search').press('Enter');
  await page.getByTestId('glossary-search').fill('xyzzy');
  await expect(page.getByTestId('glossary-empty')).toBeVisible();
  await page.getByTestId('group-rank').click();
  await expect(page.getByTestId('group-rank')).toHaveAttribute('aria-current', 'page');
  await expect(page.getByTestId('glossary-entry')).toHaveCount(5);
  await page.getByTestId('glossary-entry').first().click();
  await expect(page.getByTestId('term-detail')).toHaveAttribute('data-term', 'rank-novacek');
  await expect(page.getByTestId('figure')).toHaveCount(0);
});

test('an entry says what it cannot tell apart, links to its source and drives its figure', async ({
  page,
}) => {
  await page.goto(`${APP}#/slovnik?term=jab&t=0`);
  await expect(page.getByTestId('term-limits')).toContainText('Co nerozliší');
  await expect(page.getByTestId('term-source')).toHaveAttribute('href',
    /github\.com\/.+\/src\/analysis\/shadowbox\.ts$/);
  await expect(page.getByTestId('term-doc').first()).toHaveAttribute('href',
    /docs\/recognition\.md#boxing-techniques-techniquests$/);
  await expect(page.locator('[data-constant="EXTENDED"]')).toHaveText('0.85');
  const svg = page.getByTestId('figure').locator('svg');
  const still = await svg.innerHTML();
  await page.getByTestId('figure-at').fill('50');
  await expect(svg).toHaveAttribute('data-at', '0.5');
  await expect(page).toHaveURL(/t=0\.50/);
  expect(await svg.innerHTML()).not.toBe(still);

  const play = page.getByTestId('figure-play');
  await play.click();
  await expect(play).toHaveAttribute('aria-pressed', 'true');
  await expect(svg).not.toHaveAttribute('data-at', '0.5');
  await page.getByTestId('figure-max').click();
  await expect(page.getByTestId('figure-wrap')).toHaveAttribute('data-max', 'true');
  await expect(page).toHaveURL(/max=1/);
  const box = (await page.getByTestId('figure-wrap').boundingBox())!;
  expect(box.width).toBe(page.viewportSize()!.width);
  await expectWideFigure(page, 'figure');
  await expect(page.getByTestId('figure-play')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('figure-play').click();
  await expect(page.getByTestId('figure-play')).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('figure-wrap')).toHaveAttribute('data-max', 'false');
  await page.getByTestId('term-related').first().click();
  await expect(page.getByTestId('term-detail')).toHaveAttribute('data-term', 'score');
});

test('a figure plays by itself, stops off screen, and stands still for reduced motion', async ({
  page,
}) => {
  await page.goto(`${APP}#/slovnik?term=roll`);
  await page.getByTestId('figure').scrollIntoViewIfNeeded();
  const play = page.getByTestId('figure-play');
  if (await play.getAttribute('aria-pressed') === 'false') await play.click();
  await expect(play).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('figure').evaluate((e) => {
    e.style.marginTop = '4000px';
    window.scrollTo(0, 0);
  });
  await expect(play).toHaveAttribute('aria-pressed', 'false');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await expect(play).toHaveAttribute('aria-pressed', 'false');
});

test('the rank comes from the person\'s graded punches, never from the demo', async ({ page }) => {
  await page.goto(APP);
  await expect(page.getByTestId('rank-none')).toBeVisible();
  for (const [source, rank] of [['demo', ''], ['camera', 'ucen']]) {
    await page.evaluate((j) => localStorage.setItem('boxer.journal.v1', j), seed(source, 300, 78));
    await page.reload();
    await expect(page.getByTestId('rank-card')).toHaveAttribute('data-rank', rank);
  }
  await expect(page.getByTestId('rank-next')).toContainText('700');
  await page.getByTestId('rank-link').click();
  await expect(page.getByTestId('term-detail')).toHaveAttribute('data-term', 'rank-ucen');
  await page.goto(`${APP}#/historie?day=2026-12-01&session=graded`);
  await expect(page.getByTestId('block-grade')).toHaveText('Známka 2 · chvalitebně · 78 b');
  await page.getByTestId('fault-link').click();
  await expect(page.getByTestId('term-detail')).toHaveAttribute('data-term', 'guardDown');
  await page.goBack();
  await page.locator('[data-testid="detail-chip"][data-term="bodyHook"]').click();
  await expect(page.getByTestId('term-detail')).toHaveAttribute('data-term', 'bodyHook');
});

// Roadmap R09: the frame rate and the latency decide whether a technique score may be shown.
test('a good signal shows the score, the combination and the stance', async ({ page }) => {
  await page.goto(DEMO);
  await expect(page.getByTestId('last-score')).toBeVisible({ timeout: 15000 });
  await expect(page.getByTestId('score-hidden')).toHaveCount(0);
  await expect(page.getByTestId('stance')).toHaveAttribute('data-term', 'orthodox');
  await expect(page.getByTestId('last-move')).toBeVisible({ timeout: 15000 });
});

for (const [why, query] of [['15 frames per second', 'speed=2'], ['120 ms of latency', 'lag=120']]) {
  test(`${why} hide the score and grade nothing`, async ({ page }) => {
    await page.goto(`${DEMO}&${query}`);
    await expect(page.getByTestId('score-hidden')).toBeVisible({ timeout: 15000 });
    await expect.poll(async () => Number(await page.getByTestId('rep-count')
      .getAttribute('data-count')), { timeout: 20000 }).toBeGreaterThan(4);
    await expect(page.getByTestId('last-score')).toHaveCount(0);
    await page.getByTestId('stop').click();
    await expect(page.getByTestId('auto-saved-item').first()).toBeVisible();
    const details = await page.evaluate(() => JSON.parse(localStorage
      .getItem('boxer.journal.v1')!).sessions.map((s: { blocks: Array<{ detail: object }> }) =>
      s.blocks[0].detail));
    expect(details[0]).toMatchObject({ graded: 0, formPoints: 0 });
    await page.goto(APP);
    await expect(page.getByTestId('rank-none')).toBeVisible();
  });
}

test('a single exercise keeps techniques and grades in its record', async ({ page }) => {
  test.slow();
  await page.goto(`${APP}#/trenink?mode=single&ex=shadowbox&src=demo&demo=techniques&go=1`);
  await expect(page.getByTestId('last-score')).toBeVisible({ timeout: 25000 });
  // The countdown shows techniques too; only the work phase writes them into the run's draft.
  await expect.poll(() => page.evaluate(() => Object.values(localStorage).join()
    .match(/"graded":/)?.length), { timeout: 30000 }).toBe(1);
  await expect(page.getByTestId('last-move')).toBeVisible({ timeout: 15000 });
  await page.getByTestId('end').click();
  await page.getByTestId('end').click();
  await expect(page.getByTestId('final-table').getByTestId('block-grade')).toBeVisible();
  await expect(page.getByTestId('final-table').getByTestId('detail-chip').first()).toBeVisible();
});

test('the words of training and measuring have their own group, with live thresholds', async ({
  page,
}) => {
  await page.goto(`${APP}#/slovnik`);
  await page.getByTestId('group-term').click();
  await expect(page).toHaveURL(/group=term/);
  const entries = page.getByTestId('glossary-entry');
  await expect(entries.first()).toBeVisible();
  const ids = await entries.evaluateAll((els) => els.map((e) => e.getAttribute('data-term')));
  expect(ids).toEqual(expect.arrayContaining(['rep', 'round', 'guard', 'fps', 'oneEuro']));
  await page.goto(`${APP}#/slovnik?term=fps`);
  const term = page.getByTestId('term-detail');
  await expect(term).toHaveAttribute('data-term', 'fps');
  await expect(term.getByTestId('term-signal')).toContainText('Pod 24 snímků za sekundu');
  await expect(term.locator('[data-constant="SCORE_MIN_FPS"]')).toHaveText('24');
  await term.locator('[data-testid="term-related"][data-term="latency"]').click();
  await expect(page.getByTestId('term-detail')).toHaveAttribute('data-term', 'latency');
  await page.goto(`${APP}#/slovnik?term=framing`);
  await expect(page.getByTestId('term-detail').locator('[data-constant="EDGE"]'))
    .not.toHaveText('—');
});
