import { entryById } from '../analysis/glossary';
import { TECHNIQUES } from '../analysis/techniques';
import { techniqueKindOf } from '../entities/kinds/refs';
import { parseEntityPath } from '../entities/route';
import { parse } from '../ui/router';
import { routeAt, type RoutePath } from '../ui/routes';
import { ambient, mountAmbient as mount, type Ambient } from './index';
import { LOOKS, type AmbientKind } from './kinds';
import type { Busy } from './policy';

// The app's side of the background: the kind of the page the address names. An entity's own
// kind wins (an entity page's #/k/<kind>, the library's ?kind=, the glossary's ?group= or the group
// of its ?term=); otherwise the place in the navigation.

/** The kind of every route of src/ui/routes.ts: a route without one does not compile. */
export const ROUTE_KIND: Record<RoutePath, AmbientKind> = {
  '/': 'overview',
  '/trenink': 'training',
  '/plany': 'plan',
  '/ar': 'training',
  '/knihovna': 'library',
  '/navody': 'exercise',
  '/historie': 'session',
  '/analyza': 'session',
  '/nastaveni': 'settings',
  '/slovnik': 'term',
  '/galerie': 'technique',
  '/laborator': 'technique',
  '/analyzator': 'metric',
  // The entity pages sit under the library, the shelf that leads to them.
  '/k': 'library',
};

/** The routes that need the device for themselves: those that recognise a pose, from the camera
 *  or the demo, and the 3D views. */
export const BUSY_ROUTES: Partial<Record<RoutePath, Busy>> = {
  '/trenink': 'pose',
  '/ar': 'pose',
  '/galerie': '3d',
  '/laborator': '3d',
};

const routeOfPath = (path: string) => routeAt(path)?.path as RoutePath | undefined;

const known = (k: string | null | undefined): k is AmbientKind => !!k && k in LOOKS;

export function appKind(hash: string = location.hash): AmbientKind {
  const r = parse(hash);
  const asked = [parseEntityPath(r.path)?.kind, r.params.get('kind'), r.params.get('group'),
    entryById(r.params.get('term') ?? '')?.group].find(known);
  return asked ?? ROUTE_KIND[routeOfPath(r.path) ?? '/'];
}

/**
 * What needs the device at an address: BUSY_ROUTES, and the 3D skeleton (src/viz3d/panel.ts) on
 * the two pages that show one technique, its guide and its entity page.
 */
export function busyAt(hash: string = location.hash): Busy {
  const r = parse(hash);
  const path = routeOfPath(r.path) ?? '/';
  const e = parseEntityPath(r.path);
  const card = TECHNIQUES.some((t) => (path === '/navody' ? t.id === r.params.get('t')
    : t.id === e?.id && techniqueKindOf(t) === e.kind));
  return BUSY_ROUTES[path] ?? (card ? '3d' : 'no');
}

/** The app mounts the background and keeps it on the page's kind, out of the way of its work. */
export function mountAmbient(root: HTMLElement): Ambient {
  const sync = () => ambient.set({ palette: appKind(), busy: busyAt() });
  window.addEventListener('hashchange', sync);
  mount(root);
  sync();
  return ambient;
}
