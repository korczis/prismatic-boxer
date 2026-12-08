import { esc } from './dom';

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

/**
 * The served languages: Czech at the site's own paths, English mirrored under `en/`. Every path
 * this module builds goes through localised(), the one place the URL scheme is decided, so the
 * site-wide i18n module can take it over without touching a caller.
 */
export const LOCALES = ['cs', 'en'] as const;
export type Locale = (typeof LOCALES)[number];
/** The language a crawler is told about when neither is asked for: English (owner, 2026-12-08). */
export const DEFAULT_LOCALE: Locale = 'en';
/** Open Graph's locale of each language. */
export const OG_LOCALE: Record<Locale, string> = { cs: 'cs_CZ', en: 'en_US' };

/** Text in every served language. */
export type Localized = Record<Locale, string>;

/** A path relative to the site, in a language: Czech as it is, English under `en/`. */
export const localised = (path: string, locale: Locale): string =>
  (locale === 'cs' ? path : `${locale}/${path}`);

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
  if (!m || m[1] === 'cs') return null;
  return { route: `/${m[2].replace(/\/$/, '')}`, locale: (m[1] ?? 'cs') as Locale };
}

/** The absolute address of a route's share page under `site` (ending in `/`). */
export const shareUrl = (route: string, site: string, locale: Locale = 'cs'): string =>
  `${site}${sharePath(route, locale)}`;

/** The address of the route's preview image under `site`. */
export const shareImageUrl = (route: string, site: string, locale: Locale = 'cs'): string =>
  `${shareUrl(route, site, locale)}${SHARE_IMAGE}`;

/** How far a share page sits below the site's root: `s/` is 1, `en/s/k/` is 3. */
export const shareDepth = (route: string, locale: Locale = 'cs'): number =>
  sharePath(route, locale).split('/').filter(Boolean).length;

/** The app at the route, relative to its share page, so it works under any base the site has;
 *  `appLocale` is the language of the app it opens. */
export const appFrom = (route: string, locale: Locale = 'cs', appLocale: Locale = locale):
  string => `${'../'.repeat(shareDepth(route, locale))}${localised('app/', appLocale)}`
  + `#${routeOnly(route)}`;

/** What a page tells a link preview. */
export interface ShareMeta {
  /** Absolute, canonical: the page's own address, so a crawler stays on it. */
  url: string;
  locale: Locale;
  /** The page's address in every language, absolute; absent while it exists in one only. */
  alternates?: Record<Locale, string>;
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
  const alt = (lang: string, href: string) =>
    `<link rel="alternate" hreflang="${lang}" href="${esc(href)}">`;
  const alternates = m.alternates;
  return [
    ...(text ? [`<title>${esc(m.title)}</title>`, name('description', m.description)] : []),
    `<link rel="canonical" href="${esc(m.url)}">`,
    ...(alternates ? [...LOCALES.map((l) => alt(l, alternates[l])),
      alt('x-default', alternates[DEFAULT_LOCALE])] : []),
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

/**
 * The words a share page and its preview image add around the registry's own text, in every
 * language. Data, not generator code: the generator only places them.
 */
export const SHARE_WORDS = {
  app: { cs: 'Aplikace', en: 'App' },
  index: { cs: 'Rejstřík', en: 'Index' },
  pages: { cs: 'stránek', en: 'pages' },
  links: { cs: 'odkazů', en: 'links' },
  linked: { cs: 'Propojeno se stránkami', en: 'Linked pages' },
  athlete: { cs: 'Postava ukázkového sportovce', en: 'The demo athlete\'s figure' },
  athleteShort: { cs: 'ukázkový sportovec', en: 'demo athlete' },
  open: { cs: 'Otevřít v aplikaci', en: 'Open in the app' },
  tagline: {
    cs: 'Bez instalace a účtu. Snímky neopustí zařízení.',
    en: 'No install or account; frames stay on the device.',
  },
} as const satisfies Record<string, Localized>;
