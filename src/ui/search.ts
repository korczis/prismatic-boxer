import { scriptsReady } from '../kernel/scripts';
import { esc, icon, INPUT } from './dom';
import { t, translate } from '../i18n/t';
import { fold, matches } from './format';
import { kindNames, library, type LibraryItem } from './library';
import { href } from './router';
import { ROUTES } from './routes';

/**
 * Search from anywhere: one index over the app's pages (src/ui/routes.ts) and every row of every
 * public table (the library, built from src/entities), so a new page or row is found the day it
 * is added and nothing is listed twice. The palette (Ctrl/Cmd+K, the header's field) and the
 * field of the phone's sheet are both this module. It matches in Czech and in English: a page
 * and an exercise carry their English name from the catalogue (content/i18n, ADR 0014), and the
 * search's own words are its namespace there, `search.*`.
 */

export interface Hit {
  name: string;
  /** The name in English: an English word finds the same thing. */
  en: string;
  /** What kind of thing it is: a page, or the kind's Czech name. */
  tag: string;
  text: string;
  href: string;
  /** Matched as well, not shown: the English term or the row's group. */
  also: string;
}

/** How many hits a search shows; the library has the rest. */
export const MAX_HITS = 8;

/** The English name of a row: its own term, or an exercise's name from the catalogue. */
const english = (i: LibraryItem): string => i.en
  ?? (i.kind === 'exercise' ? translate(`labels.exercise.${i.id}`, undefined, 'en') : '');

/** Everything the search finds: the app's pages, then every row of the library. */
export function searchIndex(): Hit[] {
  const names = kindNames();
  return [
    ...ROUTES.map((r) => ({ name: r.label, en: translate(`routes.${r.id}.label`, undefined, 'en'),
      tag: t('search.page'), text: r.blurb, href: `#${r.path}`, also: '' })),
    ...library().map((i) => ({ name: i.name, en: english(i), tag: names[i.kind], text: i.text,
      href: i.href, also: i.tag })),
  ];
}

/**
 * The hits for a query: every word in the name (Czech or English), the tag or the text, case
 * and accents ignored ("drepy" and "squats" find "Dřepy"). A name that begins with the query
 * comes first, then a name that holds it, then the rest, each in the index's order.
 */
export function rank(index: readonly Hit[], q: string, max = MAX_HITS): Hit[] {
  const f = fold(q.trim());
  const score = (n: string) => (n.startsWith(f) ? 0 : n.includes(f) ? 1 : 2);
  return f ? index.filter((h) => matches(q, `${h.name} ${h.en} ${h.tag} ${h.text} ${h.also}`))
    .map((h, i) => ({ h, i, s: Math.min(score(fold(h.name)), score(fold(h.en))) }))
    .sort((a, b) => a.s - b.s || a.i - b.i)
    .slice(0, max).map((x) => x.h) : [];
}

let index: Promise<Hit[]> | null = null;
/** Built on the first search, once the exercise scripts have answered (the library needs them). */
const loadIndex = (): Promise<Hit[]> => (index ??= scriptsReady.then(searchIndex));

const HIT = 'flex min-h-12 flex-col justify-center rounded-lg px-3 py-2 text-gray-900 '
  + 'hover:bg-gray-100 aria-selected:bg-gray-100 dark:text-white dark:hover:bg-gray-700 '
  + 'dark:aria-selected:bg-gray-700';

/** How a search field sits where it is put. */
export interface SearchPlace {
  /** Runs before a hit opens: it closes what the field is in. */
  picked: () => void;
  /** Whether the field takes the focus when what it is in opens (not on a phone's sheet, where
   *  it would raise the keyboard every time). */
  autofocus?: boolean;
  /** Whether there is a query, so the sheet can make room for the hits. */
  typed?: (on: boolean) => void;
}

/** A search field with its hits in `box`: arrows choose a hit, Enter opens it, a tap too. */
export function mountSearch(box: HTMLElement, id: string, at: SearchPlace): void {
  box.innerHTML = `<form role="search" data-testid="${id}">
    <label for="${id}-q" class="sr-only">${esc(t('search.title'))}</label>
    <div class="relative">
      <div class="pointer-events-none absolute inset-y-0 start-0 flex items-center ps-3
        text-gray-500 dark:text-gray-400">${icon('search', 'h-5 w-5')}</div>
      <input id="${id}-q" type="search" role="combobox" aria-expanded="false"
        aria-controls="${id}-hits" aria-autocomplete="list" autocomplete="off"
        ${at.autofocus ? 'data-autofocus' : ''} enterkeyhint="go" data-testid="${id}-q"
        placeholder="${esc(t('search.placeholder'))}"
        class="${INPUT} min-h-12 ps-10" /></div>
    <ul id="${id}-hits" role="listbox" aria-label="${esc(t('search.hits'))}"
      data-testid="${id}-hits"
      class="mt-2 space-y-1 empty:hidden"></ul>
    <p role="status" class="sr-only" data-testid="${id}-count"></p>
  </form>`;
  const input = box.querySelector('input')!;
  const list = box.querySelector('ul')!;
  const count = box.querySelector('[role="status"]')!;
  const options = () => [...list.querySelectorAll<HTMLAnchorElement>('[role="option"]')];
  const choose = (n: number) => {
    const all = options();
    all.forEach((o, i) => o.setAttribute('aria-selected', String(i === n)));
    if (all[n]) input.setAttribute('aria-activedescendant', all[n].id);
    else input.removeAttribute('aria-activedescendant');
    all[n]?.scrollIntoView({ block: 'nearest' });
  };
  const paint = (q: string, hits: Hit[]) => {
    const more = { name: t('search.library', { q: q.trim() }), en: '', tag: '',
      text: t('search.libraryText'), href: href('/knihovna', { q: q.trim() }), also: '' };
    list.innerHTML = (q.trim() ? [...hits, more] : []).map((h, i) => `<li role="presentation"><a
      role="option" id="${id}-o${i}" href="${esc(h.href)}" aria-selected="false" tabindex="-1"
      data-testid="search-hit" class="${HIT}"><span class="text-base font-semibold">${esc(h.name)}
      </span><span class="line-clamp-1 text-sm text-gray-600 dark:text-gray-300">${h.tag
        ? `${esc(h.tag)} · ` : ''}${esc(h.text)}</span></a></li>`).join('');
    input.setAttribute('aria-expanded', String(!!q.trim()));
    count.textContent = q.trim() ? t('search.count', { n: hits.length }) : '';
    choose(q.trim() ? 0 : -1);
    at.typed?.(!!q.trim());
  };
  input.addEventListener('input', () => {
    const q = input.value;
    void loadIndex().then((ix) => input.value === q && paint(q, rank(ix, q)));
  });
  input.addEventListener('keydown', (e) => {
    const all = options();
    const now = all.findIndex((o) => o.getAttribute('aria-selected') === 'true');
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step && all.length) {
      e.preventDefault();
      choose((now + step + all.length) % all.length);
    } else if (e.key === 'Enter') {
      // Never the form's own submit: it would load the page again.
      e.preventDefault();
      all[now]?.click();
    }
  });
  list.addEventListener('click', () => {
    at.picked();
    // After the link has been followed: a link taken off the page leads nowhere.
    setTimeout(() => {
      input.value = '';
      paint('', []);
    });
  });
}
