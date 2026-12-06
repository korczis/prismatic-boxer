import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

// Accessibility and mobile-first, measured on the built pages (rule project.a11y-measured): axe
// (WCAG 2.2 A and AA, and its best practices), no sideways scroll, controls a thumb can hit, one
// h1 and one main, the current page marked in the navigation. The app's pages come from its own
// navigation, so a new page is judged the day it is added.

const WIDTHS = [360, 390, 768, 1280] as const;
const THEMES = ['dark', 'light'] as const;
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];
/** Below this width the page is used by thumb: a control is at least this big (CSS px). */
const TOUCH_WIDTH = 768;
const TOUCH = 44;

/** Views the navigation does not list: a training in progress, and one that names faults. */
const STATES = [
  'app/#/trenink?mode=auto&src=demo&demo=faults&go=1',
  'app/#/trenink?mode=routine&src=demo&go=1',
];

async function appPages(page: Page): Promise<string[]> {
  await page.goto('/app/');
  await page.locator('main h1').first().waitFor();
  const hrefs = await page.locator('nav a[href^="#/"], aside a[href^="#/"]')
    .evaluateAll((as) => as.map((a) => a.getAttribute('href')!));
  return [...new Set(hrefs.map((h) => `app/${h.split('?')[0]}`))];
}

/** Everything wrong with the page as it stands, one line each. */
async function findings(page: Page, width: number): Promise<string[]> {
  const axe = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  const out = axe.violations.flatMap((v) => v.nodes.map((n) =>
    `${v.id} [${v.impact}] ${n.target.join(' ')}`));
  return out.concat(await page.evaluate(({ touch, min }) => {
    const bad: string[] = [];
    const root = document.documentElement;
    if (root.scrollWidth > root.clientWidth) {
      bad.push(`sideways scroll: ${root.scrollWidth} px of content in ${root.clientWidth}`);
    }
    const shown = (e: Element) => (e as HTMLElement).checkVisibility({
      checkOpacity: true, checkVisibilityCSS: true,
    });
    const count = (q: string) => [...document.querySelectorAll(q)].filter(shown).length;
    if (count('h1') !== 1) bad.push(`${count('h1')} visible h1`);
    if (count('main') !== 1) bad.push(`${count('main')} visible main`);
    if (!touch) return bad;
    for (const e of document.querySelectorAll('a[href], button, input, select, textarea')) {
      if (!shown(e) || e.closest('[inert], [aria-hidden="true"], .sr-only, svg')) continue;
      // A link inside a sentence is exempt (WCAG 2.5.8, inline); a labelled box counts with it.
      if (getComputedStyle(e).display === 'inline' && e.closest('p, li, dd, figcaption')) continue;
      const box = (e.closest('label') ?? e).getBoundingClientRect();
      if (box.width < 2 || (box.width >= min && box.height >= min)) continue;
      const name = (e.getAttribute('aria-label') ?? e.textContent ?? '').trim().slice(0, 30);
      const id = (e as HTMLElement).dataset.testid ?? e.id;
      bad.push(`small target: ${e.tagName.toLowerCase()} "${name || id}" `
        + `${Math.round(box.width)}x${Math.round(box.height)}`);
    }
    return bad;
  }, { touch: width < TOUCH_WIDTH, min: TOUCH }));
}

for (const theme of THEMES) {
  for (const width of WIDTHS) {
    test(`every page is accessible at ${width} px, ${theme}`, async ({ page }, info) => {
      test.skip(info.project.name !== 'desktop', 'sets its own widths');
      test.setTimeout(180_000);
      await page.setViewportSize({ width, height: width < TOUCH_WIDTH ? 780 : 900 });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.addInitScript((t) => localStorage.setItem('color-theme', t), theme);
      const report: Record<string, string[]> = {};
      for (const url of ['', ...await appPages(page), ...STATES]) {
        await page.goto('about:blank');
        await page.goto(`/${url}`);
        await page.locator('main h1, main h2').first().waitFor();
        await page.waitForTimeout(url.includes('go=1') ? 2500 : 700);
        const bad = [...new Set(await findings(page, width))];
        if (url.startsWith('app/') && await page.locator('[aria-current="page"]').count() === 0) {
          bad.push('the navigation marks no current page');
        }
        if (bad.length) report[`/${url}`] = bad;
      }
      await info.attach('findings', {
        body: JSON.stringify(report, null, 2), contentType: 'application/json',
      });
      expect(report).toEqual({});
    });
  }
}
