import { expectUsable, onItsDevice } from './a11y';
import { expect, test } from './fixtures';

const APP = 'app/';
const FOOTWORK = `${APP}#/trenink?mode=auto&src=demo&demo=footwork&go=1`;

/** The footwork and pivots the demo programme `footwork` shows, in the order it shows them. */
const MOVES = ['stepForward', 'stepBack', 'stepLeft', 'stepRight', 'leadPivot', 'rearPivot',
  'checkHook', 'switchStance', 'shuffle', 'pendulum', 'angleStep', 'circling'];

// The demo athlete steps, pivots and switches through the training view on a fake clock: the
// live technique line names every move from the feet, and the saved record counts them.
for (const viewport of [{ width: 375, height: 812 }, { width: 1280, height: 800 }]) {
  test(`the training view names the demo athlete's footwork at ${viewport.width} px`, async ({
    page, isMobile,
  }) => {
    onItsDevice(isMobile, viewport.width);
    test.slow();
    await page.setViewportSize(viewport);
    await page.clock.install();
    await page.goto(FOOTWORK);
    const seen = new Set<string>();
    const combos = new Set<string>();
    for (let t = 0; t < 63000; t += 400) {
      await page.clock.runFor(400);
      const terms = await page.locator('[data-testid="last-move"]')
        .evaluateAll((els) => els.map((e) => e.getAttribute('data-term') ?? ''));
      for (const term of terms) (term.includes('-') ? combos : seen).add(term);
    }
    expect([...seen].sort()).toEqual(expect.arrayContaining([...MOVES].sort()));
    expect([...combos]).toEqual(expect.arrayContaining(['1-2-pivot', '1-back']));
    // The live step and pivot timeline: a chart of the last moves and the newest as chips.
    await expect(page.getByTestId('footwork-timeline')).toBeVisible();
    await expect(page.getByTestId('footwork-chart').locator('canvas')).toBeVisible();
    await expect(page.getByTestId('footwork-chart')).toHaveAttribute('aria-label',
      /Kroky a otočky: \d+, naposledy /);
    const chips = page.getByTestId('footwork-chip');
    expect(await chips.count()).toBeGreaterThan(0);
    expect(await chips.count()).toBeLessThanOrEqual(6);
    await expectUsable(page);

    await page.getByTestId('stop').click();
    await expect(page.getByTestId('auto-saved-item').first()).toBeVisible();
    // Every saved record's detail, summed: a pause between drills may close one and open another.
    const detail = await page.evaluate(() => {
      const sum: Record<string, number> = {};
      const j = JSON.parse(localStorage.getItem('boxer.journal.v1')!) as {
        sessions: Array<{ blocks: Array<{ detail?: Record<string, number> }> }> };
      for (const s of j.sessions) {
        for (const b of s.blocks) {
          for (const [k, v] of Object.entries(b.detail ?? {})) sum[k] = (sum[k] ?? 0) + v;
        }
      }
      return sum;
    });
    for (const m of ['stepLeft', 'leadPivot', 'switchStance']) expect(detail[m], m).toBeGreaterThan(0);

    // A move on the timeline leads to its guide.
    await page.goto(FOOTWORK);
    await page.clock.runFor(8000);
    const chip = page.getByTestId('footwork-chip').first();
    const move = await chip.getAttribute('data-move');
    await chip.click();
    await expect(page.getByTestId('technique-guide')).toHaveAttribute('data-id', move!);

    // A move leads to its glossary entry, which says how reliable its reading is.
    await page.goto(`${APP}#/slovnik?term=leadPivot`);
    await expect(page.getByTestId('term-detail')).toHaveAttribute('data-term', 'leadPivot');
    await expect(page.getByTestId('term-detail')).toContainText('Otočka na přední noze');
    await expectUsable(page);
  });
}
