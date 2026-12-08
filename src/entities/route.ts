import { href } from '../ui/router';
import type { Ref } from './types';

/**
 * Addresses of the entity pages: #/k (every kind), #/k/<kind> (one kind's index) and
 * #/k/<kind>/<id> (one row). The kind and the id are the tables' own, so a new row has an
 * address the day it is added.
 */
export const ENTITY_ROOT = '/k';

export const entityPath = (r: Ref): string =>
  `${ENTITY_ROOT}/${r.kind}/${encodeURIComponent(r.id)}`;

export const entityHref = (r: Ref, params: Record<string, string | undefined> = {}): string =>
  href(entityPath(r), params);

export const kindHref = (kind: string, params: Record<string, string | undefined> = {}):
  string => href(`${ENTITY_ROOT}/${kind}`, params);

/** The kind and id a path names: {} for the root, null for a path that is not an entity's. */
export function parseEntityPath(path: string): { kind?: string; id?: string } | null {
  if (path !== ENTITY_ROOT && !path.startsWith(`${ENTITY_ROOT}/`)) return null;
  const [kind, ...rest] = path.slice(ENTITY_ROOT.length + 1).split('/');
  const id = rest.join('/');
  let decoded = id;
  try {
    decoded = decodeURIComponent(id);
  } catch {
    // A malformed escape is looked up as typed and then reported as an unknown row.
  }
  return { ...(kind ? { kind } : {}), ...(id ? { id: decoded } : {}) };
}
