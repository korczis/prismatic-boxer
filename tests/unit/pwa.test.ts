import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ResolvedConfig } from 'vite';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  APP_PAGE, type BundleInfo, CAMERA_FILES, entryChunks, pageGraph, pages, pageUrl,
  publicPrecache, type SwManifest, swManifest, withInlinedEntries,
} from '../../src/pwa/precache';
import {
  bundleWorker, codeOf, listFiles, revision, serviceWorker, sha256, SW_FILE,
} from '../../src/pwa/plugin';
import {
  cameraStored, type ConnectionTarget, LOCAL_FLAG, offerInstall, registerServiceWorker,
  reloadOnLostChunk, shouldRegister, type Toggle, type UpdateHost, watchConnection, watchUpdates,
} from '../../src/pwa/register';
import {
  cacheName, CLIENTS, HASH, serve, type SwFetchEvent, type SwScope,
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
    dynamicImports: ['assets/history.js', 'assets/vision.js', 'assets/gone.js', 'assets/sketch.js'],
    css: ['assets/app.css'],
  }),
  'assets/shared.js': chunk('assets/shared.js', { imports: ['assets/app.js'] }),
  'assets/history.js': chunk('assets/history.js', { imports: ['assets/shared.js'] }),
  'assets/vision.js': chunk('assets/vision.js', { assets: ['assets/kernel.wasm'] }),
  // The living background: decoration, which shares p5 with the landing.
  'assets/sketch.js': { ...chunk('assets/sketch.js', { imports: ['assets/p5.js'] }),
    moduleIds: ['/repo/src/ambient/signal.ts', '/repo/src/ambient/sketch.ts'] },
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
  'sitemap.xml', 'humans.txt', 'icons/.DS_Store', 'wasm/source.txt',
];

describe('precache list', () => {
  it('walks a page\'s chunks, lazy ones and their styles and assets, not other pages\'', () => {
    expect(pageGraph(BUNDLE, '/repo/')).toEqual(['assets/app.css', 'assets/app.js',
      'assets/history.js', 'assets/kernel.wasm', 'assets/p5.js', 'assets/shared.js',
      'assets/sketch.js', 'assets/vision.js']);
    expect(pageGraph(BUNDLE, '/repo', 'index.html')).toEqual(['assets/main.js', 'assets/p5.js']);
    expect(pages(BUNDLE, '/repo/'))
      .toEqual(['app/index.html', 'embed/index.html', 'index.html']);
  });

  it('refuses a bundle without the page', () => {
    expect(() => pageGraph(BUNDLE, '/repo', 'nowhere/index.html'))
      .toThrow(/no entry for nowhere/);
    const { 'assets/app.js': _, ...noApp } = BUNDLE;
    expect(() => swManifest(noApp, '/repo', [], 'r', () => 'h', sha256)).toThrow(/no entry for app/);
  });

  it('finds a page whose entry Vite inlined: the app and its English mirror share one chunk', () => {
    // Two pages, one app: each entry chunk is nothing but an import of the shared chunk, so
    // Vite's HTML plugin writes the import into each page and deletes the entry chunks
    // (vite:build-html generateBundle, isEntirelyImport) before writeBundle sees the bundle.
    const before: BundleInfo = {
      'assets/app.js': chunk('assets/app.js', { isEntry: true,
        facadeModuleId: '/repo/app/index.html', imports: ['assets/main.js'] }),
      'assets/en-app.js': chunk('assets/en-app.js', { isEntry: true,
        facadeModuleId: '/repo/en/app/index.html', imports: ['assets/main.js'] }),
      'assets/main.js': chunk('assets/main.js', { dynamicImports: ['assets/history.js'],
        css: ['assets/main.css'] }),
      'assets/history.js': chunk('assets/history.js'),
    };
    const { 'assets/app.js': _a, 'assets/en-app.js': _b, ...after } = before;
    // What CI hit: the written bundle has no entry for the app's page.
    expect(() => swManifest(after, '/repo', [], 'r', () => 'h', sha256))
      .toThrow('service worker: the bundle has no entry for app/index.html');
    const entries = entryChunks(before);
    expect(entries.map((c) => c.fileName)).toEqual(['assets/app.js', 'assets/en-app.js']);
    const all = withInlinedEntries(after, entries);
    expect(pages(all, '/repo')).toEqual(['app/index.html', 'en/app/index.html']);
    // The page's graph is what its scripts load; the deleted entry file is not in it.
    expect(pageGraph(all, '/repo')).toEqual(['assets/history.js', 'assets/main.css',
      'assets/main.js']);
    expect(pageGraph(all, '/repo', 'en/app/index.html')).toEqual(pageGraph(all, '/repo'));
    // An entry still in the bundle is kept as it is.
    expect(withInlinedEntries(before, entries)['assets/app.js']).toBe(before['assets/app.js']);
    const m = swManifest(all, '/repo', [], 'r', (f) => f, sha256);
    expect(m.files.map((f) => f.url)).not.toContain('assets/app.js');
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
    const make = (html = 'v1') => swManifest(BUNDLE, '/repo', PUBLIC, 'a'.repeat(40),
      (f) => (f === 'app/index.html' ? html : `h:${f}`), sha256);
    const m = make();
    expect(m.version).toMatch(/^a{12}-[0-9a-f]{8}$/);
    // A page whose HTML alone changed is a new version.
    expect(make('v2').version).not.toBe(m.version);
    expect(make().version).toBe(m.version);
    expect(m.shell).toBe('app/');
    const urls = m.files.map((f) => f.url);
    expect(urls.slice(0, 3)).toEqual(['app/', 'embed/', '']);
    expect(m.files[0].hash).toBe('v1');
    expect(urls).toEqual(expect.arrayContaining(
      ['assets/history.js', 'assets/three.js', 'assets/p5.js', 'wasm/boxer_kernel.wasm']));
    expect(urls).not.toContain('assets/worker.js');
    expect(new Set(urls).size).toBe(urls.length);
  });

  it('leaves the pose model, its runtime and the background\'s sketch out of the install', () => {
    const m = swManifest(BUNDLE, '/repo', PUBLIC, 'r', (f) => f, sha256);
    expect(m.lazy.map((f) => f.url)).toEqual(['assets/sketch.js',
      'mediapipe/wasm/vision_wasm_internal.js', 'mediapipe/wasm/vision_wasm_internal.wasm',
      'models/pose_landmarker_full.task']);
    expect(m.files.filter((f) => /mediapipe|models|sketch/.test(f.url))).toEqual([]);
    // What the sketch shares with a page is that page's, stored on install.
    expect(m.files.map((f) => f.url)).toContain('assets/p5.js');
    for (const f of CAMERA_FILES) expect(m.lazy.map((x) => x.url)).toContain(f);
  });

  it('leaves the chunk that holds three.js out of it too, on either kind of path', () => {
    for (const id of ['/repo/node_modules/three/build/three.module.js',
      'C:\\repo\\node_modules\\three\\build\\three.module.js']) {
      const m = swManifest({ ...BUNDLE, 'assets/three.js': { ...chunk('assets/three.js'),
        moduleIds: ['/repo/src/viz3d/view.ts', id] } }, '/repo', PUBLIC, 'r', (f) => f, sha256);
      expect(m.files.map((f) => f.url)).not.toContain('assets/three.js');
      expect(m.lazy).toContainEqual({ url: 'assets/three.js', hash: 'assets/three.js' });
      expect(m.files.map((f) => f.url)).toContain('assets/history.js');
    }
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

  it('lists a folder through its folders', () => {
    const pub = tmp();
    mkdirSync(join(pub, 'models'));
    writeFileSync(join(pub, 'models/pose.task'), 'model');
    writeFileSync(join(pub, 'robots.txt'), 'x');
    expect(listFiles(pub)).toEqual(['models/pose.task', 'robots.txt']);
  });

  it('bundles the worker into one classic script carrying its manifest', async () => {
    const m: SwManifest = {
      version: 'abc-123', files: [{ url: 'app/', hash: 'h' }], lazy: [], shell: 'app/',
    };
    const code = await bundleWorker(m, true);
    // One line of JSON: tests/e2e/update.spec.ts makes the next build's worker from it.
    const line = /^const __SW_MANIFEST__ = (.*);\n/.exec(code);
    expect(JSON.parse(line![1])).toEqual(m);
    expect(code.slice(line![0].length)).toContain('__SW_MANIFEST__');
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
    for (const d of ['app', 'embed', 'assets']) mkdirSync(join(out, d));
    const built = [...pages(BUNDLE, '/repo'), ...Object.keys(BUNDLE), 'assets/app.css',
      'assets/kernel.wasm'];
    for (const f of built) writeFileSync(join(out, f), `bytes of ${f}`);
    const info = vi.fn();
    const plugin = serviceWorker();
    const config = { root: '/repo', publicDir: pub, build: { minify: false, outDir: out }, logger: { info } };
    (plugin.configResolved as (c: ResolvedConfig) => void)(config as unknown as ResolvedConfig);
    const write = plugin.writeBundle as (o: { dir?: string }, b: BundleInfo) => Promise<void>;
    await write({ dir: out }, BUNDLE);
    const sw = readFileSync(join(out, SW_FILE), 'utf8');
    expect(sw).toContain('wasm/boxer_kernel.wasm');
    expect(sw).toContain(`{"url":"app/","hash":"${sha256('bytes of app/index.html')}"}`);
    expect(sw).toContain(`{"url":"wasm/boxer_kernel.wasm","hash":"${sha256('wasm')}"}`);
    expect(info).toHaveBeenCalledWith(expect.stringMatching(
      /stores 14 files on install, 1 on first use, cache \S+-\S+/));
    // Without a public directory and an output directory of its own: the configured one.
    const bare = serviceWorker();
    const none = { root: '/repo', publicDir: '', build: { minify: true, outDir: out }, logger: { info } };
    (bare.configResolved as (c: ResolvedConfig) => void)(none as unknown as ResolvedConfig);
    await (bare.writeBundle as typeof write)({}, BUNDLE);
    expect(readFileSync(join(out, SW_FILE), 'utf8')).not.toContain('boxer_kernel');
    // Vite removes the app's entry after generateBundle: the plugin noted it before.
    const inlining = serviceWorker();
    (inlining.configResolved as (c: ResolvedConfig) => void)(none as unknown as ResolvedConfig);
    const gen = inlining.generateBundle as { handler: (o: unknown, b: BundleInfo) => void };
    gen.handler({}, BUNDLE);
    const { 'assets/app.js': _, ...inlined } = BUNDLE;
    await (inlining.writeBundle as typeof write)({}, inlined);
    const swNow = readFileSync(join(out, SW_FILE), 'utf8');
    expect(swNow).toContain('"url":"assets/shared.js"');
    expect(swNow).not.toContain('"url":"assets/app.js"');
  });
});

const BASE = 'https://x.test/b/';
type Net = Record<string, string>;

/** One browser: Cache Storage, open pages and a server, shared by the workers of its builds. */
function browser(net: Net) {
  const stores = new Map<string, Map<string, Response>>();
  const urlOf = (k: Request | string) => (typeof k === 'string' ? k : k.url);
  const b = {
    net, stores, offline: false, full: false, fetched: [] as string[],
    open: [] as Array<{ id: string; url: string }>,
    reg: { scope: BASE, active: null as unknown, waiting: null as unknown,
      installing: null as unknown },
    paths: (name: string) => [...stores.get(name)?.keys() ?? []].map((u) => u.slice(BASE.length)),
  };
  const caches = {
    open: async (name: string) => {
      const s = stores.get(name) ?? new Map<string, Response>();
      stores.set(name, s);
      return {
        match: async (k: Request | string) => s.get(urlOf(k))?.clone(),
        put: async (k: Request | string, r: Response) => {
          if (b.full) throw new DOMException('full', 'QuotaExceededError');
          s.set(urlOf(k), r);
        },
        keys: async () => [...s.keys()].map((url) => ({ url })),
        delete: async (k: Request | string) => s.delete(urlOf(k)),
      };
    },
    keys: async () => [...stores.keys()],
    delete: async (k: string) => stores.delete(k),
  };
  /** A build's worker in this browser, its handlers driven to the end of their waitUntil. */
  const worker = (m: SwManifest) => {
    const handlers: Record<string, (e: unknown) => void> = {};
    const sw = {
      registration: b.reg,
      caches,
      fetch: async (r: Request, o?: RequestInit) => {
        // A redirect the worker followed could leave the site; a navigation's is the browser's.
        if (r.mode !== 'navigate') expect(o?.redirect ?? r.redirect).toBe('error');
        b.fetched.push(r.url.slice(BASE.length));
        if (b.offline) throw new TypeError('Failed to fetch');
        const body = b.net[r.url.slice(BASE.length).replace(/\?.*$/, '')];
        return new Response(body ?? 'missing', { status: body === undefined ? 404 : 200 });
      },
      skipWaiting: vi.fn(async () => undefined),
      clients: { claim: vi.fn(async () => undefined), matchAll: async () => b.open },
      addEventListener: (type: string, fn: (e: unknown) => void) => {
        handlers[type] = fn;
      },
    };
    const run = async (type: string, extra: object = {}) => {
      const waits: Array<Promise<unknown>> = [];
      handlers[type]({ waitUntil: (p: Promise<unknown>) => waits.push(p), ...extra });
      await Promise.all(waits);
    };
    return {
      sw, handlers, name: cacheName(m),
      start: () => serve(sw as unknown as SwScope, m),
      install: () => run('install'),
      activate: async () => {
        b.reg.active = sw;
        b.reg.waiting = null;
        await run('activate');
      },
      say: (data: unknown) => run('message', { data }),
      /** The worker's answer as [status, body or location]; undefined when it lets it through. */
      ask: async (path: string, o: Partial<Request> & { client?: string } = {}) => {
        let out: Promise<Response> | undefined;
        const url = path.startsWith('https:') ? path : BASE + path;
        await run('fetch', {
          request: { url, mode: o.mode ?? 'no-cors', method: o.method ?? 'GET' },
          clientId: o.mode === 'navigate' ? '' : o.client ?? '',
          resultingClientId: o.mode === 'navigate' ? o.client ?? 'new' : '',
          respondWith: (p: Promise<Response>) => {
            out = p;
            // The test reads it below; a rejection is no unhandled one meanwhile.
            p.catch(() => undefined);
          },
        } satisfies Partial<SwFetchEvent> | object);
        const r = await out;
        // What the answer stores is stored once the event is over.
        await new Promise((done) => setTimeout(done, 5));
        return r && [r.status, r.headers.get('location') ?? await r.text()];
      },
    };
  };
  return { ...b, b, worker };
}

const manifest = (version: string, net: Net, lazy: string[] = []): SwManifest => ({
  version, shell: 'app/',
  files: Object.keys(net).filter((u) => !lazy.includes(u)).map((url) => ({
    url, hash: sha256(net[url]),
  })),
  lazy: lazy.map((url) => ({ url, hash: sha256(net[url]) })),
});

describe('service worker', () => {
  const MODEL = 'models/pose.task';
  const A: Net = {
    'app/': '<app A>', '': '<landing>', 'assets/app-a.js': 'app A', 'assets/history-a.js': 'hist A',
    'fig/x.svg': 'fig', [MODEL]: 'model',
  };
  const B: Net = {
    'app/': '<app B>', '': '<landing>', 'assets/app-b.js': 'app B', 'assets/history-b.js': 'hist B',
    'fig/x.svg': 'fig B', [MODEL]: 'model',
  };
  const mA = manifest('a', A, [MODEL]);
  const mB = manifest('b', B, [MODEL]);
  const nav = { mode: 'navigate' } as const;

  /** A browser with build A installed and active, and B's worker ready to install. */
  async function onA() {
    const { b, worker } = browser({ ...A });
    const a = worker(mA);
    a.start();
    await a.install();
    await a.activate();
    const next = worker(mB);
    return { b, a, next, worker };
  }
  /** Deploys B: the server has B's files only, as Pages does. */
  async function deployB(s: Awaited<ReturnType<typeof onA>>) {
    s.b.net = { ...B };
    s.b.fetched.length = 0;
    s.next.start();
    s.b.reg.installing = s.next.sw;
    await s.next.install();
    s.b.reg.installing = null;
    s.b.reg.waiting = s.next.sw;
  }

  it('stores the first build without its model, under clean addresses, and starts', async () => {
    const { b, a } = await onA();
    expect(b.paths('boxer-a').sort()).toEqual(mA.files.map((f) => f.url).sort());
    expect(b.fetched).toContain(`app/?v=${sha256('<app A>')}`);
    expect(a.sw.skipWaiting).toHaveBeenCalled();
    expect(a.sw.clients.claim).toHaveBeenCalled();
  });

  it('a new build waits, and downloads only what changed', async () => {
    const s = await onA();
    await s.a.say({ type: 'warm' });
    await deployB(s);
    expect(s.next.sw.skipWaiting).not.toHaveBeenCalled();
    // The landing is copied, and so is the model the last build had stored.
    expect(s.b.fetched.map((u) => u.replace(/\?.*/, '')).sort())
      .toEqual(['app/', 'assets/app-b.js', 'assets/history-b.js', 'fig/x.svg']);
    expect(s.b.paths('boxer-b')).toEqual(expect.arrayContaining(['', MODEL]));
    await s.next.say(null);
    expect(s.next.sw.skipWaiting).not.toHaveBeenCalled();
    await s.next.say({ type: 'skip-waiting' });
    expect(s.next.sw.skipWaiting).toHaveBeenCalled();
  });

  it('an open page keeps its own build after the next took over and the server moved on',
    async () => {
      const s = await onA();
      expect(await s.a.ask('app/', { ...nav, client: 'tab' })).toEqual([200, '<app A>']);
      s.b.open.push({ id: 'tab', url: `${BASE}app/` });
      // Another site of the origin has no say.
      s.b.open.push({ id: 'other', url: 'https://x.test/else/' });
      await deployB(s);
      // The last build's worker never drops the cache the next one waits with.
      await s.a.say({ type: 'hello' });
      await s.next.activate();
      expect(await s.next.ask('assets/history-a.js', { client: 'tab' })).toEqual([200, 'hist A']);
      // The same address in both builds: each page gets its own.
      expect(await s.next.ask('fig/x.svg', { client: 'tab' })).toEqual([200, 'fig']);
      expect(await s.next.ask('app/', { ...nav, client: 'tab2' })).toEqual([200, '<app B>']);
      expect(await s.next.ask('fig/x.svg', { client: 'tab2' })).toEqual([200, 'fig B']);
      // The old page closes: the next page to say hello clears its cache and its note.
      s.b.open.splice(0, 1, { id: 'tab2', url: `${BASE}app/` });
      await s.next.say({ type: 'hello' });
      expect([...s.b.stores.keys()].sort()).toEqual(['boxer-b', CLIENTS]);
      expect(s.b.paths(CLIENTS)).toEqual(['__client/tab2']);
    });

  it('a page of unknown build (the first visit) may need any cache', async () => {
    const s = await onA();
    s.b.stores.set('someone-else', new Map());
    s.b.open.push({ id: 'first', url: BASE });
    await deployB(s);
    await s.next.activate();
    expect(await s.next.ask('assets/history-a.js', { client: 'first' })).toEqual([200, 'hist A']);
    s.b.open.length = 0;
    await s.next.say({ type: 'hello' });
    expect([...s.b.stores.keys()].sort()).toEqual(['boxer-b', CLIENTS, 'someone-else']);
  });

  it('refuses another build\'s bytes, keeps the version in use, and resumes later', async () => {
    const s = await onA();
    // A CDN edge still serves the last build's page.
    s.b.net = { ...B, 'app/': '<app A>' };
    s.next.start();
    await expect(s.next.install()).rejects.toThrow(/app\/ is not this build's \(200\)/);
    expect(s.b.fetched.filter((u) => u.startsWith('app/?v=') && u.includes(sha256('<app B>'))))
      .toHaveLength(3);
    expect(await s.a.ask('app/', nav)).toEqual([200, '<app A>']);
    await new Promise((done) => setTimeout(done, 5));
    await deployB(s);
    // What the failed install had stored is not fetched again.
    expect(s.b.fetched).toEqual([`app/?v=${sha256('<app B>')}`]);
  });

  it('stores the model on first use or when warmed, only if it is this build\'s', async () => {
    const { b, a } = await onA();
    b.net[MODEL] = 'another model';
    expect(await a.ask(MODEL)).toEqual([200, 'another model']);
    expect(b.paths('boxer-a')).not.toContain(MODEL);
    await a.say({ type: 'warm' });
    expect(b.paths('boxer-a')).not.toContain(MODEL);
    b.net[MODEL] = 'model';
    expect(await a.ask(MODEL)).toEqual([200, 'model']);
    expect(b.stores.get('boxer-a')!.get(BASE + MODEL)!.headers.get(HASH)).toBe(sha256('model'));
    b.offline = true;
    expect(await a.ask(MODEL)).toEqual([200, 'model']);
  });

  it('a full disk costs the stored copy, never the answer', async () => {
    const s = await onA();
    await s.a.say({ type: 'warm' });
    s.b.stores.get('boxer-a')!.delete(BASE + MODEL);
    s.b.full = true;
    expect(await s.a.ask(MODEL)).toEqual([200, 'model']);
    expect(await s.a.ask('app/', nav)).toEqual([200, '<app A>']);
    expect(s.b.paths('boxer-a')).not.toContain(MODEL);
  });

  it('a model that cannot be carried over does not stop the next build', async () => {
    const s = await onA();
    await s.a.say({ type: 'warm' });
    s.b.net = { ...B };
    s.next.start();
    // Everything else is stored; the disk fills up with the model.
    const open = s.next.sw.caches.open;
    s.next.sw.caches.open = async (name: string) => {
      const c = await open(name);
      return { ...c, put: async (k: Request | string, r: Response) => {
        if (String(k).endsWith(MODEL)) throw new DOMException('full', 'QuotaExceededError');
        await c.put(k, r);
      } };
    };
    await s.next.install();
    expect(s.b.paths('boxer-b')).toHaveLength(mB.files.length);
  });

  it('opens pages by directory, offline any address under app/, and a dead one stays dead',
    async () => {
      const { b, a } = await onA();
      expect(await a.ask('no-such-page/', nav)).toEqual([404, 'missing']);
      b.offline = true;
      expect(await a.ask('app/index.html?x=1', nav)).toEqual([200, '<app A>']);
      expect(await a.ask('', nav)).toEqual([200, '<landing>']);
      expect(await a.ask('app?x=1', nav)).toEqual([302, `${BASE}app/?x=1`]);
      expect(await a.ask('app/deeper/', nav)).toEqual([302, `${BASE}app/`]);
      await expect(a.ask('no-such-page/', nav)).rejects.toThrow('Failed to fetch');
      await expect(a.ask('assets/new.js')).rejects.toThrow('Failed to fetch');
    });

  it('refuses every request to another origin, whatever its method, and fetches none', async () => {
    const { b, a } = await onA();
    b.fetched.length = 0;
    for (const o of [{}, { method: 'POST' }, nav]) {
      // Response.error(): the page sees a failed request.
      expect(await a.ask('https://elsewhere.test/b/x', o)).toEqual([0, '']);
    }
    expect(b.fetched).toEqual([]);
  });

  it('leaves revision.txt, the origin\'s other sites and other methods to the browser', async () => {
    const { a } = await onA();
    expect(await a.ask('revision.txt?nocache=1')).toBeUndefined();
    expect(await a.ask('https://x.test/else/x')).toBeUndefined();
    expect(await a.ask('fig/x.svg', { method: 'POST' })).toBeUndefined();
  });

  it('is the entry\'s whole job: serve() on self with the manifest', async () => {
    const w = browser(A).worker(mA);
    vi.stubGlobal('self', w.sw);
    vi.stubGlobal('__SW_MANIFEST__', mA);
    await import('../../src/pwa/sw-entry');
    vi.unstubAllGlobals();
    expect(Object.keys(w.handlers).sort()).toEqual(['activate', 'fetch', 'install', 'message']);
  });
});

describe('page side', () => {
  it('registers the worker for the whole base, and lives without one', async () => {
    const reg = { scope: '/b/' } as ServiceWorkerRegistration;
    const register = vi.fn(async () => reg);
    expect(await registerServiceWorker({ register }, '/b/')).toBe(reg);
    expect(register).toHaveBeenCalledWith('/b/sw.js', { scope: '/b/' });
    expect(await registerServiceWorker(undefined, '/')).toBeNull();
    const refuse = { register: () => Promise.reject(new Error('no')) };
    expect(await registerServiceWorker(refuse, '/')).toBeNull();
  });

  it('stays off this machine\'s own host unless asked', () => {
    const none = { getItem: () => null };
    for (const h of ['localhost', '127.0.0.1', '[::1]']) {
      expect(shouldRegister(h, none)).toBe(false);
      expect(shouldRegister(h, { getItem: (k) => (k === LOCAL_FLAG ? 'on' : null) })).toBe(true);
    }
    expect(shouldRegister('korczis.github.io', none)).toBe(true);
  });

  /** A registration and its page, driven by hand. */
  function updates(start: { waiting?: boolean } = {}) {
    const worker = (state: string) => Object.assign(new EventTarget(), {
      state, postMessage: vi.fn(),
    });
    const reg = Object.assign(new EventTarget(), {
      active: worker('activated') as unknown, installing: null as unknown,
      waiting: (start.waiting ? worker('installed') : null) as ReturnType<typeof worker> | null,
      update: vi.fn(() => Promise.reject(new Error('offline'))),
    });
    const container = Object.assign(new EventTarget(), { controller: null });
    const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' });
    const w = new EventTarget();
    const reload = vi.fn();
    const offers: Array<() => void> = [];
    watchUpdates(reg as unknown as ServiceWorkerRegistration,
      { container, win: w, doc, reload } as unknown as UpdateHost, (accept) => offers.push(accept));
    return { worker, reg, container, doc, w, reload, offers };
  }

  it('looks for a new version when the app is resumed or back online', () => {
    const u = updates();
    u.doc.dispatchEvent(new Event('visibilitychange'));
    u.w.dispatchEvent(new Event('online'));
    expect(u.reg.update).toHaveBeenCalledTimes(2);
    u.doc.visibilityState = 'hidden';
    u.doc.dispatchEvent(new Event('visibilitychange'));
    expect(u.reg.update).toHaveBeenCalledTimes(2);
  });

  it('offers a stored new version; only accepting it reloads, once', () => {
    const u = updates();
    const next = u.worker('installing');
    u.reg.installing = next;
    u.reg.dispatchEvent(new Event('updatefound'));
    next.dispatchEvent(new Event('statechange'));
    expect(u.offers).toHaveLength(0);
    next.state = 'installed';
    u.reg.waiting = next;
    next.dispatchEvent(new Event('statechange'));
    expect(u.offers).toHaveLength(1);
    // Another tab let a version in: this page stays as it is.
    u.container.dispatchEvent(new Event('controllerchange'));
    expect(u.reload).not.toHaveBeenCalled();
    u.offers[0]();
    expect(next.postMessage).toHaveBeenCalledWith({ type: 'skip-waiting' });
    expect(u.reload).not.toHaveBeenCalled();
    u.container.dispatchEvent(new Event('controllerchange'));
    u.container.dispatchEvent(new Event('controllerchange'));
    expect(u.reload).toHaveBeenCalledTimes(1);
  });

  it('offers a version that already waits; with none left waiting it just reloads', () => {
    const u = updates({ waiting: true });
    expect(u.offers).toHaveLength(1);
    u.reg.waiting = null;
    u.offers[0]();
    expect(u.reload).toHaveBeenCalledTimes(1);
  });

  it('the first install is no update', () => {
    const u = updates();
    u.reg.active = null;
    const first = u.worker('installed');
    u.reg.installing = first;
    u.reg.dispatchEvent(new Event('updatefound'));
    first.dispatchEvent(new Event('statechange'));
    expect(u.offers).toHaveLength(0);
  });

  it('a lost chunk reloads the page, at most once a minute', () => {
    const w = new EventTarget();
    const kept = new Map<string, string>();
    const reload = vi.fn();
    let now = 1_000_000;
    reloadOnLostChunk(w, {
      getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v),
    }, reload, () => now);
    const lose = () => w.dispatchEvent(new Event('vite:preloadError'));
    lose();
    lose();
    expect(reload).toHaveBeenCalledTimes(1);
    now += 60_000;
    lose();
    expect(reload).toHaveBeenCalledTimes(2);
    // Offline a reload could only lose the page.
    const cut = new EventTarget();
    reloadOnLostChunk(cut, { getItem: () => null, setItem: () => undefined }, reload, () => now,
      () => true);
    cut.dispatchEvent(new Event('vite:preloadError'));
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it('knows whether the camera can start offline', async () => {
    const has = (n: number) => ({
      match: async (k: unknown) => ((CAMERA_FILES.slice(0, n) as readonly string[])
        .includes(String(k).slice(3)) ? new Response() : undefined),
    });
    expect(await cameraStored(has(CAMERA_FILES.length), '/b/')).toBe(true);
    expect(await cameraStored(has(1), '/b/')).toBe(false);
    expect(await cameraStored(undefined, '/b/')).toBe(false);
  });

  const win = (onLine = true) => Object.assign(new EventTarget(), { navigator: { onLine } }) as
    unknown as ConnectionTarget & EventTarget;

  it('shows the offline notice exactly while the network is gone', () => {
    const w = win(false);
    const notice: Toggle = { hidden: true };
    const filled = vi.fn();
    watchConnection(notice, w, filled);
    expect(filled).toHaveBeenCalledTimes(1);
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
    const wanted = vi.fn();
    const click = offerInstall(buttons, w, wanted);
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
    expect(wanted).toHaveBeenCalledTimes(1);
    w.dispatchEvent(new Event('appinstalled'));
    expect(wanted).toHaveBeenCalledTimes(2);
    expect(buttons.every((b) => b.hidden)).toBe(true);
  });
});
