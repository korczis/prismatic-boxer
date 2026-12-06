import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

// The mobile-first gate in a real browser (rule project.mobile-first): every route at six
// widths from a small phone to a desktop. Nothing scrolls sideways, nothing is wider than the
// viewport, every control takes a fingertip below the lg breakpoint, no text is smaller than
// 14 px, and axe finds no serious or critical violation. The widths are the breakpoints the
// Tailwind theme builds from, plus the two narrowest phones still sold.

export const WIDTHS = [320, 360, 390, 768, 1024, 1440] as const;
export const ROUTES = [
  { name: 'landing', path: './' },
  { name: 'under the hood', path: './projekt/' },
  { name: 'app', path: './app/#/' },
] as const;
/** Below Tailwind's lg breakpoint a pointer is a finger. */
const LG = 1024;
const MIN_TARGET = 44;
const MIN_TEXT = 14;

const axeSource = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'),
  'utf8');

/** What the page does wrong at its current width, as short readable lines. */
async function audit(page: Page, width: number): Promise<string[]> {
  return page.evaluate(({ width, lg, minTarget, minText }) => {
    const out: string[] = [];
    const vw = window.innerWidth;
    const name = (el: Element) => `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}`
      + `${(el as HTMLElement).dataset?.testid ? `[${(el as HTMLElement).dataset.testid}]` : ''}`
      + ` "${(el.textContent ?? '').trim().slice(0, 24)}"`;
    if (document.scrollingElement!.scrollWidth > vw) {
      out.push(`scrolls sideways: ${document.scrollingElement!.scrollWidth} > ${vw}`);
    }
    for (const el of document.body.querySelectorAll('*')) {
      if (!(el as HTMLElement).checkVisibility?.()) continue;
      const r = el.getBoundingClientRect();
      if (r.width > vw + 1) out.push(`wider than the viewport: ${name(el)} ${Math.round(r.width)}`);
    }
    if (width < lg) {
      for (const el of document.querySelectorAll('a, button, input, select, summary')) {
        if (!(el as HTMLElement).checkVisibility?.() || el.closest('.format')) continue;
        const r = el.getBoundingClientRect();
        // A closed drawer sits beside the viewport; its links are judged when it is open.
        if (r.right <= 0 || r.left >= vw) continue;
        if (r.width < minTarget || r.height < minTarget) {
          out.push(`small target: ${name(el)} ${Math.round(r.width)}x${Math.round(r.height)}`);
        }
      }
    }
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const seen = new Set<Element>();
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n.parentElement;
      if (!el || seen.has(el) || !(n.textContent ?? '').trim()) continue;
      seen.add(el);
      if (!el.checkVisibility() || el.closest('svg, [aria-hidden="true"]')) continue;
      const size = parseFloat(getComputedStyle(el).fontSize);
      if (size < minText) out.push(`small text: ${name(el)} ${size}px`);
    }
    return out;
  }, { width, lg: LG, minTarget: MIN_TARGET, minText: MIN_TEXT });
}

/** axe-core's serious and critical violations, as "rule: target" lines. */
async function axe(page: Page): Promise<string[]> {
  await page.addScriptTag({ content: axeSource });
  return page.evaluate(async () => {
    const w = window as unknown as { axe: { run: (c: unknown, o: unknown) => Promise<{
      violations: Array<{ id: string; impact: string; nodes: Array<{ target: string[] }> }>;
    }> } };
    const r = await w.axe.run(document, { resultTypes: ['violations'] });
    return r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .flatMap((v) => v.nodes.slice(0, 3).map((n) => `${v.id}: ${n.target.join(' ')}`));
  });
}

for (const route of ROUTES) {
  for (const width of WIDTHS) {
    test(`${route.name} holds at ${width} px`, async ({ page, isMobile }) => {
      test.skip(isMobile, 'this spec sets its own viewports');
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(route.path);
      await page.waitForLoadState('networkidle');
      // Scroll through the page so lazy images and charts take their final size.
      await page.evaluate(async () => {
        for (let y = 0; y < document.body.scrollHeight; y += 600) {
          window.scrollTo(0, y);
          await new Promise((r) => setTimeout(r, 30));
        }
        window.scrollTo(0, 0);
      });
      expect(await audit(page, width)).toEqual([]);
      expect(await axe(page)).toEqual([]);
    });
  }
}
