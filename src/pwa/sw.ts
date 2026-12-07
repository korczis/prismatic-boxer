import type { SwFile, SwManifest } from './precache';

/**
 * The service worker. One cache per build (`boxer-<version>`), so that a page always gets the
 * files of the build it was made with:
 *
 * - Install stores the build's pages, chunks and small files. A file whose bytes another build's
 *   cache already holds is copied, the rest is fetched past every HTTP and CDN cache, and a file
 *   that is not the build's (a CDN edge still on the last deploy) fails the install: the browser
 *   tries again at its next update check, and the version in use stays whole.
 * - A new version waits until the visitor accepts it (`skip-waiting`) or every page is closed.
 * - A page served from a cache is remembered with it. Its requests are answered from that cache,
 *   also after a newer worker took over and the server dropped the old chunks; a cache goes only
 *   when no open page can need it.
 * - The pose model and its runtime are stored on first use, or on `warm` (the installed app).
 * - Nothing goes to another origin. The pages' Content Security Policy is a meta element, which
 *   neither this worker nor a same-origin worker file inherits, so the worker keeps the promise
 *   itself: it refuses every request to another origin, and its own fetches follow no redirect.
 *
 * The DOM library has no service-worker types; these are the few members the worker uses.
 */
export interface SwEvent {
  waitUntil(p: Promise<unknown>): void;
}
export interface SwMessageEvent extends SwEvent {
  data: unknown;
}
export interface SwFetchEvent extends SwEvent {
  request: Request;
  clientId: string;
  resultingClientId: string;
  respondWith(r: Promise<Response>): void;
}
export interface SwScope {
  registration: { scope: string; active: unknown; waiting: unknown; installing: unknown };
  caches: CacheStorage;
  // network: the worker's own fetch, same origin only (the site's files, within its scope).
  fetch(r: Request, o?: RequestInit): Promise<Response>;
  skipWaiting(): Promise<void>;
  clients: {
    claim(): Promise<void>;
    matchAll(o: { type: 'window'; includeUncontrolled: true }): Promise<
      ReadonlyArray<{ id: string; url: string }>>;
  };
  addEventListener(type: 'install' | 'activate', fn: (e: SwEvent) => void): void;
  addEventListener(type: 'message', fn: (e: SwMessageEvent) => void): void;
  addEventListener(type: 'fetch', fn: (e: SwFetchEvent) => void): void;
}

export const CACHE_PREFIX = 'boxer-';
/** Which cache each open page was served from; kept in storage because a worker is restarted. */
export const CLIENTS = 'boxer.clients';
/** On every stored file: the sha256 of its bytes. */
export const HASH = 'x-boxer-hash';
/** Downloads at once during install, and tries per file. */
const LANES = 4;
const TRIES = 3;

export const cacheName = (m: SwManifest) => `${CACHE_PREFIX}${m.version}`;

async function sha256(bytes: ArrayBuffer): Promise<string> {
  const sum = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return [...sum].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Installs the handlers on `sw` for the build described by `m`. */
export function serve(sw: SwScope, m: SwManifest): void {
  const name = cacheName(m);
  const base = sw.registration.scope;
  const at = (url: string) => new URL(url, base).href;
  const shell = at(m.shell);
  const known = new Set(m.files.map((f) => at(f.url)));
  const lazy = new Map(m.lazy.map((f) => [at(f.url), f]));
  const clientKey = (id: string) => at(`__client/${id}`);

  const builds = async () => (await sw.caches.keys()).filter((k) => k.startsWith(CACHE_PREFIX));

  /** Stores `res` as the file `f`, without the transfer's headers; refuses other bytes. */
  async function keep(f: SwFile, res: Response): Promise<void> {
    const bytes = await res.arrayBuffer();
    if (res.status !== 200 || await sha256(bytes) !== f.hash) {
      throw new Error(`service worker: ${f.url} is not this build's (${res.status})`);
    }
    const headers = { 'content-type': res.headers.get('content-type') ?? '', [HASH]: f.hash };
    await (await sw.caches.open(name)).put(at(f.url), new Response(bytes, { headers }));
  }

  /** Copies `f` from any build's cache that holds the same bytes; false when none does. */
  async function copy(f: SwFile): Promise<boolean> {
    for (const k of [name, ...(await builds()).filter((b) => b !== name)]) {
      const hit = await (await sw.caches.open(k)).match(at(f.url));
      if (hit?.headers.get(HASH) !== f.hash) continue;
      if (k !== name) await (await sw.caches.open(name)).put(at(f.url), hit);
      return true;
    }
    return false;
  }

  async function store(f: SwFile): Promise<void> {
    if (await copy(f)) return;
    for (let tried = 1; ; tried++) {
      try {
        // The hash in the query asks the CDN for this build's file, not the one it has cached.
        // network: a file of this build, from this site.
        await keep(f, await sw.fetch(new Request(`${at(f.url)}?v=${f.hash}`, {
          cache: 'reload', redirect: 'error',
        })));
        return;
      } catch (err) {
        if (tried === TRIES) throw err;
      }
    }
  }

  /** The cache the page `id` was served from, if it was. */
  async function servedFrom(id: string): Promise<string | undefined> {
    const note = id ? await (await sw.caches.open(CLIENTS)).match(clientKey(id)) : undefined;
    return note?.text();
  }

  /** Drops the caches no open page can need. A page of unknown build may need any of them. */
  async function prune(): Promise<void> {
    // The next version is filling its cache, or waiting with it.
    if (sw.registration.installing || sw.registration.waiting) return;
    const open = (await sw.clients.matchAll({ type: 'window', includeUncontrolled: true }))
      .filter((c) => c.url.startsWith(base));
    const used = await Promise.all(open.map((c) => servedFrom(c.id)));
    if (used.includes(undefined)) return;
    const notes = await sw.caches.open(CLIENTS);
    const live = new Set(open.map((c) => clientKey(c.id)));
    for (const r of await notes.keys()) if (!live.has(r.url)) await notes.delete(r);
    for (const k of await builds()) if (k !== name && !used.includes(k)) await sw.caches.delete(k);
  }

  /** A page: this build's, else the server's answer, else (offline, under app/) the app. */
  async function page(e: SwFetchEvent): Promise<Response> {
    const url = e.request.url.replace(/[?#].*$/, '').replace(/\/index\.html$/, '/');
    // As the server does: a page's relative links need its directory.
    if (known.has(`${url}/`)) return Response.redirect(`${url}/${new URL(e.request.url).search}`);
    const hit = known.has(url) ? await (await sw.caches.open(name)).match(url) : undefined;
    if (hit) {
      // Noted before the page runs: an unnoted page is one of unknown build, which keeps all.
      await sw.caches.open(CLIENTS)
        .then((c) => c.put(clientKey(e.resultingClientId), new Response(name)))
        .catch(() => undefined);
      return hit;
    }
    try {
      // A navigation's redirect goes back to the browser, which follows it as it would without us.
      // network: a page of this site the build does not know.
      return await sw.fetch(e.request);
    } catch (err) {
      if (url.startsWith(shell) && url !== shell) return Response.redirect(shell);
      throw err;
    }
  }

  /** A file: from the asking page's build, else this one, else any build; else the network. */
  async function file(e: SwFetchEvent): Promise<Response> {
    const own = await servedFrom(e.clientId);
    const url = e.request.url.replace(/[?#].*$/, '');
    for (const k of new Set(own ? [own, name] : [name, ...await builds()])) {
      const hit = await (await sw.caches.open(k)).match(url);
      if (hit) return hit;
    }
    // network: a file of this site, asked for by the page, within the worker's scope.
    const res = await sw.fetch(e.request, { redirect: 'error' });
    const f = lazy.get(url);
    // The page has its answer whether or not it can be stored (a full disk).
    if (f && res.status === 200) e.waitUntil(keep(f, res.clone()).catch(() => undefined));
    return res;
  }

  sw.addEventListener('install', (e) => e.waitUntil((async () => {
    const queue = [...m.files];
    await Promise.all(Array.from({ length: LANES }, async () => {
      for (let f = queue.shift(); f; f = queue.shift()) await store(f);
    }));
    for (const f of m.lazy) await copy(f).catch(() => false);
    // The first version has no one to wait for.
    if (!sw.registration.active) await sw.skipWaiting();
  })()));

  sw.addEventListener('activate', (e) => e.waitUntil((async () => {
    await sw.clients.claim();
    await prune();
  })()));

  sw.addEventListener('message', (e) => {
    const type = (e.data as { type?: string } | null)?.type;
    if (type === 'skip-waiting') e.waitUntil(sw.skipWaiting());
    if (type === 'hello') e.waitUntil(prune());
    if (type === 'warm') {
      e.waitUntil((async () => {
        for (const f of m.lazy) await store(f).catch(() => undefined);
      })());
    }
  });

  sw.addEventListener('fetch', (e) => {
    const { method, mode, url } = e.request;
    if (new URL(url).origin !== new URL(base).origin) {
      e.respondWith(Promise.resolve(Response.error()));
      return;
    }
    // revision.txt is how production is asked which commit it serves: never from a cache.
    if (method !== 'GET' || !url.startsWith(base) || /\/revision\.txt(?:\?|$)/.test(url)) return;
    e.respondWith(mode === 'navigate' ? page(e) : file(e));
  });
}
