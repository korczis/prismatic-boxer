import { ENTITY_ROOT, parseEntityPath } from '../entities/route';
import { tr } from '../i18n/pair';
// The programme's name and sentence only: the programme itself loads with its page.
import POSTPARTUM from '../postpartum/label.json' with { type: 'json' };

/**
 * The route table: every address of the app, read by the navigation, the page titles, the
 * breadcrumb, the 404 page, the card gate (tests/e2e/cards.spec.ts) and the mobile-first gate.
 * A new view is one entry here plus its view in src/ui/places.ts (the compiler refuses a route
 * without a view); nothing else names it. No DOM here, so the tests import it too.
 */
export const ROUTES = [
  {
    path: '/', label: 'Přehled', icon: 'home', tab: true, group: 0,
    blurb: 'Dnešní den, týdenní cíl, rychlý start a poslední tréninky.',
  },
  {
    path: '/trenink', label: 'Trénink', icon: 'camera', tab: true, group: 0,
    blurb: 'Kamera nebo ukázka bez kamery: počítá opakování a hlídá techniku.',
  },
  {
    path: '/plany', label: 'Plány', icon: 'routine', tab: true, group: 0,
    blurb: 'Vícedenní tréninkové plány, každý den s vlastním zaměřením.',
  },
  {
    // Its name and sentence are the programme's own data (src/postpartum/label.json).
    path: '/po-porodu', label: tr(POSTPARTUM.title), icon: 'heart', tab: false, group: 0,
    blurb: tr(POSTPARTUM.lead),
  },
  {
    path: '/ar', label: 'AR lapy', icon: 'aim', tab: false, group: 0,
    blurb: 'Virtuální lapy nad obrazem z kamery: objeví se u tvého těla a ty je trefuješ.',
  },
  {
    path: '/historie', label: 'Historie', icon: 'history', tab: true, group: 0,
    blurb: 'Deník tréninků: kalendář, zápisy jednotlivých dnů a záloha deníku do souboru.',
  },
  {
    path: '/analyza', label: 'Analýzy', icon: 'chart', tab: false, group: 0,
    blurb: 'Tvůj deník v grafech: trendy, údery, známky techniky, chyby a osobní rekordy.',
  },
  {
    path: '/knihovna', label: 'Knihovna', icon: 'library', tab: false, group: 1,
    blurb: 'Všechny cviky a boxerské techniky na jednom místě.',
  },
  {
    path: '/navody', label: 'Návody', icon: 'book', tab: false, group: 1,
    blurb: 'Jak cvik provést, kam postavit kameru a jaké chyby aplikace pozná.',
  },
  {
    path: '/slovnik', label: 'Slovník', icon: 'glossary', tab: false, group: 1,
    blurb: 'Pojmy tréninku a měření, každý s vysvětlením a odkazy.',
  },
  {
    path: '/galerie', label: '3D galerie', icon: 'cube', tab: false, group: 1,
    blurb: 'Každá technika jako průhledná kostra v pohybu, podle skupin.',
  },
  {
    path: '/laborator', label: '3D laboratoř', icon: 'beaker', tab: false, group: 1,
    blurb: 'Jedna kostra zblízka: otáčej ji, zpomal a zapínej vrstvy biomechaniky.',
  },
  {
    path: '/analyzator', label: 'Analyzátor', icon: 'target', tab: false, group: 1,
    blurb: 'Přehraj si cvik skutečným analyzátorem a sleduj, jak jeho prahy mění výsledek.',
  },
  {
    // Every row of every table has a page under it (src/entities): the library leads there.
    path: '/k', label: 'Rejstřík', icon: 'library', tab: false, group: null,
    blurb: 'Každý cvik, technika, chyba, veličina i práh na vlastní stránce, provázané odkazy.',
  },
  {
    path: '/nastaveni', label: 'Nastavení', icon: 'settings', tab: false, group: 2,
    blurb: 'Série a opakování cviků, sestava, týdenní cíl, údaje o těle, zvuk a vzhled.',
  },
] as const satisfies readonly RouteInfo[];

/** One place: its address and name (title, breadcrumb, navigation, announcement), one sentence
 *  of what it is for, its icon, the phone's bottom bar (`tab`; its sheet Víc holds the others)
 *  and the sidebar list (`group`, null keeps it out of the menu: an embed, a deep tool). */
export interface RouteInfo {
  path: string;
  label: string;
  blurb: string;
  icon: string;
  tab: boolean;
  group: number | null;
}

export type RoutePath = (typeof ROUTES)[number]['path'];

/** The sidebar's lists, in order: training, knowledge, the app itself. */
export const GROUPS = 1 + Math.max(...ROUTES.map((r) => r.group ?? 0));

/** The route of a path, or undefined when none: an entity's page belongs to `/k`. */
export function routeAt(path: string): RouteInfo | undefined {
  const own = parseEntityPath(path) ? ENTITY_ROOT : path;
  return ROUTES.find((r) => r.path === own);
}

/** The route of a hash address (`#/plany?plan=x` -> `/plany`), or undefined when none. */
export const routeOf = (hash: string): RouteInfo | undefined =>
  routeAt(hash.replace(/^#/, '').replace(/\?.*$/, '') || '/');
