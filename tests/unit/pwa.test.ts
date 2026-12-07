import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ResolvedConfig } from 'vite';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  APP_PAGE, type BundleInfo, pageGraph, pages, pageUrl, publicPrecache, type SwManifest,
  swManifest,
} from '../../src/pwa/precache';
import {
  bundleWorker, codeOf, digest, listFiles, revision, serviceWorker, SW_FILE,
} from '../../src/pwa/plugin';
import {
  type ConnectionTarget, offerInstall, registerServiceWorker, type Toggle, watchConnection,
} from '../../src/pwa/register';
import {
  answer, cacheName, serve, type SwEvent, type SwFetchEvent, type SwScope,
} from '../../src/pwa/sw';

const chunk = (fileName: string, extra: Partial<{
  isEntry: boolean; facadeModuleId: string | null; imports: string[]; dynamicImports: string[];
  css: string[]; assets: string[];
}> = {}) => ({
  type: 'chunk' as const,
  fileName,
  isEntry: extra.isEntry ?? false,
  facadeModuleId: extra.facadeModuleId ?? null,
  imports: extra.imports ?? [],
  dynamicImports: extra.dynamicImports ?? [],
  viteMetadata: {
    importedCss: new Set(extra.css ?? []), importedAssets: new Set(extra.assets ?? []),
  },
});

/** A build of three pages: the app shares a chunk with the landing and loads two lazily. */
const BUNDLE: BundleInfo = {
  'assets/app.js': chunk('assets/app.js', {
    isEntry: true, facadeModuleId: '/repo/app/index.html', imports: ['assets/shared.js'],
    dynamicImports: ['assets/history.js', 'assets/vision.js', 'assets/gone.js'],
    css: ['assets/app.css'],
  }),
  'assets/shared.js': chunk('assets/shared.js', { imports: ['assets/app.js'] }),
  'assets/history.js': chunk('assets/history.js', { imports: ['assets/shared.js'] }),
  'assets/vision.js': chunk('assets/vision.js', { assets: ['assets/kernel.wasm'] }),
  'assets/main.js': chunk('assets/main.js', {
    isEntry: true, facadeModuleId: '/repo/index.html', imports: ['assets/p5.js'],
  }),
  'assets/p5.js': { ...chunk('assets/p5.js'), viteMetadata: undefined },
  // A page a later change adds (an embed route) is precached without naming it anywhere.
  'assets/embed.js': chunk('assets/embed.js', {
    isEntry: true, facadeModuleId: '/repo/embed/index.html', dynamicImports: ['assets/three.js'],
  }),
  'assets/three.js': chunk('assets/three.js'),
  // An entry outside the project (a virtual module) and a script entry are not pages.
  'assets/virtual.js': chunk('assets/virtual.js', { isEntry: true, facadeModuleId: '\0virtual' }),
  'assets/worker.js': chunk('assets/worker.js', {
    isEntry: true, facadeModuleId: '/repo/src/worker.ts',
  }),
  'assets/app.js.map': { type: 'asset', fileName: 'assets/app.js.map' },
};

const PUBLIC = [
  'site.webmanifest', 'icons/icon-192.png', 'icons/icon.svg', 'guides/pushups.svg',
  'wasm/boxer_kernel.wasm', 'models/pose_landmarker_full.task',
  'mediapipe/wasm/vision_wasm_internal.js', 'mediapipe/wasm/vision_wasm_internal.wasm',
  'mediapipe/wasm/vision_wasm_module_internal.wasm', 'og/og.png', 'fig/journey.svg', 'robots.txt',
  'sitemap.xml', 'humans.txt', 'icons/.DS_Store',
];

describe('precache list', () => {
  it('walks a page\'s chunks, lazy ones and their styles and assets, not other pages\'', () => {
    expect(pageGraph(BUNDLE, '/repo/')).toEqual([
      'assets/app.css', 'assets/app.js', 'assets/history.js', 'assets/kernel.wasm',
      'assets/shared.js', 'assets/vision.js',
    ]);
    expect(pageGraph(BUNDLE, '/repo', 'index.html')).toEqual(['assets/main.js', 'assets/p5.js']);
    expect(pages(BUNDLE, '/repo/'))
      .toEqual(['app/index.html', 'embed/index.html', 'index.html']);
  });

  it('refuses a bundle without the page', () => {
    expect(() => pageGraph(BUNDLE, '/repo', 'nowhere/index.html'))
      .toThrow(/no entry for nowhere/);
    const { 'assets/app.js': _, ...noApp } = BUNDLE;
    expect(() => swManifest(noApp, '/repo', [], 'r', 'd')).toThrow(/no entry for app/);
  });

  it('takes every public file a page can ask for, not the runtime\'s unused twin', () => {
    expect(publicPrecache(PUBLIC)).toEqual([
      'fig/journey.svg', 'guides/pushups.svg', 'icons/icon-192.png', 'icons/icon.svg',
      'mediapipe/wasm/vision_wasm_internal.js', 'mediapipe/wasm/vision_wasm_internal.wasm',
      'models/pose_landmarker_full.task', 'og/og.png', 'site.webmanifest',
      'wasm/boxer_kernel.wasm',
    ]);
  });

  it('keys a page by its directory and versions the cache by revision and digest', () => {
    expect(pageUrl(APP_PAGE)).toBe('app/');
    expect(pageUrl('index.html')).toBe('');
    expect(pageUrl('assets/x.js')).toBe('assets/x.js');
    const m = swManifest(BUNDLE, '/repo', PUBLIC, 'a'.repeat(40), 'b'.repeat(64));
    expect(m.version).toBe(`${'a'.repeat(12)}-${'b'.repeat(8)}`);
    expect(m.shell).toBe('app/');
    expect(m.files.slice(0, 3)).toEqual(['app/', 'embed/', '']);
    expect(m.files).toContain('models/pose_landmarker_full.task');
    expect(m.files).toContain('assets/history.js');
    expect(m.files).toContain('assets/three.js');
    expect(m.files).toContain('assets/p5.js');
    expect(m.files).not.toContain('assets/worker.js');
    expect(m.files).not.toContain('mediapipe/wasm/vision_wasm_module_internal.wasm');
    expect(new Set(m.files).size).toBe(m.files.length);
  });
});

describe('build plugin', () => {
  const dirs: string[] = [];
  const tmp = () => {
    const d = mkdtempSync(join(tmpdir(), 'boxer-sw-'));
    dirs.push(d);
    return d;
  };
  afterEach(() => {
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
  });

  it('takes the revision from CI, else from git, else calls it dev', () => {
    expect(revision({ GITHUB_SHA: 'c'.repeat(40) })).toBe('c'.repeat(40));
    expect(revision({})).toMatch(/^[0-9a-f]{40}$/);
    expect(revision({}, join(tmpdir(), 'boxer-no-such-dir'))).toBe('dev');
  });

  it('lists public/ through its folders and hashes the list with the files\' bytes', () => {
    const pub = tmp();
    mkdirSync(join(pub, 'models'));
    writeFileSync(join(pub, 'models/pose.task'), 'model v1');
    writeFileSync(join(pub, 'robots.txt'), 'x');
    expect(listFiles(pub)).toEqual(['models/pose.task', 'robots.txt']);
    const files = ['app/', 'models/pose.task'];
    const a = digest(files, ['models/pose.task'], pub);
    writeFileSync(join(pub, 'models/pose.task'), 'model v2');
    expect(digest(files, ['models/pose.task'], pub)).not.toBe(a);
    expect(digest(['app/'], [], pub)).not.toBe(digest(['app/', 'assets/x.js'], [], pub));
  });

  it('bundles the worker into one classic script carrying its manifest', async () => {
    const m: SwManifest = { version: 'abc-123', files: ['app/'], shell: 'app/' };
    const code = await bundleWorker(m, false);
    expect(code).toContain('abc-123');
    expect(code).toContain('addEventListener');
    expect(code).not.toMatch(/^\s*(?:import|export)\s/m);
  });

  it('finds the code in a build\'s output, or says there is none', () => {
    expect(codeOf([{ output: [{}, { code: 'x' }] }])).toBe('x');
    expect(codeOf({ output: [{ code: 'y' }] })).toBe('y');
    expect(() => codeOf([{ output: [{}] }])).toThrow(/no code/);
  });

  it('writes sw.js beside the build', async () => {
    const out = tmp();
    const pub = tmp();
    mkdirSync(join(pub, 'wasm'));
    writeFileSync(join(pub, 'wasm/boxer_kernel.wasm'), 'wasm');
    const info = vi.fn();
    const plugin = serviceWorker();
    const config = { root: '/repo', publicDir: pub, build: { minify: false, outDir: out }, logger: { info } };
    (plugin.configResolved as (c: ResolvedConfig) => void)(config as unknown as ResolvedConfig);
    const write = plugin.writeBundle as (o: { dir?: string }, b: BundleInfo) => Promise<void>;
    await write({ dir: out }, BUNDLE);
    const sw = readFileSync(join(out, SW_FILE), 'utf8');
    expect(sw).toContain('wasm/boxer_kernel.wasm');
    expect(sw).toContain('assets/history.js');
    expect(info).toHaveBeenCalledWith(expect.stringMatching(/precaches 14 files, cache \S+-\S+/));
    // Without a public directory and an output directory of its own: the configured one.
    const bare = serviceWorker();
    const none = { root: '/repo', publicDir: '', build: { minify: true, outDir: out }, logger: { info } };
    (bare.configResolved as (c: ResolvedConfig) => void)(none as unknown as ResolvedConfig);
    await (bare.writeBundle as typeof write)({}, BUNDLE);
    expect(readFileSync(join(out, SW_FILE), 'utf8')).not.toContain('boxer_kernel');
  });
});

/** In-memory Cache Storage and a network that answers from `net` (a missing file throws). */
function fakeScope(net: Record<string, string>, base = 'https://x.test/b/') {
  const stores = new Map<string, Map<string, Response>>();
  const urlOf = (k: Request | string) => (typeof k === 'string' ? k : k.url);
  const res = (body: string, status = 200, type: ResponseType = 'basic') => ({
    status, type, body, clone() {
      return this;
    },
  }) as unknown as Response;
  const fetched: string[] = [];
  const handlers: Record<string, (e: unknown) => void> = {};
  let offline = false;
  const open = async (name: string) => {
    const s = stores.get(name) ?? new Map<string, Response>();
    stores.set(name, s);
    return {
      match: async (k: Request | string) => s.get(urlOf(k)),
      put: async (k: Request | string, r: Response) => void s.set(urlOf(k), r),
      addAll: async (reqs: Request[]) => {
        for (const r of reqs) s.set(r.url, await sw.fetch(r));
      },
    } as unknown as Cache;
  };
  const sw = {
    registration: { scope: base },
    caches: {
      open,
      keys: async () => [...stores.keys()],
      delete: async (k: string) => stores.delete(k),
    } as unknown as CacheStorage,
    fetch: async (r: Request) => {
      fetched.push(r.url);
      if (offline) throw new TypeError('Failed to fetch');
      const path = r.url.slice(base.length);
      if (path === 'opaque') return res('o', 200, 'opaque');
      if (!(path in net)) return res('missing', 404);
      return res(net[path]);
    },
    skipWaiting: vi.fn(async () => undefined),
    clients: { claim: vi.fn(async () => undefined) },
    addEventListener: (type: string, fn: (e: unknown) => void) => {
      handlers[type] = fn;
    },
  };
  return {
    sw: sw as unknown as SwScope, stores, fetched, handlers, base,
    cut: () => {
      offline = true;
    },
  };
}

const bodyOf = (r: Response | undefined) => (r as unknown as { body: string } | undefined)?.body;
const get = (url: string, mode: RequestMode = 'no-cors', method = 'GET') =>
  ({ url, mode, method }) as unknown as Request;

/** Runs an install/activate handler to the end of its waitUntil. */
async function extend(fn: (e: unknown) => void): Promise<void> {
  let done: Promise<unknown> = Promise.resolve();
  fn({ waitUntil: (p: Promise<unknown>) => {
    done = p;
  } } satisfies SwEvent);
  await done;
}

/** Dispatches a fetch; resolves to the worker's answer, or undefined when it lets it through. */
async function fetchVia(fn: (e: unknown) => void, req: Request): Promise<Response | undefined> {
  let out: Promise<Response> | undefined;
  fn({ request: req, waitUntil: () => undefined, respondWith: (p: Promise<Response>) => {
    out = p;
  } } satisfies SwFetchEvent);
  return out;
}

describe('service worker', () => {
  const m: SwManifest = {
    version: 'rev-1', files: ['app/', 'assets/app.js', 'models/pose.task'], shell: 'app/',
  };
  const NET = {
    'app/': '<app>', 'assets/app.js': 'js', 'models/pose.task': 'model', '': '<landing>',
    'og/og.png': 'png', 'revision.txt': 'sha',
  };

  it('precaches the build, then drops older builds\' caches and takes the pages over', async () => {
    const f = fakeScope(NET);
    f.stores.set('boxer-old', new Map());
    f.stores.set('someone-else', new Map());
    serve(f.sw, m);
    await extend(f.handlers.install);
    expect([...f.stores.get(cacheName(m))!.keys()]).toEqual(m.files.map((p) => f.base + p));
    expect(f.sw.skipWaiting).toHaveBeenCalled();
    await extend(f.handlers.activate);
    expect([...f.stores.keys()].sort()).toEqual(['boxer-rev-1', 'someone-else']);
    expect(f.sw.clients.claim).toHaveBeenCalled();
  });

  it('serves the app offline: cache first, pages by directory, the shell for any app address',
    async () => {
      const f = fakeScope(NET);
      serve(f.sw, m);
      await extend(f.handlers.install);
      f.cut();
      const page = await fetchVia(f.handlers.fetch,
        get(`${f.base}app/index.html?offline=1`, 'navigate'));
      expect(bodyOf(page)).toBe('<app>');
      expect(bodyOf(await fetchVia(f.handlers.fetch, get(`${f.base}assets/app.js`)))).toBe('js');
      expect(bodyOf(await fetchVia(f.handlers.fetch, get(`${f.base}app/deeper/`, 'navigate'))))
        .toBe('<app>');
      await expect(fetchVia(f.handlers.fetch, get(`${f.base}assets/new.js`))).rejects.toThrow();
      await expect(fetchVia(f.handlers.fetch, get(f.base, 'navigate'))).rejects.toThrow();
    });

  it('keeps what it fetched once, never revision.txt, other sites or other methods', async () => {
    const f = fakeScope(NET);
    serve(f.sw, m);
    expect(await fetchVia(f.handlers.fetch, get(`${f.base}revision.txt`))).toBeUndefined();
    expect(await fetchVia(f.handlers.fetch, get('https://elsewhere.test/b/x'))).toBeUndefined();
    expect(await fetchVia(f.handlers.fetch, get(`${f.base}og/og.png`, 'no-cors', 'POST')))
      .toBeUndefined();
    expect(bodyOf(await fetchVia(f.handlers.fetch, get(`${f.base}og/og.png`)))).toBe('png');
    expect(bodyOf(await fetchVia(f.handlers.fetch, get(`${f.base}missing.png`)))).toBe('missing');
    expect(bodyOf(await fetchVia(f.handlers.fetch, get(`${f.base}opaque`)))).toBe('o');
    const store = f.stores.get(cacheName(m))!;
    expect(store.has(`${f.base}og/og.png`)).toBe(true);
    expect(store.has(`${f.base}missing.png`)).toBe(false);
    expect(store.has(`${f.base}opaque`)).toBe(false);
    f.cut();
    expect(bodyOf(await answer(f.sw, cacheName(m), get(`${f.base}og/og.png`), `${f.base}app/`)))
      .toBe('png');
  });

  it('is the entry\'s whole job: serve() on self with the defined manifest', async () => {
    const f = fakeScope(NET);
    vi.stubGlobal('self', f.sw);
    vi.stubGlobal('__SW_MANIFEST__', m);
    await import('../../src/pwa/sw-entry');
    vi.unstubAllGlobals();
    expect(Object.keys(f.handlers).sort()).toEqual(['activate', 'fetch', 'install']);
  });
});

describe('page side', () => {
  it('registers the worker for the whole base, and lives without one', async () => {
    const register = vi.fn(async (_url: string, o: { scope: string }) => ({ scope: o.scope }));
    expect(await registerServiceWorker({ register }, '/b/')).toBe('/b/');
    expect(register).toHaveBeenCalledWith('/b/sw.js', { scope: '/b/' });
    expect(await registerServiceWorker(undefined, '/')).toBeNull();
    expect(await registerServiceWorker({ register: async () => undefined }, '/')).toBeNull();
    expect(await registerServiceWorker({ register: () => Promise.reject(new Error('no')) }, '/'))
      .toBeNull();
  });

  const win = (onLine = true) => Object.assign(new EventTarget(), { navigator: { onLine } }) as
    unknown as ConnectionTarget & EventTarget;

  it('shows the offline notice exactly while the network is gone', () => {
    const w = win(false);
    const notice: Toggle = { hidden: true };
    watchConnection(notice, w);
    expect(notice.hidden).toBe(false);
    w.navigator.onLine = true;
    w.dispatchEvent(new Event('online'));
    expect(notice.hidden).toBe(true);
    w.navigator.onLine = false;
    w.dispatchEvent(new Event('offline'));
    expect(notice.hidden).toBe(false);
  });

  it('offers installing once the browser does, prompts once, hides when installed', async () => {
    const w = win();
    const buttons: Toggle[] = [{ hidden: false }, { hidden: false }];
    const click = offerInstall(buttons, w);
    expect(buttons.every((b) => b.hidden)).toBe(true);
    await click();
    const offer = Object.assign(new Event('beforeinstallprompt'), { prompt: vi.fn(async () => ({})) });
    w.dispatchEvent(offer);
    expect(buttons.every((b) => !b.hidden)).toBe(true);
    await click();
    expect(offer.prompt).toHaveBeenCalledTimes(1);
    expect(buttons.every((b) => b.hidden)).toBe(true);
    await click();
    expect(offer.prompt).toHaveBeenCalledTimes(1);
    w.dispatchEvent(offer);
    w.dispatchEvent(new Event('appinstalled'));
    expect(buttons.every((b) => b.hidden)).toBe(true);
  });
});
