import { readdirSync, existsSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { findings, THEMES, WIDTHS } from './mobile-first';

// The repository's one mobile-first and accessibility gate (rule project.mobile-first): every
// page of the build and every view of the app, at six widths, in every theme. The pages are the
// build's own HTML entries and the app's own navigation, so a new one is judged the day it is
// added; the states below are what the navigation cannot list.
const STATES = [
  'app/#/trenink?mode=auto&src=demo&demo=faults&go=1',
  'app/#/trenink?mode=routine&src=demo&go=1',
  'app/#/trenink?mode=auto&src=demo&demo=shadowbox&panel=charts&go=1',
  'app/#/navody?ex=armCircles',
  'app/#/navody?t=1-2-3',
  'app/#/navody?t=leadPivot',
  'app/#/trenink?mode=auto&src=demo&demo=footwork&go=1',
  'app/#/slovnik?term=jab',
  'app/#/plany?plan=boxerska-kondice',
  'app/#/po-porodu?day=den-1',
  'app/#/laborator?max=1',
  'app/#/ar?src=demo&rounds=2&go=1',
  'app/#/analyza?demo=1&drill=fault:guardDown',
  // The entity pages: the hub, an index, and pages with a figure, a demo chart and a journal.
  'app/#/k',
  'app/#/k/fault',
  'app/#/k/technique/jab',
  'app/#/k/metric/wristSpeed',
  'app/#/k/constant/PUSHUP_DOWN',
];

/** The HTML pages of the build, as paths under the site ('' is the landing). */
const entries = () => ['', ...readdirSync('dist', { withFileTypes: true })
  .filter((d) => d.isDirectory() && existsSync(`dist/${d.name}/index.html`))
  .map((d) => `${d.name}/`)];

/** The app's views, read from its navigation. */
async function views(page: Page): Promise<string[]> {
  await page.goto('./app/');
  await page.locator('[data-nav="sidebar"] a').first().waitFor({ state: 'attached' });
  const hrefs = await page.locator('[data-nav="sidebar"] a')
    .evaluateAll((as) => as.map((a) => a.getAttribute('href')!));
  return hrefs.map((h) => `app/${h}`);
}

/** A running training: it changes by the second, so every width judges the same moment of it. */
const live = (url: string) => url.includes('go=1');

/** Opens `url` as a new document. */
async function open(page: Page, url: string): Promise<void> {
  await page.goto('about:blank');
  await page.goto(`./${url}`);
  await page.locator('main h1, main h2').first().waitFor();
  await page.waitForTimeout(live(url) ? 2500 : 500);
}

/** Gives the open page a width and brings lazy images and charts to their size at it. */
async function fit(page: Page, width: number): Promise<void> {
  await page.setViewportSize({ width, height: 900 });
  await page.evaluate(async () => {
    // Charts follow their box in a ResizeObserver, which answers on the next frame.
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    for (let y = 0; y < document.body.scrollHeight; y += 700) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 20));
    }
    window.scrollTo(0, 0);
  });
}

/**
 * The findings of every url at every width, by page and width. A page is opened once, at the
 * narrowest width, and widened: the app and the landing adapt by CSS, ResizeObserver and media
 * query listeners, and nothing is hidden or built by the width a page was opened at. A live one
 * is opened anew for each width. What was judged is kept in the report, as the list `judged`.
 */
async function judge(page: Page, urls: string[]): Promise<Record<string, string[]>> {
  const report: Record<string, string[]> = {};
  const judged: string[] = [];
  for (const url of urls) {
    for (const width of WIDTHS) {
      if (width === WIDTHS[0] || live(url)) {
        await page.setViewportSize({ width, height: 900 });
        await open(page, url);
      }
      await fit(page, width);
      const bad = await findings(page);
      const at = `/${url} at ${width} px`;
      judged.push(at);
      if (bad.length) report[at] = bad;
    }
  }
  await test.info().attach('judged', { body: judged.join('\n'), contentType: 'text/plain' });
  console.log(`mobile first: ${test.info().title}: ${judged.length} pages and widths judged`);
  return report;
}

test.describe('mobile first', () => {
  test.beforeEach(async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'this gate sets its own widths');
    await page.emulateMedia({ reducedMotion: 'reduce' });
  });

  // Three tests a theme rather than one, so that the workers share them.
  for (const theme of THEMES) {
    test.describe(`at every width, ${theme}`, () => {
      test.beforeEach(async ({ page }) => {
        test.setTimeout(600_000);
        await page.addInitScript((t) => localStorage.setItem('color-theme', t), theme);
      });

      test(`every page and view holds, ${theme}`, async ({ page }) => {
        const app = await views(page);
        expect(app).toEqual(expect.arrayContaining(['app/#/plany', 'app/#/navody',
          'app/#/slovnik']));
        expect(await judge(page, [...entries().filter((e) => e !== 'app/'), ...app])).toEqual({});
      });

      test(`every state holds, ${theme}`, async ({ page }) => {
        expect(await judge(page, STATES.filter((s) => !live(s)))).toEqual({});
      });

      test(`every running training holds, ${theme}`, async ({ page }) => {
        expect(await judge(page, STATES.filter(live))).toEqual({});
      });
    });
  }

  // The proof that the gate refuses: the real landing, served with one fault of each kind.
  test('a bad build is refused, each fault by name', async ({ page }) => {
    test.setTimeout(60_000);
    await page.route(/127\.0\.0\.1:\d+\/$/, async (route) => {
      const res = await route.fetch();
      const body = (await res.text()).replace('</main>', '<div data-testid="bad-wide" '
        + 'style="width:900px;height:9px"></div><button data-testid="bad-target" '
        + 'style="width:20px;height:20px">x</button><p data-testid="bad-text" '
        + 'style="font-size:10px">x</p><p id="bad-contrast" style="color:#777;background:#666">'
        + 'unreadable</p></main>');
      await route.fulfill({ response: res, body });
    });
    // At the width the page was opened at, and again after it was widened, as judge() does.
    const report = await judge(page, ['']);
    for (const width of WIDTHS.slice(0, 3)) {
      const bad = report[`/ at ${width} px`].join('\n');
      expect(bad).toMatch(/sideways scroll: \d+ px of content in/);
      expect(bad).toContain('wider than the viewport: div "bad-wide" 900');
      expect(bad).toContain('small target: button "bad-target" 20x20');
      expect(bad).toContain('small text: p "bad-text" 10 px');
      expect(bad).toContain('axe color-contrast [serious]: #bad-contrast');
    }
    // Wider than the bad box and for a mouse: what is left is the text and the contrast.
    const wide = report['/ at 1440 px'].join('\n');
    expect(wide).not.toContain('bad-wide');
    expect(wide).toContain('small text: p "bad-text" 10 px');
    expect(wide).toContain('axe color-contrast [serious]: #bad-contrast');
  });
});
