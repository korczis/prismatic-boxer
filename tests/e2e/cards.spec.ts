import { LOCALES, prefixOf } from '../../src/i18n/scheme.mjs';
import { ROUTES } from '../../src/ui/routes';
import { tileGroups, tiles } from '../../src/landing/tiles';
import { cardFindings, linkFindings } from './cards';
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
  '#/ar?src=demo&rounds=20',
  '#/k/fault',
  '#/k/technique/jab',
  '#/k/exercise/pushups',
  '#/k/session/seeded',
  '#/k/fault/nic',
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

  // One test per route and width, each with its own budget: every route in one test ran past
  // three minutes on a loaded runner (PR #73, run 48413617004). They run in order, so the last
  // one can judge what all of them saw.
  for (const width of WIDTHS) {
    test.describe.serial(`at ${width} px`, () => {
      let cards = 0;
      for (const hash of [...ROUTES.map((r) => `#${r.path}`), ...STATES]) {
        test(`every card of ${hash} is one link that leads somewhere`, async ({ page }) => {
          test.setTimeout(90_000);
          await page.setViewportSize({ width, height: 900 });
          await page.goto(`${APP}${hash}`);
          await page.locator('main h1').first().waitFor();
          const r = await cardFindings(page);
          cards += r.cards;
          expect(r.findings).toEqual([]);
        });
      }
      // The gate saw cards: a selector that matched nothing would pass every page.
      test('the routes held cards at all', () => {
        expect(cards).toBeGreaterThan(20);
      });
    });
  }

  // Plan issue I040: the landing's live cards, group by group, are judged by the same contract.
  for (const width of WIDTHS) {
    test(`every live card of the landing leads into the app, at ${width} px`, async ({ page }) => {
      test.setTimeout(120_000);
      test.skip(process.env.LANDING_ONLY === '1', 'the landing-only build has no app/');
      await page.setViewportSize({ width, height: 900 });
      await page.goto('./?cp=0&cg=exercise');
      await expect(page.locator('#cviky')).toHaveAttribute('data-ready', 'true');
      const all = tiles();
      const report: Record<string, string[]> = {};
      let cards = 0;
      for (const g of tileGroups(all)) {
        await page.getByTestId(`cards-group-${g.id}`).click();
        await expect(page.locator('#cviky [data-tile]:visible')).toHaveCount(g.count);
        const r = await cardFindings(page, '#cviky');
        // The analyses card and the gauge stand under every group.
        expect(r.cards).toBe(g.count + 2);
        cards += g.count;
        if (r.findings.length) report[g.id] = r.findings;
      }
      expect(report).toEqual({});
      expect(cards).toBe(all.length);
      // It judges where an app address leads from here too.
      await page.getByTestId('landing-analyses').evaluate((a: HTMLAnchorElement) => {
        a.href = 'app/#/k/technique/nic';
      });
      expect((await cardFindings(page, '#cviky')).findings)
        .toEqual(['a dead target /k/technique/nic: a "landing-analyses"']);
    });
  }

  // Audit item #9: not only the cards of #cviky but every link of the landing and the project
  // page in both languages (feature, plan and glossary cards, plan pills, news buttons, the
  // sidebar, the footer) leads to a page or route that renders its heading.
  for (const locale of LOCALES) {
    for (const doc of ['', 'projekt/'] as const) {
      const path = `./${prefixOf(locale)}${doc}`;
      test(`every link of ${path} leads to a page that renders its heading`, async ({ page }) => {
        test.setTimeout(300_000);
        test.skip(process.env.LANDING_ONLY === '1', 'the landing-only build has no app/');
        await page.goto(path);
        const r = await linkFindings(page);
        expect(r.findings).toEqual([]);
        // The judge saw the page's links: a selector that matched nothing would pass it.
        expect(r.cards).toBeGreaterThan(doc ? 100 : 250);
      });
    }
  }

  test('a link that leads nowhere is refused, each fault by name', async ({ page }) => {
    await page.goto('./projekt/');
    await page.evaluate(() => {
      const add = (id: string, href: string) => document.body.insertAdjacentHTML('beforeend',
        `<a data-testid="${id}" href="${href}">x</a>`);
      add('bad-anchor', '#no-such-section');
      add('bad-page', '../no-such-page/');
      add('bad-route', '../app/#/nikam');
      add('bad-entity', '../app/#/k/fault/nic');
      add('bad-empty', '#');
      add('ok-app', '../app/');
      add('ok-anchor', '#znalosti');
      add('ok-mail', 'mailto:x@example.org');
      add('ok-file', '../site.webmanifest');
    });
    const bad = (await linkFindings(page, 'body > a[data-testid]')).findings;
    expect(bad).toEqual([
      'no element #no-such-section at /projekt/: a "bad-anchor"',
      'a dead link /no-such-page/: a "bad-page"',
      'a dead route #/nikam: a "bad-route"',
      'a dead target /k/fault/nic: a "bad-entity"',
      'leads nowhere ("#"): a "bad-empty"',
    ]);
  });

  // The proof that the gate refuses: a real page with one bad card of each kind, and good ones
  // it must leave alone. Every style is inline or a class the app uses, so the build has it.
  test('a card that is not one working link is refused, each fault by name', async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 375, height: 900 });
    await page.goto(`${APP}#/knihovna`);
    await page.locator('main h1').first().waitFor();
    const raised: Record<string, string> = {
      'bad-plain': 'border: 1px solid gray; border-radius: 8px; box-shadow: 0 1px 2px #0003',
      'bad-xl': 'background: white; border-radius: 16px; box-shadow: 0 4px 6px rgb(0 0 0 / 0.1)',
      'bad-border-2': 'border: 2px solid gray; border-radius: 12px; box-shadow: 0 1px 3px #000',
      'bad-ring': 'background: white; border-radius: 8px; box-shadow: 0 0 0 1px gray',
    };
    const nested = {
      a: '<a href="#/plany">x</a>', button: '<button type="button">x</button>',
      label: '<label>x</label>', iframe: '<iframe title="x"></iframe>',
      video: '<video controls></video>', edit: '<span contenteditable="true">x</span>',
      checkbox: '<span role="checkbox">x</span>', switch: '<span role="switch">x</span>',
      tab: '<span role="tab">x</span>', menuitem: '<span role="menuitem">x</span>',
    };
    const links: Record<string, string> = {
      'bad-route': '#/nikam', 'bad-ex': '#/navody?ex=nikdo', 'bad-plan': '#/plany?plan=nic',
      'bad-term': '#/slovnik?term=nic', 'bad-kind': '#/k/nic', 'bad-entity': '#/k/fault/nic',
      'bad-hash': '#', 'bad-empty': '',
      'bad-script': 'javascript:void 0', 'bad-link': '../no-such-page/',
      'ok-route': '#/plany?plan=boxerska-kondice', 'ok-entity': '#/k/fault/shallow',
    };
    await page.evaluate(({ raised: r, nested: n, links: l }) => {
      const pad = 'display: block; padding: 24px';
      const app = document.getElementById('app')!;
      const add = (html: string) => app.insertAdjacentHTML('beforeend', html);
      for (const [id, css] of Object.entries(r)) {
        add(`<div data-testid="${id}" style="padding: 24px; ${css}">a box</div>`);
      }
      add(`<div data-testid="ok-flat" style="padding: 24px; border: 1px solid gray;
        border-radius: 8px; box-shadow: 0 0 0 0 rgba(0, 0, 0, 0)">a flat section</div>`);
      for (const [id, inner] of Object.entries(n)) {
        // Built by hand: the parser would close the outer link before an inner one.
        add(`<a data-card href="#/plany" data-testid="bad-nested-${id}" style="${pad}">plans</a>`);
        const box = document.createElement('span');
        box.innerHTML = inner;
        app.lastElementChild!.append(box);
      }
      for (const [id, to] of Object.entries(l)) {
        add(`<a data-card href="${to}" data-testid="${id}" style="${pad}">there</a>`);
      }
      add(`<div data-card data-testid="bad-div" style="${pad}">a div card</div>
        <a data-card href="#/plany" data-testid="bad-small" style="display: inline-block">x</a>
        <a data-card href="#/plany" data-testid="bad-name" style="${pad}"
          ><span aria-hidden="true">x</span></a>
        <a data-card href="#/plany" data-testid="ok-title" title="Plány" style="${pad}"></a>
        <span id="card-name">Plány</span>
        <a data-card href="#/plany" data-testid="ok-labelled" aria-labelledby="card-name"
          style="${pad}"></a>
        <a data-card href="#/plany" data-testid="bad-focus"
          style="${pad}; outline: none; box-shadow: none">no ring</a>
        <button type="button" data-card data-testid="bad-button" style="${pad}">nothing</button>
        <button type="button" data-card data-testid="bad-button-route" style="${pad}"
          onclick="location.hash = '#/nikam'">dead</button>
        <details><summary>more</summary><div data-card data-testid="bad-folded"
          style="${pad}">folded</div></details>`);
      // A card drawn late, as a lazy chart or a list would be.
      setTimeout(() => add(`<div data-card data-testid="bad-late" style="${pad}">late</div>`), 250);
    }, { raised, nested, links });
    const bad = (await cardFindings(page)).findings;
    const all = bad.join('\n');
    for (const id of Object.keys(raised)) {
      expect(bad).toContain(`a raised surface without data-card: div "${id}"`);
      expect(bad).toContain(`not one link or button: div "${id}"`);
    }
    for (const id of Object.keys(nested)) {
      expect(bad).toContain(`a control inside the card: a "bad-nested-${id}"`);
    }
    for (const line of [
      'not one link or button: div "bad-div"',
      'not one link or button: div "bad-folded"',
      'not one link or button: div "bad-late"',
      'a dead route #/nikam: a "bad-route"',
      'a dead target ex=nikdo: a "bad-ex"',
      'a dead target plan=nic: a "bad-plan"',
      'a dead target term=nic: a "bad-term"',
      'a dead target /k/nic: a "bad-kind"',
      'a dead target /k/fault/nic: a "bad-entity"',
      'leads nowhere ("#"): a "bad-hash"',
      'leads nowhere (""): a "bad-empty"',
      'leads nowhere ("javascript:void 0"): a "bad-script"',
      'a dead link /no-such-page/: a "bad-link"',
      'no accessible name: a "bad-name"',
      'no visible focus: a "bad-focus"',
      'leads nowhere (pressed): button "bad-button"',
      'a dead route #/nikam: button "bad-button-route"',
    ]) expect(bad).toContain(line);
    expect(all).toMatch(/small target: a "bad-small" \d+x\d+/);
    expect(all).not.toMatch(/"ok-|library-item/);
  });
});
