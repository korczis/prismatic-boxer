import type { Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { entryById } from '../../src/analysis/glossary';
import { parseEntityPath } from '../../src/entities/route';
import { routeOf } from '../../src/ui/routes';
import { EXERCISES } from '../../src/vision/types';

// The card contract (docs/testing.md "Cards"), judged on a page of the app as it stands. Shared
// by the gate that visits every route (cards.spec.ts) and the test that proves a bad card is
// refused. It judges what the browser computed, not class names.
//
// A card is an element in #main (or the given root: the landing's #cviky) that carries `data-card`, or looks raised: a surface of at least
// 64 x 64 px with rounded corners, a border or a background, and a shadow or a ring. Every card
// must be
//   1. one `<a href>` or `<button>` itself (data-card on that element),
//   2. named (aria-labelledby, aria-label, its text, an image's alt or its title),
//   3. free of other controls inside (a link in a link is no link),
//   4. visibly changed by keyboard focus (an outline or a ring the browser draws),
//   5. at least 44 x 44 CSS px,
//   6. leading somewhere: a hash address to a route of src/ui/routes.ts whose exercise, plan,
//      term or entity exists, any other address to a file the site serves; a button, when pressed, to
//      such an address.
// A surface that holds controls, a chart or a form is no card: it is a flat section (PANEL).

export const MIN_TARGET = 44;
/** Smaller raised things are chips and markers. */
const MIN_SURFACE = 64;

const CONTROLS = ['a', 'button', 'input', 'select', 'textarea', 'summary', 'label', 'iframe',
  'video[controls]', 'audio[controls]', '[contenteditable]:not([contenteditable="false"])',
  '[tabindex]', ...['button', 'link', 'checkbox', 'switch', 'radio', 'tab', 'menuitem', 'option',
    'slider', 'textbox', 'combobox'].map((r) => `[role="${r}"]`)].join(', ');

// Read as a file: Playwright's loader does not import JSON the way the app does.
const PLANS = (JSON.parse(readFileSync(new URL('../../src/workout/plans.json', import.meta.url),
  'utf8')) as { plans: Array<{ id: string }> }).plans.map((p) => p.id);

/** What an address may name, by its query key: the tables the views look it up in. */
const NAMES: Record<string, (id: string) => boolean> = {
  ex: (id) => (EXERCISES as readonly string[]).includes(id),
  plan: (id) => PLANS.includes(id),
  term: (id) => entryById(id) !== undefined,
};

/** The ids a kind's own index page (#/k/<kind>) lists, null for an unknown kind; asked once. */
const listed = new Map<string, Set<string> | null>();

async function idsOf(page: Page, app: string, kind: string): Promise<Set<string> | null> {
  const known = listed.get(kind);
  if (known !== undefined) return known;
  const tab = await page.context().newPage();
  await tab.goto(`${app}#/k/${kind}`);
  await tab.locator('[data-testid="entity-index"], [data-testid="entity-missing"]').waitFor();
  const ids = await tab.getByTestId('entity-index').count() === 0 ? null
    : new Set(await tab.getByTestId('entity-card').evaluateAll((as) =>
      as.map((a) => (a as HTMLElement).dataset.id!)));
  await tab.close();
  listed.set(kind, ids);
  return ids;
}

/** An entity address names a kind and a row of its table (a session: of this journal). */
async function entityExists(page: Page, app: string, path: string): Promise<boolean> {
  const { kind, id } = parseEntityPath(path) ?? {};
  if (!kind) return true;
  const ids = await idsOf(page, app, kind);
  return ids !== null && (id === undefined || ids.has(id));
}

/** What is wrong with an address of the app, or null: its route and everything it names exist. */
async function deadHash(page: Page, url: URL): Promise<string | null> {
  const { hash } = url;
  if (!hash.startsWith('#/') || !routeOf(hash)) return `a dead route ${hash || '(none)'}`;
  const path = hash.slice(1).replace(/\?.*$/, '');
  if (!await entityExists(page, url.href.replace(/#.*$/, ''), path)) return `a dead target ${path}`;
  for (const [key, id] of new URLSearchParams(hash.split('?')[1] ?? '')) {
    if (NAMES[key] && !NAMES[key](id)) return `a dead target ${key}=${id}`;
  }
  return null;
}

export interface CardReport {
  cards: number;
  findings: string[];
}

/** Unfolds every disclosure and waits (at most 3 s) until nothing more is drawn into the root. */
async function settle(page: Page, root: string): Promise<void> {
  let last = -1;
  for (let same = 0, i = 0; same < 4 && i < 30; i++) {
    const n = await page.evaluate((r) => {
      const main = document.querySelector(r)!;
      for (const d of main.querySelectorAll('details')) d.open = true;
      return main.querySelectorAll('*').length;
    }, root);
    same = n === last ? same + 1 : 0;
    last = n;
    await page.waitForTimeout(100);
  }
}

export async function cardFindings(page: Page, within = '#main'): Promise<CardReport> {
  await settle(page, within);
  // The last input is the keyboard's, so focus() below shows what a keyboard user sees.
  await page.keyboard.press('Tab');
  const seen = await page.evaluate(({ min, surface, controls, where }) => {
    const out: string[] = [];
    const links: Array<[string, string]> = [];
    const buttons: string[] = [];
    const root = document.querySelector(where)!;
    (document.activeElement as HTMLElement | null)?.blur();
    // A transition would show the style a moment later than it is read.
    const still = document.createElement('style');
    still.textContent = '*, *::before, *::after { transition: none !important; }';
    document.head.append(still);

    /** The shadows that are drawn: Tailwind also lists empty, fully transparent ones. */
    const shadows = (s: CSSStyleDeclaration) => s.boxShadow.split(/,(?![^(]*\))/)
      .map((x) => x.trim())
      .filter((x) => x !== 'none' && !/inset/.test(x) && /[1-9]/.test(x.replace(/^[^)]*\)/, ''))
        && !/rgba\([^)]*, 0\)|\/ 0\)|^transparent/.test(x));
    const raised = (e: Element) => {
      const r = e.getBoundingClientRect();
      if (r.width < surface || r.height < surface) return false;
      const s = getComputedStyle(e);
      const filled = !/^(?:rgba\(.*, 0\)|transparent)$/.test(s.backgroundColor);
      return parseFloat(s.borderTopLeftRadius) >= 6 && shadows(s).length > 0
        && (filled || parseFloat(s.borderTopWidth) > 0);
    };
    const text = (e: Element | null): string => {
      if (!e) return '';
      const own = [...e.childNodes].map((n) => {
        if (n.nodeType === Node.TEXT_NODE) return n.textContent ?? '';
        if (!(n instanceof Element) || n.getAttribute('aria-hidden') === 'true') return '';
        return n.getAttribute('aria-label') ?? n.getAttribute('alt') ?? text(n);
      });
      return own.join(' ').replace(/\s+/g, ' ').trim();
    };
    const name = (e: Element) => (e.getAttribute('aria-labelledby') ?? '').split(/\s+/)
      .filter(Boolean).map((id) => text(document.getElementById(id))).join(' ').trim()
      || e.getAttribute('aria-label')?.trim() || text(e) || e.getAttribute('title')?.trim() || '';
    const who = (e: Element) => `${e.tagName.toLowerCase()} "${(e as HTMLElement).dataset.testid
      ?? name(e).slice(0, 40)}"`;
    const look = (e: Element) => {
      const s = getComputedStyle(e);
      const outline = s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0
        && !/rgba\(.*, 0\)|transparent/.test(s.outlineColor);
      return { outline: outline ? `${s.outlineStyle} ${s.outlineWidth} ${s.outlineColor}` : '',
        shadow: shadows(s).join(', ') };
    };

    // A big button or field with a shadow is a control and says so; only a surface can pretend.
    const cards = [...root.querySelectorAll('*')].filter((e) => e.checkVisibility()
      && (e.hasAttribute('data-card') || (!e.matches('button, input, select, textarea')
        && raised(e))));
    for (const c of cards) {
      const tag = c.tagName.toLowerCase();
      if (!c.hasAttribute('data-card')) out.push(`a raised surface without data-card: ${who(c)}`);
      const link = tag === 'a' && c.hasAttribute('href');
      if (!link && tag !== 'button') {
        out.push(`not one link or button: ${who(c)}`);
        continue;
      }
      if (!name(c)) out.push(`no accessible name: ${who(c)}`);
      if (c.querySelector(controls)) out.push(`a control inside the card: ${who(c)}`);
      const before = look(c);
      (c as HTMLElement).focus({ preventScroll: true });
      const after = look(c);
      (c as HTMLElement).blur();
      if (!(after.outline && after.outline !== before.outline)
        && !(after.shadow && after.shadow !== before.shadow)) {
        out.push(`no visible focus: ${who(c)}`);
      }
      const r = c.getBoundingClientRect();
      if (r.width < min || r.height < min) {
        out.push(`small target: ${who(c)} ${Math.round(r.width)}x${Math.round(r.height)}`);
      }
      const raw = c.getAttribute('href')?.trim() ?? '';
      if (!link) buttons.push(who(c));
      else if (/^(?:#?|javascript:.*)$/i.test(raw)) out.push(`leads nowhere ("${raw}"): ${who(c)}`);
      else links.push([who(c), (c as HTMLAnchorElement).href]);
    }
    still.remove();
    return { cards: cards.length, out, links, buttons, here: location.href };
  }, { min: MIN_TARGET, surface: MIN_SURFACE, controls: CONTROLS, where: within });
  const findings = [...seen.out];
  const here = new URL(seen.here);
  // A button's destination is where the page is after pressing it.
  for (const [i, who] of seen.buttons.entries()) {
    await page.locator(`${within} button[data-card]:visible`).nth(i).evaluate((b) => {
      (b as HTMLElement).click();
    });
    await page.waitForURL((u) => u.href !== here.href, { timeout: 1000 }).catch(() => undefined);
    if (page.url() === here.href) {
      findings.push(`leads nowhere (pressed): ${who}`);
      continue;
    }
    seen.links.push([who, page.url()]);
    await page.goBack();
    await settle(page, within);
  }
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
    if (url.origin !== here.origin) continue;
    // The app's address, from its own pages or from another page of the site (the landing).
    const own = url.pathname === here.pathname;
    if (own || (url.pathname.endsWith('/app/') && url.hash)) {
      const dead = await deadHash(page, url);
      if (dead) findings.push(`${dead}: ${who}`);
      if (own) continue;
    }
    const doc = url.href.replace(/#.*$/, '');
    if (!served.has(doc)) served.set(doc, await alive(doc));
    if (!served.get(doc)) findings.push(`a dead link ${url.pathname}: ${who}`);
  }
  return { cards: seen.cards, findings: [...new Set(findings)] };
}

/**
 * Every link of a page, not only its cards (audit item #9): each internal address leads to a
 * page or route that renders its heading. An in-page anchor names an element of the page; an
 * app address passes deadHash and its route draws `main h1` (one visit per route path); any
 * other address of the site is served, is not the server's fallback, carries an `<h1>` or
 * `<h2>` when it is a page, and holds the element its anchor names. Addresses on other hosts are
 * scripts/links.mjs's (`node scripts/links.mjs --check` in CI).
 */
export async function linkFindings(page: Page, within = 'body'): Promise<CardReport> {
  const seen = await page.locator(within).evaluateAll((roots) => roots.flatMap((r) => (r
    .matches('a[href]') ? [r] : [...r.querySelectorAll('a[href]')])).map((a) => ({
    who: `a "${(a as HTMLElement).dataset.testid ?? (a.textContent ?? '').replace(/\s+/g, ' ')
      .trim().slice(0, 40)}"`,
    // An SVG link's `href` is no string: resolve the attribute the way the browser follows it.
    raw: a.getAttribute('href')!.trim(), href: new URL(a.getAttribute('href')!.trim(),
      document.baseURI).href })));
  const here = new URL(page.url());
  const findings: string[] = [];
  const missing = await page.request.get(new URL('/__boxer-no-such-page__/', here).href);
  const fallback = missing.ok() ? await missing.text() : null;
  const docs = new Map<string, string | null>();
  /** A document of the site as served, null when it is not (or is the fallback). */
  const doc = async (url: URL): Promise<string | null> => {
    const key = url.origin + url.pathname;
    if (!docs.has(key)) {
      const res = await page.request.get(key);
      const body = res.ok() ? await res.text() : null;
      docs.set(key, body !== null && (fallback === null || url.pathname === '/'
        || body !== fallback) ? body : null);
    }
    return docs.get(key)!;
  };
  const routes = new Map<string, boolean>();
  for (const l of seen) {
    if (/^(?:mailto|tel):/i.test(l.raw)) continue;
    if (/^(?:#?|javascript:.*)$/i.test(l.raw)) {
      findings.push(`leads nowhere ("${l.raw}"): ${l.who}`);
      continue;
    }
    const url = new URL(l.href);
    if (url.origin !== here.origin) continue;
    // The app's own address without a route is its overview.
    if (url.pathname.endsWith('/app/') && !url.hash) url.hash = '#/';
    if (url.pathname.endsWith('/app/') && url.hash.startsWith('#/')) {
      const dead = await deadHash(page, url);
      if (dead) {
        findings.push(`${dead}: ${l.who}`);
        continue;
      }
      const path = `${url.origin}${url.pathname}${url.hash.replace(/\?.*$/, '')}`;
      if (!routes.has(path)) {
        const tab = await page.context().newPage();
        await tab.goto(path);
        routes.set(path, await tab.locator('main h1').first().waitFor({ timeout: 15_000 })
          .then(() => true, () => false));
        await tab.close();
      }
      if (!routes.get(path)) findings.push(`no heading at ${url.hash}: ${l.who}`);
      continue;
    }
    const body = await doc(url);
    if (body === null) {
      findings.push(`a dead link ${url.pathname}: ${l.who}`);
      continue;
    }
    const html = /\.html?$|\/$/.test(url.pathname);
    if (html && !/<h[12][\s>]/.test(body)) findings.push(`no heading at ${url.pathname}: ${l.who}`);
    const id = decodeURIComponent(url.hash.slice(1));
    if (id && html && !body.includes(`id="${id}"`)) {
      findings.push(`no element #${id} at ${url.pathname}: ${l.who}`);
    }
  }
  return { cards: seen.length, findings: [...new Set(findings)] };
}
