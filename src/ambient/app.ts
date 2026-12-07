import { entryById } from '../analysis/glossary';
import { parse } from '../ui/router';
import { ambient, mountAmbient as mount, type Ambient } from './index';
import { LOOKS, type AmbientKind } from './kinds';

// The app's side of the background: the kind of the page the address names. An entity's own
// kind wins (the library's ?kind=, the glossary's ?group= or the group of its ?term=, or a path
// that starts with a kind, as an entity page's does); otherwise the place in the navigation.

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
};

const known = (k: string | null | undefined): k is AmbientKind => !!k && k in LOOKS;

export function appKind(hash: string = location.hash): AmbientKind {
  const r = parse(hash);
  const asked = [r.params.get('kind'), r.params.get('group'),
    entryById(r.params.get('term') ?? '')?.group, r.path.split('/')[1]].find(known);
  return asked ?? ROUTE_KIND[r.path] ?? 'overview';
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
