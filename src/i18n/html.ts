/**
 * The bilingual pages, built from one source each (ADR 0014). `writeMirrors` copies every page
 * (index.html, app/, projekt/, embed/) to its English address (en/, en/app/, ...) before Vite
 * reads its inputs; the copies are build products (ignored by git). `i18nHtml`, a Vite plugin
 * that runs after the landing's prerender, then makes each page the language its address
 * names: it fills the `{{t:<key>}}` placeholders from the catalogue, sets `<html lang>`, writes
 * the hreflang alternates and `og:locale`, moves canonical and og:url, leads the links between
 * pages to the same language, renders the switcher in place of its marks, and gives the Czech
 * landing the one entry redirect (src/i18n/entry.ts).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { entryScript } from './entry';
import {
  alternates, DEFAULT_LOCALE, LOCALES, type Locale, localizedPath, localizedUrl, OG_LOCALE,
  PAGES, prefixOf, SITE_URL, splitPath,
} from './scheme.mjs';
import { type SwitchPlace, switcherHtml } from './switcher';
import { translate } from './t';

/**
 * The pages whose own words are all in the catalogue. A mirror of any other page marks its body
 * Czech (`lang="cs"`) until its extraction slice lands, so a screen reader reads it as Czech.
 */
export const EXTRACTED_PAGES: readonly string[] = ['app/'];

/** Where a page asks for a switcher: `<!--i18n:switch:bar-->`, `...:side-->`, `...:item-->`. */
export const switchMark = (place: SwitchPlace): string => `<!--i18n:switch:${place}-->`;

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
  .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const reEsc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * `{{t:shell.skip}}` -> the message in `locale`, escaped (a key may hold `-`, as a feature's id
 * does); an unknown key throws. `{{lang}}` ->
 * the locale itself: a part of a page not yet extracted whose words are all placeholders says
 * its own language (`lang="{{lang}}"`) inside a body still marked Czech.
 */
export const fillMessages = (html: string, locale: Locale): string =>
  html.replace(/\{\{t:([\w.-]+)\}\}/g,
    (_, key: string) => esc(translate(key, undefined, locale)))
    .replaceAll('{{lang}}', locale);

/**
 * The head of a page `rest` in `locale`: `<html lang>`, canonical and og:url at this language's
 * address, `og:locale` with the others as `og:locale:alternate`, and every language's address as
 * `<link rel="alternate" hreflang>`, x-default included.
 */
export function localizeHead(html: string, rest: string, locale: Locale,
  site = SITE_URL): string {
  const home = localizedUrl(rest, DEFAULT_LOCALE, site);
  const own = localizedUrl(rest, locale, site);
  const tags = [
    `<meta property="og:locale" content="${OG_LOCALE[locale]}">`,
    ...LOCALES.filter((l) => l !== locale)
      .map((l) => `<meta property="og:locale:alternate" content="${OG_LOCALE[l]}">`),
    ...alternates(rest, site)
      .map((a) => `<link rel="alternate" hreflang="${a.hreflang}" href="${a.href}">`),
  ].join('\n    ');
  return html
    .replace(/<html lang="[^"]*"/, `<html lang="${locale}"`)
    .replace(/<meta property="og:locale(?::alternate)?" content="[^"]*">\s*/g, '')
    .replace(new RegExp(`(<link rel="canonical" href=")${reEsc(home)}"`), `$1${own}"`)
    .replace(new RegExp(`(<meta property="og:url" content=")${reEsc(home)}"`), `$1${own}"`)
    .replace('</head>', `  ${tags}\n  </head>`);
}

/** Links between pages (`<base>`, `<base>app/#/plany`) lead to the same pages in `locale`. */
export function localizeLinks(html: string, locale: Locale, base: string): string {
  if (locale === DEFAULT_LOCALE) return html;
  const re = new RegExp(`href="${reEsc(base)}((?:app|projekt|embed)/)?([?#][^"]*)?"`, 'g');
  return html.replace(re, (_, page = '', tail = '') =>
    `href="${localizedPath(page, locale, base)}${tail}"`);
}

/** Every switcher mark of the page, rendered with the addresses of its siblings. */
export function fillSwitch(html: string, rest: string, locale: Locale, base: string): string {
  return html.replace(/<!--i18n:switch:(bar|side|item)-->/g, (_, place: SwitchPlace) =>
    switcherHtml(locale, (l) => localizedPath(rest, l, base), place));
}

/** A mirror of a page not yet extracted says its body is still Czech. */
export function markUnextracted(html: string, rest: string, locale: Locale): string {
  if (locale === DEFAULT_LOCALE || EXTRACTED_PAGES.includes(rest)) return html;
  return html.replace(/<body(?![^>]*\slang=)/, `<body lang="${DEFAULT_LOCALE}"`);
}

/** The Czech landing carries the entry redirect, right after its charset. */
export function withEntry(html: string, rest: string, locale: Locale, base: string): string {
  if (locale !== DEFAULT_LOCALE || rest !== '') return html;
  return html.replace(/<meta charset="utf-8"\s*\/?>/i,
    (m) => `${m}\n    <script>${entryScript(base)}</script>`);
}

/** The page at `path` (`/en/app/index.html`, under `base` or not) in its own language. */
export function localizePage(html: string, path: string, base: string): string {
  const { locale, rest } = splitPath(path.replace(/index\.html$/, ''), base);
  let out = fillMessages(html, locale);
  // The links first: the switcher's own link leads to the other language on purpose.
  out = localizeLinks(out, locale, base);
  out = fillSwitch(out, rest, locale, base);
  out = markUnextracted(out, rest, locale);
  out = withEntry(out, rest, locale, base);
  return localizeHead(out, rest, locale);
}

/**
 * Copies every page that exists under `root` to its address in every other language, when the
 * copy differs, and returns the copies as Vite inputs (`{ 'en-app': 'en/app/index.html' }`).
 */
export function writeMirrors(root: string): Record<string, string> {
  const input: Record<string, string> = {};
  for (const rest of PAGES) {
    const source = join(root, rest, 'index.html');
    if (!existsSync(source)) continue;
    const text = readFileSync(source, 'utf8');
    for (const l of LOCALES.filter((x) => x !== DEFAULT_LOCALE)) {
      const file = `${prefixOf(l)}${rest}index.html`;
      const target = join(root, file);
      if (!existsSync(target) || readFileSync(target, 'utf8') !== text) {
        mkdirSync(dirname(target), { recursive: true });
        writeFileSync(target, text);
      }
      input[`${l}-${rest.replace(/\/$/, '') || 'main'}`] = file;
    }
  }
  return input;
}

/** The plugin; wire it after landingHtml() in vite.config.ts. */
export function i18nHtml() {
  let base = '/';
  return {
    name: 'prismatic-boxer-i18n',
    configResolved(config: { base: string }) {
      base = config.base;
    },
    transformIndexHtml: {
      order: 'pre' as const,
      handler: (html: string, ctx: { path: string }) => localizePage(html, ctx.path, base),
    },
  };
}
