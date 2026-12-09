/**
 * Which of the app's views have all their words in the catalogue (ADR 0014). On a page in
 * another language, a view not yet extracted is marked Czech (`lang="cs"` on its root), so a
 * screen reader reads it as Czech and nothing claims a language the words are not in. Each
 * extraction slice adds its views here; when every view is in, the list is the route table.
 * A view is listed only once its own module has left scripts/gates/i18n-allowlist.json
 * (tests/unit/i18n.test.ts checks it), and tests/e2e/i18n.spec.ts reads this list to prove in a
 * browser that each listed view shows no Czech outside the parts it marks Czech itself.
 */
import { DEFAULT_LOCALE, type Locale } from './scheme.mjs';

/** The views extracted so far, by route path; `null` is the 404 page. */
export const EXTRACTED_VIEWS: ReadonlySet<string | null> = new Set([null, '/akademie']);

/** The `lang` of a view's root on a page in `locale`: '' inherits the page's, else Czech. */
export const viewLang = (locale: Locale, path: string | null): string =>
  locale === DEFAULT_LOCALE || EXTRACTED_VIEWS.has(path) ? '' : DEFAULT_LOCALE;

/**
 * The language a view reads its catalogue words in: the page's once the view is extracted,
 * else Czech, so the words of a view marked Czech are Czech and agree with its mark.
 */
export const viewLocale = (locale: Locale, path: string | null): Locale =>
  viewLang(locale, path) ? DEFAULT_LOCALE : locale;

/**
 * The kinds of the registry whose rows take their titles from the catalogue (src/ui/labels.ts),
 * so a row's title is in the page's language; tests/unit/i18n.test.ts builds the registry in
 * both languages and checks that exactly these kinds' titles change.
 */
export const CATALOGUE_TITLES: ReadonlySet<string> = new Set(['exercise', 'joint']);

/**
 * The `lang` of words an extracted view shows from the registry, as an HTML attribute. Kinds'
 * titles and intros and rows' summaries are not yet in the catalogue (plan issues I063, I064),
 * nor are rows' titles but those of CATALOGUE_TITLES: on a page in another language they are
 * marked ` lang="cs"`, so a screen reader reads them as Czech. Pass `titleOf` for a row's title.
 */
export const rowLangAttr = (locale: Locale, titleOf?: string): string =>
  locale === DEFAULT_LOCALE || (titleOf !== undefined && CATALOGUE_TITLES.has(titleOf))
    ? '' : ` lang="${DEFAULT_LOCALE}"`;
