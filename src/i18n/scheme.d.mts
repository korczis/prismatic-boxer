/** A language the site speaks. */
export type Locale = 'cs' | 'en';
/** A page of the site, as its path under the base ('' is the landing). */
export type Page = '' | 'app/' | 'projekt/' | 'embed/';

export const LOCALES: readonly ['cs', 'en'];
export const DEFAULT_LOCALE: 'cs';
export const SITE_URL: string;
export const PAGES: readonly ['', 'app/', 'projekt/', 'embed/'];
export const STORAGE_KEY: 'boxer.lang';
export const INTL_TAG: Readonly<Record<Locale, string>>;
export const OG_LOCALE: Readonly<Record<Locale, string>>;
export const ENDONYM: Readonly<Record<Locale, string>>;

export function isLocale(x: unknown): x is Locale;
export function prefixOf(locale: Locale): string;
export function splitPath(pathname: string, base?: string): { locale: Locale; rest: string };
export function localeOfPath(pathname: string, base?: string): Locale;
export function localizedPath(rest: string, locale: Locale, base?: string): string;
export function localizedUrl(rest: string, locale: Locale, site?: string): string;
export function switchHref(here: string, locale: Locale, base?: string): string;
export function alternates(rest: string, site?: string):
  Array<{ hreflang: Locale | 'x-default'; href: string }>;
export function negotiate(languages: readonly string[] | undefined | null): Locale;
export function resolveLocale(input: {
  pathLocale: Locale; prefixed: boolean; stored: string | null | undefined;
  languages: readonly string[] | undefined | null;
}): Locale;
