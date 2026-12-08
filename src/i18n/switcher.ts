/**
 * The language switcher (ADR 0014): a Flowbite link to the same place in the other language,
 * in the landing's navbar and in the app's shell. The build renders it with the address of the
 * sibling page (src/i18n/html.ts), so it works before any script; once the page runs,
 * `mountSwitcher` keeps its address on the current route, query and hash, and a click stores the
 * choice (`LANG_KEY`), which the bare root entry then follows (src/i18n/entry.ts).
 */
import { ENDONYM, LOCALES, type Locale, switchHref } from './scheme.mjs';
import { translate } from './t';

/** Where the visitor's own choice is kept: the switcher writes it, the root entry reads it. */
export const LANG_KEY = 'boxer.lang';

/** Where a switcher stands: the app's top bar, the app's sidebar, the landing's menu. */
export type SwitchPlace = 'bar' | 'side' | 'item';

const GLOBE = 'M12 21a9 9 0 100-18 9 9 0 000 18zm0 0c2.5-2.5 3.75-5.5 3.75-9S14.5 5.5 12 3m0 18'
  + 'c-2.5-2.5-3.75-5.5-3.75-9S9.5 5.5 12 3M3.6 9h16.8M3.6 15h16.8';

const globe = (cls: string) => `<svg class="${cls}" aria-hidden="true" fill="none" `
  + 'stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" '
  + `viewBox="0 0 24 24"><path d="${GLOBE}"/></svg>`;

const CLASS: Record<SwitchPlace, string> = {
  // Beside the theme button: Flowbite's icon button, 48 px both ways, from sm up (on a phone
  // the bar has no room; the drawer holds it).
  bar: 'hidden min-h-12 min-w-12 items-center justify-center gap-1 rounded-lg px-2 text-sm '
    + 'font-semibold text-gray-600 hover:bg-gray-100 hover:text-gray-900 focus:ring-4 '
    + 'focus:ring-gray-200 focus:outline-none sm:inline-flex dark:text-gray-300 '
    + 'dark:hover:bg-gray-700 dark:hover:text-white dark:focus:ring-gray-700',
  // A row of the sidebar's list, as the drawer's other rows.
  side: 'flex min-h-12 w-full items-center gap-3 rounded-lg px-2 text-base font-medium '
    + 'text-gray-900 hover:bg-gray-100 focus:ring-2 focus:ring-gray-300 focus:outline-none '
    + 'dark:text-white dark:hover:bg-gray-700 dark:focus:ring-gray-600',
  // A link of the landing's navbar: a row of the menu below lg; from lg the globe and the code,
  // narrow enough for the row of links at every width (tests/e2e/i18n.spec.ts measures it).
  item: 'flex min-h-12 items-center gap-2 rounded-lg px-3 text-gray-700 hover:bg-gray-100 '
    + 'lg:gap-1 lg:px-1.5 lg:text-sm lg:font-semibold lg:hover:bg-transparent '
    + 'lg:hover:text-primary-700 dark:text-gray-300 dark:hover:bg-gray-800 '
    + 'dark:lg:hover:bg-transparent dark:lg:hover:text-primary-400',
};

/** The languages a page in `locale` switches to: every other one. */
export const othersOf = (locale: Locale): Locale[] => LOCALES.filter((l) => l !== locale);

/**
 * The switcher of a page in `locale` whose sibling in language `l` is at `hrefOf(l)`. It shows the
 * language it leads to in that language (its name, or its code where room is short), and its
 * accessible name is those words followed by the language in the page's own: "EN, jazyk:
 * angličtina" on a Czech page, "Čeština, language: Czech" on an English one. No aria-label: the
 * name always begins with the words shown.
 */
export function switcherHtml(locale: Locale, hrefOf: (l: Locale) => string,
  place: SwitchPlace): string {
  return othersOf(locale).map((l) => {
    const name = ENDONYM[l];
    const code = l.toUpperCase();
    // The accessible name is the words shown, then the language in the page's own words, hidden:
    // it starts with what a person sees ("EN, jazyk: angličtina"), as WCAG 2.5.3 asks.
    const suffix = `<span class="sr-only">${translate('shell.switchSuffix', {
      name: translate(`shell.langName.${l}`, undefined, locale) }, locale)}</span>`;
    const words = place === 'bar' ? `<span lang="${l}">${code}</span>`
      : place === 'item' ? `<span lang="${l}" class="lg:hidden">${name}</span>`
        + `<span lang="${l}" class="hidden lg:inline">${code}</span>`
        : `<span lang="${l}">${name}</span>`;
    const icon = place === 'side' ? 'h-6 w-6 text-gray-500 dark:text-gray-400'
      : place === 'item' ? 'h-5 w-5 lg:h-4 lg:w-4' : 'h-5 w-5';
    const link = `<a href="${hrefOf(l)}" hreflang="${l}" title="${name}" `
      + `data-lang-switch="${l}" data-testid="lang-${place}" `
      + `class="${CLASS[place]}">${globe(icon)}${words}${suffix}</a>`;
    return place === 'item' ? `<li>${link}</li>` : link;
  }).join('');
}

/** What the switcher needs of the window: where it is, storage and the hash's changes. */
export interface SwitchWindow {
  location: Pick<Location, 'pathname' | 'search' | 'hash'>;
  localStorage: Pick<Storage, 'setItem'>;
  addEventListener(type: 'hashchange', fn: () => void): void;
}

/**
 * Keeps every switcher of `doc` on the place the visitor is at (the route, query and hash), and
 * stores the language a click chooses. Returns the number of switchers it found.
 */
export function mountSwitcher(doc: ParentNode, win: SwitchWindow, base: string): number {
  const links = [...doc.querySelectorAll<HTMLAnchorElement>('a[data-lang-switch]')];
  const here = () => win.location.pathname + win.location.search + win.location.hash;
  const sync = () => {
    for (const a of links) a.href = switchHref(here(), a.dataset.langSwitch as Locale, base);
  };
  for (const a of links) {
    a.addEventListener('click', () => {
      sync();
      try {
        win.localStorage.setItem(LANG_KEY, a.dataset.langSwitch!);
      } catch {
        // Storage refused (a private window): the link still leads there, unremembered.
      }
    });
  }
  win.addEventListener('hashchange', sync);
  sync();
  return links.length;
}
