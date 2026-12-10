import { entryById } from '../analysis/glossary';
import { parseEntityPath } from '../entities/route';
import { parse } from '../ui/router';
import { routeAt, type RoutePath } from '../ui/routes';
import { ambient, mountAmbient as mount, type Ambient } from './index';
import { LOOKS, type AmbientKind } from './kinds';

// The app's side of the background: the kind of the page the address names. An entity's own
// kind wins (an entity page's #/k/<kind>, the library's ?kind=, the glossary's ?group= or the group
// of its ?term=); otherwise the place in the navigation.

/** The kind of every route of src/ui/routes.ts: a route without one does not compile. */
export const ROUTE_KIND: Record<RoutePath, AmbientKind> = {
  '/': 'overview',
  '/trenink': 'training',
  '/plany': 'plan',
  '/po-porodu': 'plan',
  '/ar': 'training',
  '/akademie': 'library',
  '/knihovna': 'library',
  '/navody': 'exercise',
  '/historie': 'session',
  '/analyza': 'session',
  '/zmeny': 'settings',
  '/api': 'settings',
  '/nastaveni': 'settings',
  '/slovnik': 'term',
  '/galerie': 'technique',
  '/laborator': 'technique',
  '/analyzator': 'metric',
  // The entity pages sit under the library, the shelf that leads to them.
  '/k': 'library',
};

/** The routes that recognise a pose, from the camera or the demo: the device is all theirs. */
export const POSE_ROUTES: readonly RoutePath[] = ['/trenink', '/ar'];

const routeOfPath = (path: string) => routeAt(path)?.path as RoutePath | undefined;

const known = (k: string | null | undefined): k is AmbientKind => !!k && k in LOOKS;

export function appKind(hash: string = location.hash): AmbientKind {
  const r = parse(hash);
  const asked = [parseEntityPath(r.path)?.kind, r.params.get('kind'), r.params.get('group'),
    entryById(r.params.get('term') ?? '')?.group].find(known);
  return asked ?? ROUTE_KIND[routeOfPath(r.path) ?? '/'];
}

/** Whether the page at an address recognises a pose. */
export const posesAt = (hash: string = location.hash): boolean =>
  (POSE_ROUTES as readonly string[]).includes(routeOfPath(parse(hash).path) ?? '');

/** The app mounts the background and keeps it on the page's kind; on POSE_ROUTES there is none. */
export function mountAmbient(root: HTMLElement): Ambient {
  const sync = () => ambient.set({ palette: appKind(), pose: posesAt() });
  window.addEventListener('hashchange', sync);
  mount(root);
  sync();
  return ambient;
}
