/** Hash routes: #/path?key=value. The state of a view lives in its address. */
export interface Route {
  path: string;
  params: URLSearchParams;
}

export function parse(hash: string = location.hash): Route {
  const raw = hash.replace(/^#/, '') || '/';
  const q = raw.indexOf('?');
  const path = (q < 0 ? raw : raw.slice(0, q)) || '/';
  return { path, params: new URLSearchParams(q < 0 ? '' : raw.slice(q + 1)) };
}

export function href(path: string, params: Record<string, string | undefined> = {}): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') p.set(k, v);
  const qs = p.toString();
  return `#${path}${qs ? `?${qs}` : ''}`;
}

/** Merges keys into the current address without a navigation (null removes a key). */
export function setParams(changes: Record<string, string | null>): void {
  const r = parse();
  for (const [k, v] of Object.entries(changes)) {
    if (v === null) r.params.delete(k);
    else r.params.set(k, v);
  }
  const qs = r.params.toString();
  try {
    history.replaceState(null, '', `#${r.path}${qs ? `?${qs}` : ''}`);
  } catch {
    // Safari refuses more than about a hundred changes in a short time. The view goes on; its next
    // change writes the address.
  }
}

export function go(path: string, params: Record<string, string | undefined> = {}): void {
  location.hash = href(path, params);
}
