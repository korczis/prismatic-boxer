import { ENTITY_ROOT, parseEntityPath } from '../entities/route';
import type { LocalizedText } from '../i18n/generated';
import type { Locale } from '../i18n/scheme.mjs';
import { localized, t, translate } from '../i18n/t';
// The programme's name and sentence only (a LocalizedText definition): the programme itself
// loads with its page.
import POSTPARTUM from '../../content/postpartum/label.json' with { type: 'json' };

/**
 * The route table: every address of the app, read by the navigation, the page titles, the
 * breadcrumb, the 404 page, the card gate (tests/e2e/cards.spec.ts) and the mobile-first gate.
 * A new view is one entry here plus its view in src/ui/places.ts (the compiler refuses a route
 * without a view); nothing else names it. No DOM here, so the tests import it too. The names
 * and blurbs are the catalogue's (content/i18n/routes.json), in the page's language; the paths
 * are the same in every language.
 */
export const ROUTES = [
  {
    path: '/', label: t('routes.overview.label'), icon: 'home', tab: true, group: 0,
    blurb: t('routes.overview.blurb'), id: 'overview',
  },
  {
    path: '/trenink', label: t('routes.training.label'), icon: 'camera', tab: true, group: 0,
    blurb: t('routes.training.blurb'), id: 'training',
  },
  {
    path: '/plany', label: t('routes.plans.label'), icon: 'routine', tab: true, group: 0,
    blurb: t('routes.plans.blurb'), id: 'plans',
  },
  {
    // Its name and sentence are the programme's own data (content/postpartum/label.json).
    path: '/po-porodu', label: localized(POSTPARTUM.title), icon: 'heart', tab: false, group: 0,
    blurb: localized(POSTPARTUM.lead), id: 'postpartum',
  },
  {
    path: '/ar', label: t('routes.ar.label'), icon: 'aim', tab: false, group: 0,
    blurb: t('routes.ar.blurb'), id: 'ar',
  },
  {
    path: '/historie', label: t('routes.history.label'), icon: 'history', tab: true, group: 0,
    blurb: t('routes.history.blurb'), id: 'history', sub: 'journal',
  },
  {
    path: '/analyza', label: t('routes.analyses.label'), icon: 'chart', tab: false, group: 0,
    blurb: t('routes.analyses.blurb'), id: 'analyses', sub: 'journal',
  },
  {
    path: '/akademie', label: t('routes.academy.label'), icon: 'academy', tab: false, group: 1,
    blurb: t('routes.academy.blurb'), id: 'academy',
  },
  {
    path: '/knihovna', label: t('routes.library.label'), icon: 'library', tab: false, group: 1,
    blurb: t('routes.library.blurb'), id: 'library',
  },
  {
    path: '/navody', label: t('routes.guides.label'), icon: 'book', tab: false, group: 1,
    blurb: t('routes.guides.blurb'), id: 'guides',
  },
  {
    path: '/slovnik', label: t('routes.glossary.label'), icon: 'glossary', tab: false, group: 1,
    blurb: t('routes.glossary.blurb'), id: 'glossary',
  },
  {
    path: '/galerie', label: t('routes.gallery.label'), icon: 'cube', tab: false, group: 1,
    blurb: t('routes.gallery.blurb'), id: 'gallery', sub: 'lab',
  },
  {
    path: '/laborator', label: t('routes.laboratory.label'), icon: 'beaker', tab: false, group: 1,
    blurb: t('routes.laboratory.blurb'), id: 'laboratory', sub: 'lab',
  },
  {
    path: '/analyzator', label: t('routes.analyser.label'), icon: 'target', tab: false, group: 1,
    blurb: t('routes.analyser.blurb'), id: 'analyser', sub: 'lab',
  },
  {
    // Every row of every table has a page under it (src/entities): the library leads there.
    path: '/k', label: t('routes.index.label'), icon: 'library', tab: false, group: null,
    blurb: t('routes.index.blurb'), id: 'index',
  },
  {
    path: '/zmeny', label: t('routes.changes.label'), icon: 'tag', tab: false, group: 2,
    blurb: t('routes.changes.blurb'), id: 'changes',
  },
  {
    path: '/api', label: t('routes.api.label'), icon: 'code', tab: false, group: 2,
    blurb: t('routes.api.blurb'), id: 'api',
  },
  {
    path: '/nastaveni', label: t('routes.settings.label'), icon: 'settings', tab: false, group: 2,
    blurb: t('routes.settings.blurb'), id: 'settings',
  },
] as const satisfies readonly RouteInfo[];

/** One place: its address and name (title, breadcrumb, navigation, announcement), one sentence
 *  of what it is for, its icon, the phone's bottom bar (`tab`; its sheet Víc holds the others)
 *  and the sidebar list (`group`, null keeps it out of the menu: an embed, a deep tool). */
export interface RouteInfo {
  path: string;
  /** Its key in the catalogue: `routes.<id>.label`, `routes.<id>.blurb` (content/i18n). */
  id: string;
  label: string;
  blurb: string;
  icon: string;
  tab: boolean;
  group: number | null;
  /** A subgroup of its group (SUBGROUPS): the sidebar folds it under one collapsible item. */
  sub?: SubgroupId;
}

export type RoutePath = (typeof ROUTES)[number]['path'];

/** The routes named by their own data rather than by the routes namespace of the catalogue. */
const OWN_NAMES: Readonly<Record<string, LocalizedText>> = { postpartum: POSTPARTUM.title };

/** A route's name in `locale`: the catalogue's (`routes.<id>.label`), or its own data's. */
export const routeName = (r: Pick<RouteInfo, 'id'>, locale: Locale): string =>
  (OWN_NAMES[r.id] ? localized(OWN_NAMES[r.id], locale)
    : translate(`routes.${r.id}.label`, undefined, locale));

/** The sidebar's lists, in order: training, knowledge, the app itself. Their headings are the
 *  catalogue's `shell.group.<id>`. */
export const GROUP_IDS = ['training', 'knowledge', 'app'] as const;
export const GROUPS = 1 + Math.max(...ROUTES.map((r) => r.group ?? 0));

/** The sidebar's subgroups, each a collapsible item with its icon; its name is the catalogue's
 *  `shell.sub.<id>`. A route names its subgroup by `sub`. */
export const SUBGROUPS = { journal: { icon: 'history' }, lab: { icon: 'cube' } } as const;
export type SubgroupId = keyof typeof SUBGROUPS;

/** The route of a path, or undefined when none: an entity's page belongs to `/k`. */
export function routeAt(path: string): RouteInfo | undefined {
  const own = parseEntityPath(path) ? ENTITY_ROOT : path;
  return ROUTES.find((r) => r.path === own);
}

/** The route of a hash address (`#/plany?plan=x` -> `/plany`), or undefined when none. */
export const routeOf = (hash: string): RouteInfo | undefined =>
  routeAt(hash.replace(/^#/, '').replace(/\?.*$/, '') || '/');
