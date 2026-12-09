/**
 * Which of the app's views have all their words in the catalogue (ADR 0014). On a page in
 * another language, a view not yet extracted is marked Czech (`lang="cs"` on its root), so a
 * screen reader reads it as Czech and nothing claims a language the words are not in. Each
 * extraction slice adds its views here; when every view is in, the list is the route table.
 */
import { DEFAULT_LOCALE, type Locale } from './scheme.mjs';

/** The views extracted so far, by route path; `null` is the 404 page. */
export const EXTRACTED_VIEWS: ReadonlySet<string | null> = new Set([null]);

/** The `lang` of a view's root on a page in `locale`: '' inherits the page's, else Czech. */
export const viewLang = (locale: Locale, path: string | null): string =>
  locale === DEFAULT_LOCALE || EXTRACTED_VIEWS.has(path) ? '' : DEFAULT_LOCALE;
