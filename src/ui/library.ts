import { buildWorld, type World } from '../entities/registry';
import { entityHref, kindHref } from '../entities/route';
import type { Entity } from '../entities/types';
import { scriptFailure } from '../kernel/scripts';
import { CARD, esc, icon, INPUT, pageHeader } from './dom';
import { CARD_LINK } from './entity-html';
import { FIGURE_AT, figureSvg, type FigureSpec } from './figure';
import { matches, plural } from './format';
import { href, setParams, type Route } from './router';

/**
 * The library: one shelf over every page the app has. Its items are the entity pages of every
 * kind (src/entities), so a row added to any table is on the shelf and has its page with no
 * further edit; the person's own trainings stay out of it, under #/k/session. Without a search a
 * shelf shows its first rows and leads to the kind's index; a search shows every match.
 */
export interface LibraryItem {
  kind: string;
  id: string;
  name: string;
  /** The English term, when the row has one. */
  en?: string;
  /** A short line above the text: the English term or the row's group. */
  tag: string;
  text: string;
  href: string;
  image?: string;
  figure?: FigureSpec;
}

/** How many cards a shelf shows before it leads to its kind's index. */
export const SHELF = 6;

let world: World | null = null;
/** The world of the public tables (no journal), built when the library is first asked, and again
 *  while the exercise scripts are off. */
const shared = (): World => (scriptFailure() ? buildWorld({ sessions: [] })
  : world ??= buildWorld({ sessions: [] }));

const itemOf = (e: Entity): LibraryItem => ({
  kind: e.kind,
  id: e.id,
  name: e.title,
  ...(e.en ? { en: e.en } : {}),
  tag: e.en ?? e.facet,
  text: e.summary,
  href: entityHref(e),
  ...(e.image ? { image: e.image } : {}),
  ...(e.figure ? { figure: e.figure } : {}),
});

/** The kinds on the shelf, in the registry's order, with their Czech names. */
export function kindNames(): Record<string, string> {
  return Object.fromEntries(shared().kinds.filter((k) => !k.personal).map((k) => [k.id, k.title]));
}

/** Every item of the library: every row of every public kind. */
export function library(): LibraryItem[] {
  const w = shared();
  return w.kinds.filter((k) => !k.personal).flatMap((k) => w.rows(k.id).map(itemOf));
}

/** Items of a kind (all kinds when null) that contain every word of the query. */
export function find(q: string, kind: string | null): LibraryItem[] {
  const names = kindNames();
  return library().filter((i) => (!kind || i.kind === kind)
    && matches(q, `${i.name} ${i.tag} ${i.text} ${names[i.kind]}`));
}

/**
 * One card of a shelf. A word is broken anywhere rather than pushed past the screen: a
 * threshold's tag is the path of its file (content/thresholds/<NAME>.json, about 40 characters),
 * wider than a phone's card, and a grid track would otherwise grow to the longest word.
 */
export function card(i: LibraryItem): string {
  const art = i.image
    ? `<img src="${esc(`${import.meta.env.BASE_URL}${i.image}`)}" alt="" width="480" height="360"
        loading="lazy" class="block h-auto w-full rounded-lg bg-gray-950" />`
    : i.figure ? `<span class="mx-auto block w-full max-w-48 text-gray-900 dark:text-white
        [&>svg]:h-auto [&>svg]:w-full" aria-hidden="true">${figureSvg(i.figure,
        { at: FIGURE_AT })}</span>` : '';
  return `<li><a href="${esc(i.href)}" data-card data-testid="library-item" data-kind="${esc(
    i.kind)}" data-id="${esc(i.id)}" class="${CARD_LINK} flex min-w-0 flex-col gap-2
    [overflow-wrap:anywhere]">${art}
    <span class="text-xs font-semibold text-primary-800 dark:text-primary-400">${esc(i.tag)}</span>
    <span class="text-lg font-bold text-gray-900 dark:text-white">${esc(i.name)}
    </span><span class="text-sm text-gray-600 dark:text-gray-300">${esc(i.text)}</span></a></li>`;
}

function shelf(kind: string, name: string, items: LibraryItem[], all: boolean): string {
  const shown = all ? items : items.slice(0, SHELF);
  const more = items.length - shown.length;
  return `<section class="mb-8" aria-labelledby="shelf-${esc(kind)}" data-testid="shelf-${esc(
    kind)}">
    <h2 id="shelf-${esc(kind)}" class="mb-3 text-xl font-bold text-gray-900 dark:text-white"
      >${esc(name)} <span class="digits text-gray-600 dark:text-gray-400">${items.length}</span>
    </h2>
    <ul class="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">${shown.map(card).join('')}
      ${more > 0 ? `<li><a href="${esc(kindHref(kind))}" data-card data-testid="shelf-more"
        data-kind="${esc(kind)}" class="${CARD_LINK} flex h-full flex-col justify-center gap-2">
        <span class="text-lg font-bold text-gray-900 dark:text-white">Všechny: ${esc(name)}</span>
        <span class="text-sm text-gray-600 dark:text-gray-300">Ještě ${plural(more, 'karta',
          'karty', 'karet')} na stránce s hledáním a filtry.</span></a></li>` : ''}
    </ul></section>`;
}

/** #/knihovna?q=<words>&kind=<kind>: the search and the chosen kind live in the address. */
export function renderLibrary(root: HTMLElement, route: Route): () => void {
  const names = kindNames();
  const kinds = Object.keys(names);
  const asked = route.params.get('kind');
  const kind = asked && kinds.includes(asked) ? asked : null;
  let q = route.params.get('q') ?? '';

  root.innerHTML = `${pageHeader('Knihovna', [['Knihovna', '#/knihovna']])}
    <div class="${CARD} mb-4 max-w-3xl">
      <p class="text-base text-gray-700 dark:text-gray-300">Všechno, co aplikace zná, na jednom
        místě: cviky, techniky, chyby, veličiny, prahy, plány a pojmy. Každá karta vede na
        stránku věci s podrobnostmi a souvislostmi, a kde je co měřit, i s živým grafem.</p>
      <p class="mt-2 text-base text-gray-700 dark:text-gray-300">Hledej slovem (diakritika
        ani velká písmena nevadí), nebo vyber druh. Bez hledání ukazuje každá police prvních
        ${SHELF} karet; zbytek je na stránce druhu. Druhy se všemi počty jsou v
        <a href="#/k" data-testid="library-hub" class="font-medium text-primary-800 underline
        dark:text-primary-400">rejstříku</a>.</p>
    </div>
    <form role="search" class="mb-3" data-testid="library-form">
      <label for="library-q" class="sr-only">Hledat v knihovně</label>
      <div class="relative">
        <div class="pointer-events-none absolute inset-y-0 start-0 flex items-center ps-3
          text-gray-500 dark:text-gray-400">${icon('target', 'h-4 w-4')}</div>
        <input id="library-q" type="search" data-testid="library-search" value="${esc(q)}"
          placeholder="Hledat: hák, klik, začátečník…" autocomplete="off"
          class="${INPUT} min-h-12 ps-10" /></div>
    </form>
    <nav aria-label="Druhy v knihovně" class="mb-4 flex flex-wrap gap-2" data-bind="kinds"></nav>
    <p class="mb-4 text-sm text-gray-600 dark:text-gray-300" role="status"
      data-testid="library-count"></p>
    <div data-bind="shelves"></div>`;

  const at = (s: string) => root.querySelector<HTMLElement>(s)!;
  const paint = () => {
    at('[data-bind="kinds"]').innerHTML = [null, ...kinds].map((k) => `<a
      href="${esc(href('/knihovna', { kind: k ?? undefined, q }))}" data-testid="kind-${k ?? 'all'}"
      ${k === kind ? 'aria-current="true"' : ''} class="inline-flex min-h-11 items-center
      rounded-full border px-4 text-sm font-medium ${k === kind
        ? 'border-primary-400 bg-primary-400 text-gray-900'
        : 'border-gray-300 text-gray-900 hover:bg-gray-100 dark:border-gray-600 dark:text-white '
          + 'dark:hover:bg-gray-700'}">${esc(k ? names[k] : 'Vše')}
      <span class="digits ms-2 text-xs">${find(q, k).length}</span></a>`).join('');
    const found = find(q, kind);
    at('[data-testid="library-count"]').textContent = found.length
      ? `Nalezeno: ${found.length}` : 'Nic takového v knihovně není. Zkus jiné slovo.';
    at('[data-bind="shelves"]').innerHTML = kinds
      .map((k) => [k, found.filter((i) => i.kind === k)] as const)
      .filter(([, items]) => items.length)
      .map(([k, items]) => shelf(k, names[k], items, Boolean(q.trim() || kind))).join('');
  };
  paint();
  const input = root.querySelector<HTMLInputElement>('#library-q')!;
  input.addEventListener('input', () => {
    q = input.value;
    setParams({ q: q || null });
    paint();
  });
  at('form').addEventListener('submit', (e) => e.preventDefault());
  return () => undefined;
}
