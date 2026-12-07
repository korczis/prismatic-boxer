import { GLOSSARY, GROUP_NAME, type GlossaryGroup } from '../analysis/glossary';
import { faultsOf, GUIDES } from '../guides/catalogue';
import { guideOf } from '../guides/techniques';
import { EXERCISES } from '../vision/types';
import { planCamera, PLANS } from '../workout/plans';
import { CARD, esc, icon, INPUT, pageHeader } from './dom';
import { FIGURE_AT, figureSvg, type FigureSpec } from './figure';
import { matches } from './format';
import {
  BODY_TEXT, CAMERA_TEXT, counted, EXERCISE_NAME, EXERCISE_TAG, FACING_TEXT, LEVEL_TEXT,
} from './labels';
import { href, setParams, type Route } from './router';

/**
 * The library: one shelf over what the app already knows. Exercises come from the guides, plans
 * from the plan catalogue, the rest from the glossary; an item only leads to its own page (a
 * technique to its guide), so nothing is described twice.
 */
export type LibraryKind = 'exercise' | 'plan' | GlossaryGroup;

export interface LibraryItem {
  kind: LibraryKind;
  id: string;
  name: string;
  /** A short line above the text: the English term, the level, the muscle group. */
  tag: string;
  text: string;
  href: string;
  image?: string;
  figure?: FigureSpec;
}

export const KIND_NAME: Record<LibraryKind, string> = {
  exercise: 'Cviky', plan: 'Plány', ...GROUP_NAME,
};
const KINDS = Object.keys(KIND_NAME) as LibraryKind[];

export const LIBRARY: readonly LibraryItem[] = [
  ...EXERCISES.map((ex): LibraryItem => ({
    kind: 'exercise',
    id: ex,
    name: EXERCISE_NAME[ex],
    tag: EXERCISE_TAG[ex],
    text: `${BODY_TEXT[GUIDES[ex].camera.body]}, ${FACING_TEXT[GUIDES[ex].camera.facing]}. `
      + `Aplikace hlídá ${counted('fault', faultsOf(ex).length)}.`,
    href: href('/navody', { ex }),
    image: `${import.meta.env.BASE_URL}guides/${ex}.svg`,
  })),
  ...PLANS.map((p): LibraryItem => ({
    kind: 'plan',
    id: p.id,
    name: p.name,
    tag: `${LEVEL_TEXT[p.level]} · ${counted('training', p.days.length)}`,
    text: `${p.summary} ${CAMERA_TEXT[planCamera(p)]}.`,
    href: href('/plany', { plan: p.id }),
  })),
  ...GLOSSARY.map((e): LibraryItem => ({
    kind: e.group,
    id: e.id,
    name: e.name,
    tag: e.en ?? GROUP_NAME[e.group],
    text: e.text,
    // A technique leads to its guide (how to do it), the rest to the glossary (what it is).
    href: guideOf(e.id) ? href('/navody', { t: e.id }) : href('/slovnik', { term: e.id }),
    figure: e.figure,
  })),
];

/** Items of a kind (all kinds when null) that contain every word of the query. */
export const find = (q: string, kind: LibraryKind | null): LibraryItem[] =>
  LIBRARY.filter((i) => (!kind || i.kind === kind)
    && matches(q, `${i.name} ${i.tag} ${i.text} ${KIND_NAME[i.kind]}`));

function card(i: LibraryItem): string {
  const art = i.image
    ? `<img src="${esc(i.image)}" alt="" width="480" height="360" loading="lazy"
        class="block h-auto w-full rounded-lg bg-gray-950" />`
    : i.figure ? `<span class="mx-auto block w-full max-w-48 text-gray-900 dark:text-white
        [&>svg]:h-auto [&>svg]:w-full" aria-hidden="true">${figureSvg(i.figure,
        { at: FIGURE_AT })}</span>` : '';
  return `<li><a href="${esc(i.href)}" data-testid="library-item" data-kind="${i.kind}"
    data-id="${esc(i.id)}" class="${CARD} flex h-full flex-col gap-2 hover:border-primary-400
    dark:hover:border-primary-400">${art}
    <span class="text-xs font-semibold text-primary-800 dark:text-primary-400">${esc(i.tag)}</span>
    <span class="text-lg font-bold text-gray-900 dark:text-white">${esc(i.name)}</span>
    <span class="text-sm text-gray-600 dark:text-gray-300">${esc(i.text)}</span></a></li>`;
}

function shelf(kind: LibraryKind, items: LibraryItem[]): string {
  return `<section class="mb-8" aria-labelledby="shelf-${kind}" data-testid="shelf-${kind}">
    <h2 id="shelf-${kind}" class="mb-3 text-xl font-bold text-gray-900 dark:text-white"
      >${esc(KIND_NAME[kind])}</h2>
    <ul class="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">${items.map(card).join('')}
    </ul></section>`;
}

/** #/knihovna?q=<words>&kind=<kind>: the search and the chosen kind live in the address. */
export function renderLibrary(root: HTMLElement, route: Route): () => void {
  const asked = route.params.get('kind') as LibraryKind | null;
  const kind = asked && KINDS.includes(asked) ? asked : null;
  let q = route.params.get('q') ?? '';

  root.innerHTML = `${pageHeader('Knihovna', [['Knihovna', '#/knihovna']])}
    <p class="mb-4 max-w-2xl text-base text-gray-600 dark:text-gray-300">Cviky, techniky, chyby
      a plány na jednom místě. Klepni na kartu a uvidíš, jak se to dělá a jak to aplikace
      pozná.</p>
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
    at('[data-bind="kinds"]').innerHTML = [null, ...KINDS].map((k) => `<a
      href="${esc(href('/knihovna', { kind: k ?? undefined, q }))}" data-testid="kind-${k ?? 'all'}"
      ${k === kind ? 'aria-current="true"' : ''} class="inline-flex min-h-11 items-center
      rounded-full border px-4 text-sm font-medium ${k === kind
        ? 'border-primary-400 bg-primary-400 text-gray-900'
        : 'border-gray-300 text-gray-900 hover:bg-gray-100 dark:border-gray-600 dark:text-white '
          + 'dark:hover:bg-gray-700'}">${esc(k ? KIND_NAME[k] : 'Vše')}
      <span class="digits ms-2 text-xs">${find(q, k).length}</span></a>`).join('');
    const found = find(q, kind);
    at('[data-testid="library-count"]').textContent = found.length
      ? `Nalezeno: ${found.length}` : 'Nic takového v knihovně není. Zkus jiné slovo.';
    at('[data-bind="shelves"]').innerHTML = KINDS
      .map((k) => [k, found.filter((i) => i.kind === k)] as const)
      .filter(([, items]) => items.length).map(([k, items]) => shelf(k, items)).join('');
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
