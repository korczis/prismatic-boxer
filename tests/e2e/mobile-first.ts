import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { withoutLayer } from './a11y';

// What the mobile-first gate measures on a page (rule project.mobile-first), shared by the spec
// that judges every page and the one that proves a bad build is refused.

/** Two small phones, a common one, a tablet, Tailwind's lg and a desktop. */
export const WIDTHS = [320, 360, 390, 768, 1024, 1440] as const;
export const THEMES = ['dark', 'light'] as const;
/** Below Tailwind's lg breakpoint a pointer is a finger. */
export const LG = 1024;
const MIN_TARGET = 44;
const MIN_TEXT = 14;
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];

/** The app's views, read from its navigation. */
export async function views(page: Page): Promise<string[]> {
  await page.goto('./app/');
  await page.locator('[data-nav="sidebar"] a').first().waitFor({ state: 'attached' });
  const hrefs = await page.locator('[data-nav="sidebar"] a')
    .evaluateAll((as) => as.map((a) => a.getAttribute('href')!));
  return hrefs.map((h) => `app/${h}`);
}

/** Layout findings at the current width, one readable line each. */
async function layout(page: Page): Promise<string[]> {
  return page.evaluate(({ lg, minTarget, minText }) => {
    const out: string[] = [];
    const vw = window.innerWidth;
    const shown = (e: Element) => e.checkVisibility({ opacityProperty: true,
      visibilityProperty: true });
    const name = (e: Element) => `${e.tagName.toLowerCase()} "${(e as HTMLElement).dataset?.testid
      ?? ((e.getAttribute('aria-label') ?? e.textContent ?? '').trim().slice(0, 30) || e.id)}"`;
    const scroll = document.scrollingElement!.scrollWidth;
    if (scroll > vw) out.push(`sideways scroll: ${scroll} px of content in ${vw}`);
    for (const e of document.body.querySelectorAll('*')) {
      const w = e.getBoundingClientRect().width;
      if (w > vw + 1 && shown(e)) out.push(`wider than the viewport: ${name(e)} ${Math.round(w)}`);
    }
    for (const tag of ['h1', 'main']) {
      const n = [...document.querySelectorAll(tag)].filter(shown).length;
      if (n !== 1) out.push(`${n} visible ${tag}`);
    }
    if (document.querySelector('[data-nav]') && !document.querySelector('[data-nav] '
      + '[aria-current="page"]')) out.push('the navigation marks no current page');
    if (vw < lg) {
      const controls = 'a[href], button, input, select, textarea, summary, [role="button"]';
      for (const e of document.querySelectorAll(controls)) {
        if (!shown(e) || e.closest('[inert], .sr-only, svg')) continue;
        // A link inside a sentence is exempt (WCAG 2.5.8, inline).
        if (getComputedStyle(e).display === 'inline' && e.closest('p, li, dd')) continue;
        // A box inside its label is hit through the label.
        const r = (e.closest('label') ?? e).getBoundingClientRect();
        if (r.width < minTarget || r.height < minTarget) {
          out.push(`small target: ${name(e)} ${Math.round(r.width)}x${Math.round(r.height)}`);
        }
      }
    }
    const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const seen = new Set<Element>();
    for (let n = texts.nextNode(); n; n = texts.nextNode()) {
      const e = n.parentElement!;
      if (seen.has(e) || !n.textContent!.trim()) continue;
      seen.add(e);
      // A drawing's labels scale with it; every figure opens at full size.
      if (!shown(e) || e.closest('svg')) continue;
      const size = parseFloat(getComputedStyle(e).fontSize);
      if (size < minText) out.push(`small text: ${name(e)} ${size} px`);
    }
    return out;
  }, { lg: LG, minTarget: MIN_TARGET, minText: MIN_TEXT });
}

/** Everything wrong with the page as it stands: layout, then axe (any impact). */
export async function findings(page: Page): Promise<string[]> {
  const axe = await withoutLayer(page, () => new AxeBuilder({ page }).withTags(TAGS).analyze());
  return [...new Set([
    ...await layout(page),
    ...axe.violations.flatMap((v) => v.nodes.map((n) =>
      `axe ${v.id} [${v.impact}]: ${n.target.join(' ')}`)),
  ])];
}
