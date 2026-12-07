import { ROUTES } from '../../src/ui/routes';
import { cardFindings } from './cards';
import { expect, test } from './fixtures';

// The card gate (docs/testing.md "Cards"): every card on every route of the route table and on
// the states the navigation cannot list is one link or button that leads somewhere. Blocking:
// a card that is not clickable fails the suite. Widths: a phone and a desktop.

const APP = 'app/';

/** A journal with one session, so the overview, the history and its day have cards to show. */
const JOURNAL = JSON.stringify({
  version: 1, goal: { daysPerWeek: 3 }, routines: [],
  sessions: [{
    id: 'seeded', startedAt: '2026-12-01T08:30:00.000Z', day: '2026-12-01', source: 'demo',
    hash: 'seed',
    blocks: [{ exercise: 'pushups', sets: 2, workMs: 60000, restMs: 30000, reps: 20,
      detail: {}, faults: { hipsSag: 1 } }],
    totals: { workMs: 60000, restMs: 30000, reps: 20, sets: 2, workIncomplete: false },
  }],
});

/** What the navigation cannot list: details, a running training, a 404. */
const STATES = [
  '#/plany?plan=boxerska-kondice',
  '#/navody?ex=pushups',
  '#/slovnik?term=jab',
  '#/historie?day=2026-12-01',
  '#/historie?day=2026-12-01&session=seeded',
  '#/trenink?mode=auto&src=demo&demo=demo&go=1',
  '#/neexistuje',
];

const WIDTHS = [375, 1280] as const;

test.describe('cards', () => {
  test.beforeEach(async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'this gate sets its own widths');
    await page.addInitScript((j) => {
      if (!localStorage.getItem('boxer.journal.v1')) localStorage.setItem('boxer.journal.v1', j);
    }, JOURNAL);
  });

  for (const width of WIDTHS) {
    test(`every card on every route is one link that leads somewhere, at ${width} px`, async ({
      page,
    }) => {
      test.setTimeout(180_000);
      await page.setViewportSize({ width, height: 900 });
      const report: Record<string, string[]> = {};
      let cards = 0;
      for (const hash of [...ROUTES.map((r) => `#${r.path}`), ...STATES]) {
        await page.goto('about:blank');
        await page.goto(`${APP}${hash}`);
        await page.locator('main h1').first().waitFor();
        await page.waitForTimeout(400);
        const r = await cardFindings(page);
        cards += r.cards;
        if (r.findings.length) report[hash] = r.findings;
      }
      expect(report).toEqual({});
      // The gate saw cards: a selector that matched nothing would pass every page.
      expect(cards).toBeGreaterThan(20);
    });
  }

  // The proof that the gate refuses: a real page with one bad card of each kind.
  test('a card that is not one working link is refused, each fault by name', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 900 });
    await page.goto(`${APP}#/knihovna`);
    await page.locator('main h1').first().waitFor();
    await page.evaluate(() => {
      document.getElementById('app')!.insertAdjacentHTML('beforeend', `
        <div class="rounded-lg border shadow-sm p-6" data-testid="bad-plain">a plain box</div>
        <div data-card class="p-6" data-testid="bad-div">a div card</div>
        <a data-card href="#/nikam" class="block p-6 focus-visible:ring-4"
          data-testid="bad-route">dead</a>
        <a data-card href="#/plany" class="block p-6" data-testid="bad-nested">plans
          <button type="button">start</button></a>
        <a data-card href="#/plany" class="inline-block focus:ring-2" data-testid="bad-small"
          >x</a>
        <a data-card href="#/plany" class="block p-6 focus:ring-2" data-testid="bad-name"
          ><svg aria-hidden="true" width="40" height="40"></svg></a>
        <a data-card href="../no-such-page/" class="block p-6 focus:ring-2"
          data-testid="bad-link">gone</a>`);
    });
    const bad = (await cardFindings(page)).findings.join('\n');
    expect(bad).toContain('an elevated surface without data-card: div "bad-plain"');
    expect(bad).toContain('not one link or button: div "bad-plain"');
    expect(bad).toContain('not one link or button: div "bad-div"');
    expect(bad).toContain('a dead route #/nikam: a "bad-route"');
    expect(bad).toContain('a control inside the card: a "bad-nested"');
    expect(bad).toContain('no focus-visible style: a "bad-nested"');
    expect(bad).toMatch(/small target: a "bad-small" \d+x\d+/);
    expect(bad).toContain('no accessible name: a "bad-name"');
    expect(bad).toContain('a dead link /no-such-page/: a "bad-link"');
    expect(bad).not.toContain('library-item');
  });
});
