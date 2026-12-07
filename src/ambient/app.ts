import { entryById } from '../analysis/glossary';
import { parseEntityPath } from '../entities/route';
import { parse } from '../ui/router';
import { ambient, mountAmbient as mount, type Ambient } from './index';
import { LOOKS, type AmbientKind } from './kinds';

// The app's side of the background: the kind of the page the address names. An entity's own
// kind wins (an entity page's #/k/<kind>, the library's ?kind=, the glossary's ?group= or the group
// of its ?term=); otherwise the place in the navigation.

/** The kind of each place in the app's navigation (NAV in src/main.ts). */
export const ROUTE_KIND: Record<string, AmbientKind> = {
  '/': 'overview',
  '/trenink': 'training',
  '/plany': 'plan',
  '/knihovna': 'library',
  '/navody': 'exercise',
  '/historie': 'session',
  '/nastaveni': 'settings',
  '/slovnik': 'term',
  '/analyzator': 'metric',
};

const known = (k: string | null | undefined): k is AmbientKind => !!k && k in LOOKS;

export function appKind(hash: string = location.hash): AmbientKind {
  const r = parse(hash);
  const entity = parseEntityPath(r.path);
  const asked = [entity?.kind, r.params.get('kind'), r.params.get('group'),
    entryById(r.params.get('term') ?? '')?.group].find(known);
  // The entity pages sit under the library, the shelf that leads to them.
  return asked ?? (entity ? 'library' : ROUTE_KIND[r.path] ?? 'overview');
}

/**
 * The app mounts the background and keeps it on the page's kind. Training feeds it the live pose
 * and, since the pose model and the live charts need the main thread, keeps it on the lite tier.
 */
export function mountAmbient(root: HTMLElement): Ambient {
  const sync = () => {
    const training = parse().path === '/trenink';
    ambient.set({ palette: appKind(), source: training ? 'live' : 'demo', busy: training });
  };
  window.addEventListener('hashchange', sync);
  mount(root);
  sync();
  return ambient;
}
