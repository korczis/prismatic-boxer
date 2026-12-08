import {
  alternates, DEFAULT_LOCALE, LOCALES, localizedUrl, OG_LOCALE, prefixOf, type Locale,
} from '../i18n/scheme.mjs';
import { translate } from '../i18n/t';
import { esc } from './dom';

export { DEFAULT_LOCALE, LOCALES, OG_LOCALE, type Locale };

/**
 * Shareable addresses. A link crawler (Facebook, X, Slack, WhatsApp, iMessage) ignores the part
 * after `#`, so every hash route of the app would show the same preview. Each route and each
 * entity page therefore has a small static page at a real path, `s/<route>/` (Czech) and
 * `en/s/<route>/` (English), written at build time by scripts/share.mjs: its own title,
 * description, canonical address, Open Graph and Twitter tags, language alternates and preview
 * image, and a script that opens the app at the route. No DOM here: the generator, the build and
 * the tests import it too.
 */
export const SHARE_DIR = 's';

/** The preview image of every share page, next to its index.html. */
export const SHARE_IMAGE = 'og.png';
/** The size Open Graph and Twitter's large card expect. */
export const SHARE_SIZE = { width: 1200, height: 630 } as const;

/** A path relative to the site, in a language: the URL scheme of src/i18n/scheme.mjs (ADR 0014),
 *  Czech at the site's own paths, every other language under its prefix. */
export const localised = (path: string, locale: Locale): string => `${prefixOf(locale)}${path}`;

/** A hash address without `#` and query: `#/plany?plan=x` -> `/plany`. */
export const routeOnly = (route: string): string =>
  route.replace(/^#/, '').replace(/\?.*$/, '') || '/';

const segments = (route: string): string[] => routeOnly(route).split('/').filter(Boolean);

/** The share page of a route, relative to the site: `/k/exercise/squats` ->
 *  `s/k/exercise/squats/` (cs), `en/s/k/exercise/squats/` (en). */
export function sharePath(route: string, locale: Locale = 'cs'): string {
  return localised(`${SHARE_DIR}/${segments(route).map((x) => `${x}/`).join('')}`, locale);
}

/** The route and language of a share page, or null when the path is not one: the inverse of
 *  sharePath. */
export function routeOfShare(path: string): { route: string; locale: Locale } | null {
  const m = new RegExp(`^/?(?:(${LOCALES.join('|')})/)?${SHARE_DIR}/((?:[^/]+/)*)$`).exec(path);
  if (!m || m[1] === DEFAULT_LOCALE) return null;
  return { route: `/${m[2].replace(/\/$/, '')}`, locale: (m[1] ?? DEFAULT_LOCALE) as Locale };
}

/** The absolute address of a route's share page under `site` (ending in `/`). */
export const shareUrl = (route: string, site: string, locale: Locale = DEFAULT_LOCALE): string =>
  localizedUrl(sharePath(route), locale, site);

/** A language version of a page: its hreflang (a locale or x-default) and absolute address. */
export interface Alternate {
  hreflang: Locale | 'x-default';
  href: string;
}

/** The share page of a route in every language, then x-default (the scheme's alternates()). */
export const shareAlternates = (route: string, site: string): Alternate[] =>
  alternates(sharePath(route), site);

/** The address of the route's preview image under `site`. */
export const shareImageUrl = (route: string, site: string, locale: Locale = 'cs'): string =>
  `${shareUrl(route, site, locale)}${SHARE_IMAGE}`;

/** How far a share page sits below the site's root: `s/` is 1, `en/s/k/` is 3. */
export const shareDepth = (route: string, locale: Locale = 'cs'): number =>
  sharePath(route, locale).split('/').filter(Boolean).length;

/** The app at the route, relative to its share page, so it works under any base the site has;
 *  `appLocale` is the language of the app it opens. */
export const appAddress = (route: string, locale: Locale = 'cs', appLocale: Locale = locale):
  string => `${'../'.repeat(shareDepth(route, locale))}${localised('app/', appLocale)}`
  + `#${routeOnly(route)}`;

/** What a page tells a link preview. */
export interface ShareMeta {
  /** Absolute, canonical: the page's own address, so a crawler stays on it. */
  url: string;
  locale: Locale;
  /** The page's address in every language and x-default; absent while it exists in one only. */
  alternates?: Alternate[];
  title: string;
  description: string;
  /** Absolute address of a 1200 x 630 PNG, and what it shows. */
  image: string;
  imageAlt: string;
  type: 'website' | 'article';
  siteName: string;
  /** schema.org data of the page, when a type fits. */
  jsonLd?: Record<string, unknown>;
}

/** JSON inside <script>: a `<` could close the element, so it is escaped. */
export const jsonScript = (data: unknown): string =>
  `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;

/**
 * The head of a share page: title, description, canonical address and its language alternates
 * (hreflang, x-default), Open Graph (with the image's type, size and alternative text, the
 * locale and its alternates), Twitter's large card and JSON-LD.
 */
export function shareHead(m: ShareMeta, { text = true }: { text?: boolean } = {}): string {
  const prop = (k: string, v: string | number) => `<meta property="${k}" content="${esc(v)}">`;
  const name = (k: string, v: string) => `<meta name="${k}" content="${esc(v)}">`;
  return [
    ...(text ? [`<title>${esc(m.title)}</title>`, name('description', m.description)] : []),
    `<link rel="canonical" href="${esc(m.url)}">`,
    ...(m.alternates ?? []).map((a) =>
      `<link rel="alternate" hreflang="${a.hreflang}" href="${esc(a.href)}">`),
    prop('og:type', m.type),
    prop('og:site_name', m.siteName),
    prop('og:url', m.url),
    prop('og:title', m.title),
    prop('og:description', m.description),
    prop('og:image', m.image),
    prop('og:image:type', 'image/png'),
    prop('og:image:width', SHARE_SIZE.width),
    prop('og:image:height', SHARE_SIZE.height),
    prop('og:image:alt', m.imageAlt),
    prop('og:locale', OG_LOCALE[m.locale]),
    ...LOCALES.filter((l) => l !== m.locale).map((l) => prop('og:locale:alternate', OG_LOCALE[l])),
    name('twitter:card', 'summary_large_image'),
    name('twitter:title', m.title),
    name('twitter:description', m.description),
    name('twitter:image', m.image),
    name('twitter:image:alt', m.imageAlt),
    ...(m.jsonLd ? [jsonScript(m.jsonLd)] : []),
  ].join('\n');
}

/** Where app/index.html takes the tags of a link preview (the build fills it, vite.config.ts). */
export const SHARE_HEAD_MARK = '<!-- share:head -->';

/**
 * The app's own head (`app/`): its canonical address, Open Graph and Twitter tags around the
 * title and description app/index.html already carries, with the site's card (og/og.png). A
 * document without the mark passes through untouched.
 */
export function appHead(html: string, site: string,
  meta: { siteName: string; imageAlt: string }): string {
  if (!html.includes(SHARE_HEAD_MARK)) return html;
  const title = /<title>([^<]*)<\/title>/.exec(html)?.[1] ?? meta.siteName;
  const description = (/<meta\s+name="description"\s+content="([^"]*)"/.exec(html)?.[1] ?? '')
    .replace(/\s+/g, ' ').trim();
  return html.replace(SHARE_HEAD_MARK, shareHead({
    url: `${site}app/`, locale: 'cs', title, description, image: `${site}og/og.png`,
    imageAlt: meta.imageAlt, type: 'website', siteName: meta.siteName,
  }, { text: false }));
}

/** The words a share page and its card add around the registry's own text, in `locale`: the
 *  catalogue's namespace `share` (content/i18n/share.json). */
export type ShareWord = 'app' | 'index' | 'pages' | 'links' | 'linked' | 'athlete'
  | 'athleteShort' | 'open' | 'tagline';
export const shareWord = (word: ShareWord, locale: Locale): string =>
  translate(`share.${word}`, undefined, locale);
