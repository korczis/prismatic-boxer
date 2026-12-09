/**
 * The language of the page, the one module every `Intl` formatter and the speech voice read
 * (ADR 0014). A page knows its language from its own `<html lang>`, which the build bakes in per
 * address (src/i18n/html.ts): `/en/app/` is English, `/app/` Czech. In Node (the landing's
 * prerender, the unit tests) there is no page, and the default language applies.
 */
import { DEFAULT_LOCALE, INTL_TAG, isLocale, type Locale } from './scheme.mjs';

export type { Locale } from './scheme.mjs';

/** The language of `doc` (this page by default), from its `<html lang>`. */
export function pageLocale(doc: Pick<Document, 'documentElement'> | undefined
  = globalThis.document): Locale {
  const lang = doc?.documentElement?.lang ?? '';
  return isLocale(lang) ? lang : DEFAULT_LOCALE;
}

/** The tag an `Intl` formatter takes for a language: `cs-CZ`, `en-GB`. */
export const intlTag = (locale: Locale = pageLocale()): string => INTL_TAG[locale];

/**
 * The languages the spoken cues exist in. Until the speech cues are extracted (plan issue
 * I065) they are Czech only, and a Czech sentence is spoken with a Czech voice on every page.
 */
export const SPOKEN: readonly Locale[] = ['cs'];

/** The voice's language: the page's when the cues are spoken in it, else Czech. */
export const voiceTag = (locale: Locale = pageLocale()): string =>
  INTL_TAG[SPOKEN.includes(locale) ? locale : DEFAULT_LOCALE];
