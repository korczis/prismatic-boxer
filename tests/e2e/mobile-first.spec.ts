import { readdirSync, existsSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { findings, THEMES, WIDTHS } from './mobile-first';

// The repository's one mobile-first and accessibility gate (rule project.mobile-first): every
// page of the build and every view of the app, at six widths, dark and light. The pages are the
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

/** Opens `url` as a new document and brings lazy images and charts to their final size. */
async function open(page: Page, url: string): Promise<void> {
  await page.goto('about:blank');
  await page.goto(`./${url}`);
  await page.locator('main h1, main h2').first().waitFor();
  await page.waitForTimeout(url.includes('go=1') ? 2500 : 500);
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 700) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 20));
    }
    window.scrollTo(0, 0);
  });
}

test.describe('mobile first', () => {
  test.beforeEach(async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'this gate sets its own widths');
    await page.emulateMedia({ reducedMotion: 'reduce' });
  });

  for (const theme of THEMES) {
    for (const width of WIDTHS) {
      test(`every page holds at ${width} px, ${theme}`, async ({ page }) => {
        test.setTimeout(300_000);
        await page.setViewportSize({ width, height: 900 });
        await page.addInitScript((t) => localStorage.setItem('color-theme', t), theme);
        const app = await views(page);
        expect(app).toEqual(expect.arrayContaining(['app/#/plany', 'app/#/navody', 'app/#/slovnik']));
        const report: Record<string, string[]> = {};
        for (const url of [...entries().filter((e) => e !== 'app/'), ...app, ...STATES]) {
          await open(page, url);
          const bad = await findings(page);
          if (bad.length) report[`/${url}`] = bad;
        }
        expect(report).toEqual({});
      });
    }
  }

  // The proof that the gate refuses: the real landing, served with one fault of each kind.
  test('a bad build is refused, each fault by name', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 900 });
    await page.route(/127\.0\.0\.1:\d+\/$/, async (route) => {
      const res = await route.fetch();
      const body = (await res.text()).replace('</main>', '<div data-testid="bad-wide" '
        + 'style="width:900px;height:9px"></div><button data-testid="bad-target" '
        + 'style="width:20px;height:20px">x</button><p data-testid="bad-text" '
        + 'style="font-size:10px">x</p><p id="bad-contrast" style="color:#777;background:#666">'
        + 'unreadable</p></main>');
      await route.fulfill({ response: res, body });
    });
    await open(page, '');
    const bad = (await findings(page)).join('\n');
    expect(bad).toMatch(/sideways scroll: \d+ px of content in/);
    expect(bad).toContain('wider than the viewport: div "bad-wide" 900');
    expect(bad).toContain('small target: button "bad-target" 20x20');
    expect(bad).toContain('small text: p "bad-text" 10 px');
    expect(bad).toContain('axe color-contrast [serious]: #bad-contrast');
  });
});
