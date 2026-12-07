import type { Page } from '@playwright/test';
import { routeOf } from '../../src/ui/routes';

// The card contract (docs/testing.md "Cards"), judged on a page as it stands. Shared by the gate
// that visits every route (cards.spec.ts) and the test that proves a bad card is refused.
//
// A card is an element in #main that carries `data-card`, or wears the Pro card's elevation: a
// rounded, bordered surface with a shadow. Every card must be
//   1. one `<a href>` or `<button>` itself (data-card on that element),
//   2. named (its text or aria-label),
//   3. free of other controls inside (a link in a link is no link),
//   4. ringed on keyboard focus (a focus or focus-visible ring or outline class),
//   5. at least 44 x 44 CSS px,
//   6. leading somewhere: a hash address to a route of src/ui/routes.ts, any other address to
//      a file the site serves.
// A surface that holds controls, a chart or a form is no card: it is a flat section (PANEL).

export const MIN_TARGET = 44;

export interface CardReport {
  cards: number;
  findings: string[];
}

export async function cardFindings(page: Page): Promise<CardReport> {
  const seen = await page.evaluate((min) => {
    const out: string[] = [];
    const links: Array<[string, string]> = [];
    const root = document.getElementById('main') ?? document.body;
    const elevated = (e: Element) => e.classList.contains('rounded-lg')
      && e.classList.contains('border') && [...e.classList].some((c) => /^shadow(?:-\w+)?$/.test(c)
        && c !== 'shadow-none');
    const name = (e: Element) => (e.getAttribute('aria-label') ?? e.textContent ?? '')
      .replace(/\s+/g, ' ').trim();
    const who = (e: Element) => `${e.tagName.toLowerCase()} "${(e as HTMLElement).dataset.testid
      ?? name(e).slice(0, 40)}"`;
    const cards = [...root.querySelectorAll('*')]
      .filter((e) => (e.hasAttribute('data-card') || elevated(e)) && e.checkVisibility());
    for (const c of cards) {
      const tag = c.tagName.toLowerCase();
      if (!c.hasAttribute('data-card')) out.push(`an elevated surface without data-card: ${who(c)}`);
      const link = tag === 'a' && c.hasAttribute('href');
      if (!link && tag !== 'button') {
        out.push(`not one link or button: ${who(c)}`);
        continue;
      }
      if (!name(c)) out.push(`no accessible name: ${who(c)}`);
      if (c.querySelector('a, button, input, select, textarea, summary, [tabindex], '
        + '[role="button"], [role="link"]')) out.push(`a control inside the card: ${who(c)}`);
      if (![...c.classList].some((k) => /(?:^|:)focus(?:-visible)?:(?:ring|outline)/.test(k))) {
        out.push(`no focus-visible style: ${who(c)}`);
      }
      const r = c.getBoundingClientRect();
      if (r.width < min || r.height < min) {
        out.push(`small target: ${who(c)} ${Math.round(r.width)}x${Math.round(r.height)}`);
      }
      if (link) links.push([who(c), (c as HTMLAnchorElement).href]);
    }
    return { cards: cards.length, out, links, here: location.href };
  }, MIN_TARGET);
  const findings = [...seen.out];
  const here = new URL(seen.here);
  const served = new Map<string, boolean>();
  // A server with a fallback (vite preview, an SPA host) answers a missing page with 200 and
  // its root page; such an answer is a dead link too. Pages answers 404.
  const missing = await page.request.get(new URL('/__boxer-no-such-page__/', here).href);
  const fallback = missing.ok() ? await missing.text() : null;
  const alive = async (doc: string) => {
    const res = await page.request.get(doc);
    return res.ok() && (fallback === null || new URL(doc).pathname === '/'
      || (await res.text()) !== fallback);
  };
  for (const [who, href] of seen.links) {
    const url = new URL(href);
    if (url.origin === here.origin && url.pathname === here.pathname) {
      if (!routeOf(url.hash)) findings.push(`a dead route ${url.hash || '(none)'}: ${who}`);
      continue;
    }
    if (url.origin !== here.origin) continue;
    const doc = url.href.replace(/#.*$/, '');
    if (!served.has(doc)) served.set(doc, await alive(doc));
    if (!served.get(doc)) findings.push(`a dead link ${url.pathname}: ${who}`);
  }
  return { cards: seen.cards, findings: [...new Set(findings)] };
}
