// The URL scheme of the bilingual site (ADR 0014): which languages it speaks, where each one
// lives, and how to name the same page in the other. Czech keeps the addresses it always had
// (`/`, `/app/`, `/projekt/`, `/embed/`); every other language mirrors them under its own prefix
// (`/en/`, `/en/app/`, ...). Hash routes (`#/trenink`), queries and section anchors are the same
// in every language, so a switch keeps them.
//
// Plain JavaScript with its types beside it (scheme.d.mts): the app, the Vite plugins, the
// gates and the generators read this one module, and nothing else spells a prefix.

/** Every language the site is served in; the first is the default, served without a prefix. */
export const LOCALES = /** @type {const} */ (['cs', 'en']);

/** The language served without a prefix, at the addresses that existed before English. */
export const DEFAULT_LOCALE = 'cs';

/**
 * The language of `x-default`, the page for a browser none of the languages matches. The owner
 * decided such a browser gets English (ADR 0014), so it is not the default language above.
 */
export const X_DEFAULT_LOCALE = 'en';

/** The public address of the site, the root of every absolute URL (canonical, og:url, sitemap). */
export const SITE_URL = 'https://korczis.github.io/prismatic-boxer/';

/** The pages of the site, as paths under the base ('' is the landing). */
export const PAGES = /** @type {const} */ (['', 'app/', 'projekt/', 'embed/']);

/** The tag every `Intl` formatter and the speech voice use for a language. */
export const INTL_TAG = { cs: 'cs-CZ', en: 'en-GB' };

/** Open Graph's name of a language (`og:locale`). */
export const OG_LOCALE = { cs: 'cs_CZ', en: 'en_GB' };

/** Each language's name in itself: the switcher says it in the language it leads to. */
export const ENDONYM = { cs: 'Čeština', en: 'English' };

/** True for a language the site speaks. */
export const isLocale = (x) => LOCALES.includes(x);

/** The prefix of a language under the base: '' for Czech, 'en/' for English. */
export const prefixOf = (locale) => (locale === DEFAULT_LOCALE ? '' : `${locale}/`);

/** `base` with exactly one slash at its end. */
const slashed = (base) => `${base.replace(/\/+$/, '')}/`;

/**
 * Splits a pathname under `base` into its language and its page: `/prismatic-boxer/en/app/`
 * gives `{ locale: 'en', rest: 'app/' }`, `/prismatic-boxer/app/` gives `{ locale: 'cs', rest:
 * 'app/' }`. A pathname outside the base is the default language's, whole.
 */
export function splitPath(pathname, base = '/') {
  const b = slashed(base);
  const inner = pathname.startsWith(b) ? pathname.slice(b.length)
    : `${pathname}/` === b ? '' : pathname.replace(/^\//, '');
  const first = inner.split('/')[0];
  if (first !== DEFAULT_LOCALE && isLocale(first) && inner.startsWith(`${first}/`)) {
    return { locale: first, rest: inner.slice(first.length + 1) };
  }
  if (first !== DEFAULT_LOCALE && isLocale(first) && inner === first) {
    return { locale: first, rest: '' };
  }
  return { locale: DEFAULT_LOCALE, rest: inner };
}

/** The language of a pathname under `base`. */
export const localeOfPath = (pathname, base = '/') => splitPath(pathname, base).locale;

/** The path of page `rest` ('app/', '' for the landing) in `locale`, under `base`. */
export const localizedPath = (rest, locale, base = '/') =>
  `${slashed(base)}${prefixOf(locale)}${rest.replace(/^\//, '')}`;

/** The absolute URL of page `rest` in `locale`: canonical, og:url, hreflang and the sitemap. */
export const localizedUrl = (rest, locale, site = SITE_URL) =>
  `${slashed(site)}${prefixOf(locale)}${rest.replace(/^\//, '')}`;

/**
 * The same place in another language: the page's path moved to `locale`'s prefix, its query and
 * hash kept (`/app/#/plany?plan=x` -> `/en/app/#/plany?plan=x`). `here` is a pathname with an
 * optional query and hash, as `location.pathname + location.search + location.hash`.
 */
export function switchHref(here, locale, base = '/') {
  const m = /^([^?#]*)(.*)$/.exec(here);
  const { rest } = splitPath(m[1], base);
  return `${localizedPath(rest, locale, base)}${m[2]}`;
}

/**
 * The page's alternates for `<link rel="alternate" hreflang>` and the sitemap: one per language,
 * then `x-default`, the address of X_DEFAULT_LOCALE (English).
 */
export function alternates(rest, site = SITE_URL) {
  return [
    ...LOCALES.map((l) => ({ hreflang: l, href: localizedUrl(rest, l, site) })),
    { hreflang: 'x-default', href: localizedUrl(rest, X_DEFAULT_LOCALE, site) },
  ];
}

/** The language of a list of browser languages: Czech or Slovak give Czech, any other English. */
export function negotiate(languages) {
  for (const tag of languages ?? []) {
    const primary = String(tag).toLowerCase().split('-')[0];
    if (primary === 'cs' || primary === 'sk') return 'cs';
    if (primary) return 'en';
  }
  return 'en';
}

/**
 * The language a visitor sees, by precedence: the URL's prefix when it names one, then the
 * stored choice, then the browser's languages. `prefixed` says whether the address names its
 * language itself (every page in a mirror does; a Czech page does only once it is not the bare
 * root entry, see src/i18n/entry.ts).
 */
export function resolveLocale({ pathLocale, prefixed, stored, languages }) {
  if (prefixed && isLocale(pathLocale)) return pathLocale;
  if (isLocale(stored)) return stored;
  return negotiate(languages);
}
