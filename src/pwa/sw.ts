import type { SwManifest } from './precache';

/**
 * The service worker. One cache per build (`boxer-<version>`): install stores the app shell, the
 * pose kernel, the pose model and the MediaPipe runtime, bypassing the HTTP cache so a deploy is
 * never filled from the last one's files; activate drops every older `boxer-` cache and takes the
 * open pages over. A request in scope is answered from the cache first, else from the network
 * (and stored, so a page visited once works offline too); a navigation under app/ that neither
 * can answer gets the app shell, whose hash router opens the asked-for view.
 *
 * The DOM library has no service-worker types; these are the few members the worker uses.
 */
export interface SwEvent {
  waitUntil(p: Promise<unknown>): void;
}
export interface SwFetchEvent extends SwEvent {
  request: Request;
  respondWith(r: Promise<Response>): void;
}
export interface SwScope {
  registration: { scope: string };
  caches: CacheStorage;
  // network: the worker's own fetch, same origin only (the site's files, within its scope).
  fetch(r: Request): Promise<Response>;
  skipWaiting(): Promise<void>;
  clients: { claim(): Promise<void> };
  addEventListener(type: 'install' | 'activate', fn: (e: SwEvent) => void): void;
  addEventListener(type: 'fetch', fn: (e: SwFetchEvent) => void): void;
}

export const CACHE_PREFIX = 'boxer-';

/** Never cached: production is asked which commit it serves through this file. */
const NEVER = /\/revision\.txt$/;

export const cacheName = (m: SwManifest) => `${CACHE_PREFIX}${m.version}`;

/** Installs the handlers on `sw` for the build described by `m`. */
export function serve(sw: SwScope, m: SwManifest): void {
  const name = cacheName(m);
  const base = sw.registration.scope;
  const shell = new URL(m.shell, base).href;

  sw.addEventListener('install', (e) => e.waitUntil((async () => {
    const cache = await sw.caches.open(name);
    await cache.addAll(m.files.map((f) => new Request(new URL(f, base).href, { cache: 'reload' })));
    await sw.skipWaiting();
  })()));

  sw.addEventListener('activate', (e) => e.waitUntil((async () => {
    const old = (await sw.caches.keys()).filter((k) => k.startsWith(CACHE_PREFIX) && k !== name);
    await Promise.all(old.map((k) => sw.caches.delete(k)));
    await sw.clients.claim();
  })()));

  sw.addEventListener('fetch', (e) => {
    const req = e.request;
    if (req.method !== 'GET' || !req.url.startsWith(base) || NEVER.test(new URL(req.url).pathname)) {
      return;
    }
    e.respondWith(answer(sw, name, req, shell));
  });
}

/** Cache first, then the network (stored when whole and our own), then the shell offline. */
export async function answer(
  sw: SwScope, name: string, req: Request, shell: string,
): Promise<Response> {
  const cache = await sw.caches.open(name);
  const page = req.mode === 'navigate';
  // A page is cached under its directory; its query string and hash never change the file.
  const key = page ? req.url.replace(/[?#].*$/, '').replace(/index\.html$/, '') : req;
  // Pages vary on Accept-Encoding, which a script's request never carries: the body is the same.
  const hit = await cache.match(key, { ignoreVary: true });
  if (hit) return hit;
  try {
    // network: a file of this site, asked for by the page, within the worker's scope.
    const res = await sw.fetch(req);
    if (res.status === 200 && res.type === 'basic') await cache.put(key, res.clone());
    return res;
  } catch (err) {
    const fallback = page && req.url.startsWith(shell)
      ? await cache.match(shell, { ignoreVary: true }) : undefined;
    if (fallback) return fallback;
    throw err;
  }
}
