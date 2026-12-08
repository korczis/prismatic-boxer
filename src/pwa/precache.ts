/**
 * What the service worker stores, derived from the build and never typed by hand: every HTML
 * page of the build (the app, the landing, under the hood, and any page a later change adds)
 * with every chunk, stylesheet and asset it loads, dynamic imports included (the history's
 * charts, the MediaPipe library), plus every file of public/ but the few no page ever asks for.
 * The chunks with three.js and with the living background's sketch are stored like the camera's
 * files: when wanted. Paths are relative to the site's base, so one list serves under / (the e2e
 * build) and under /prismatic-boxer/ (Pages).
 */

/** A file of the build: its path and the sha256 (hex) of its bytes. */
export interface SwFile {
  /** Relative to the base; a page is its directory (`app/`), as a browser asks for it. */
  url: string;
  hash: string;
}

/** The SW's build-time manifest: the cache's version and the files it holds. */
export interface SwManifest {
  /** `<revision 12>-<digest 8>`: a new commit or new content is a new cache. */
  version: string;
  /** Stored on install. */
  files: SwFile[];
  /** Too big for every visitor: stored on first use, or all at once when the app is installed. */
  lazy: SwFile[];
  /** The page a navigation under `app/` falls back to offline. */
  shell: string;
}

/**
 * Files of public/ no page loads, never stored: the ES-module twin of the MediaPipe runtime
 * (FilesetResolver loads the classic one; the twin is another 15 MB), the files only crawlers
 * read, and the note of which sources the kernel was built from. The kernel itself is stored on
 * install: the exercise scripts are inside it, so push-ups count offline (ADR 0012).
 */
export const PUBLIC_SKIP: readonly RegExp[] = [
  /^mediapipe\/wasm\/vision_wasm_module_internal\./,
  /^wasm\/source\.txt$/,
  /^(?:robots\.txt|sitemap\.xml|humans\.txt)$/,
  // The share pages and their cards (src/ui/share.ts) are for link crawlers; a visitor's browser
  // leaves them for the app at once. scripts/share.mjs writes them after the build, so no
  // manifest lists them; this keeps it so if they ever come from public/.
  /^(?:[a-z]{2}\/)?s\//,
  /(?:^|\/)\.[^/]+$/,
];

/** The pose model and its runtime: only the camera needs them. */
export const LAZY = /^(?:mediapipe|models)\//;

/** A chunk with one of these modules waits with the LAZY files: three.js is big and only some
 *  visitors open the 3D skeleton; the background's sketch is decoration, and offline without it
 *  the page shows a gradient. */
export const LAZY_MODULES = /\/node_modules\/three\/|\/src\/ambient\/sketch\.ts$/;

/** What the camera loads besides the app; with both stored it starts offline. */
export const CAMERA_FILES = [
  'models/pose_landmarker_full.task', 'mediapipe/wasm/vision_wasm_internal.wasm',
] as const;

/** The part of a Rollup/Vite output chunk the list needs. */
export interface ChunkInfo {
  type: 'chunk';
  fileName: string;
  isEntry: boolean;
  facadeModuleId: string | null;
  imports: string[];
  dynamicImports: string[];
  /** The source modules in the chunk. */
  moduleIds?: string[];
  /** An HTML page's entry that Vite folded into the page and removed from the output: its file
   *  is never written, the chunks it imports are (see withInlinedEntries). */
  inlined?: boolean;
  viteMetadata?: { importedCss: Set<string>; importedAssets: Set<string> };
}
export type BundleInfo = Record<string, ChunkInfo | { type: 'asset'; fileName: string }>;

/** The entry chunks of a bundle, as they are before Vite's HTML plugin writes the pages. */
export function entryChunks(bundle: BundleInfo): ChunkInfo[] {
  return Object.values(bundle).filter((c): c is ChunkInfo => c.type === 'chunk' && c.isEntry);
}

/**
 * The bundle with the page entries Vite removed put back, marked `inlined`. An HTML page whose
 * entry chunk is nothing but imports (two pages sharing one app, as `app/` and its English
 * mirror `en/app/` do, leave the app in a shared chunk) gets those imports as its own script
 * tags, and Vite deletes the entry chunk before writeBundle; without it the page has no graph.
 * `entries` is entryChunks() taken in generateBundle before Vite's own (order 'pre').
 */
export function withInlinedEntries(bundle: BundleInfo, entries: readonly ChunkInfo[]):
  BundleInfo {
  const out: BundleInfo = { ...bundle };
  for (const e of entries) if (!(e.fileName in out)) out[e.fileName] = { ...e, inlined: true };
  return out;
}

/** The app's page: a navigation under its directory falls back to it offline. */
export const APP_PAGE = 'app/index.html';

/** The HTML pages of the build (`index.html`, `app/index.html`, ...), from its entry chunks. */
export function pages(bundle: BundleInfo, root: string): string[] {
  const base = `${root.replace(/\\/g, '/').replace(/\/$/, '')}/`;
  return Object.values(bundle)
    .filter((c): c is ChunkInfo => c.type === 'chunk' && c.isEntry)
    .map((c) => c.facadeModuleId?.replace(/\\/g, '/') ?? '')
    .filter((id) => id.startsWith(base) && id.endsWith('.html'))
    .map((id) => id.slice(base.length))
    .sort();
}

/**
 * Every output file the page `page` (relative to the project `root`) loads: its entry chunk, the
 * chunks it imports statically and dynamically, their stylesheets and assets. Throws when the
 * bundle has no entry for the page, so a renamed page fails the build instead of shipping a
 * worker that caches nothing.
 */
export function pageGraph(bundle: BundleInfo, root: string, page = APP_PAGE): string[] {
  const chunks = Object.values(bundle).filter((c): c is ChunkInfo => c.type === 'chunk');
  const want = `${root.replace(/\\/g, '/').replace(/\/$/, '')}/${page}`;
  const entry = chunks.find((c) => c.isEntry && c.facadeModuleId?.replace(/\\/g, '/') === want);
  if (!entry) throw new Error(`service worker: the bundle has no entry for ${page}`);
  const byName = new Map(chunks.map((c) => [c.fileName, c]));
  const out = new Set<string>();
  const seen = new Set<string>();
  const walk = (c: ChunkInfo) => {
    if (out.has(c.fileName) || seen.has(c.fileName)) return;
    // An inlined entry is not a file of the build; what it imports is.
    if (c.inlined) seen.add(c.fileName);
    else out.add(c.fileName);
    for (const f of c.viteMetadata?.importedCss ?? []) out.add(f);
    for (const f of c.viteMetadata?.importedAssets ?? []) out.add(f);
    for (const f of [...c.imports, ...c.dynamicImports]) {
      const next = byName.get(f);
      if (next) walk(next);
    }
  };
  walk(entry);
  return [...out].sort();
}

/** The public/ files (paths relative to public/, forward slashes) the SW precaches. */
export function publicPrecache(files: readonly string[]): string[] {
  return files.filter((f) => !PUBLIC_SKIP.some((re) => re.test(f))).sort();
}

/** `dir/index.html` -> `dir/`: the address a browser navigates to and the cache key of a page. */
export function pageUrl(page: string): string {
  return page.replace(/(^|\/)index\.html$/, '$1');
}

/**
 * The manifest: every page, its graph and the public files, each with the hash `hashOf` reads
 * from its bytes (a page by its file, `app/index.html`). The version's digest covers them all,
 * so a page whose HTML alone changed is a new version too. Throws when the build has no app
 * page: a renamed page fails the build.
 */
export function swManifest(
  bundle: BundleInfo, root: string, publicFiles: readonly string[], revision: string,
  hashOf: (file: string, fromPublic: boolean) => string, digest: (text: string) => string,
): SwManifest {
  const all = pages(bundle, root);
  const graph = new Set(pageGraph(bundle, root, APP_PAGE));
  for (const p of all) for (const f of pageGraph(bundle, root, p)) graph.add(f);
  const entry = (fromPublic: boolean) => (f: string): SwFile => ({
    url: pageUrl(f), hash: hashOf(f, fromPublic),
  });
  const pub = publicPrecache(publicFiles);
  const big = new Set(Object.values(bundle).filter((c) => c.type === 'chunk'
    && c.moduleIds?.some((id) => LAZY_MODULES.test(id.replace(/\\/g, '/'))))
    .map((c) => c.fileName));
  const built = [...graph].sort();
  const files = [
    ...[...all, ...built.filter((f) => !big.has(f))].map(entry(false)),
    ...pub.filter((f) => !LAZY.test(f)).map(entry(true)),
  ];
  const lazy = [
    ...built.filter((f) => big.has(f)).map(entry(false)),
    ...pub.filter((f) => LAZY.test(f)).map(entry(true)),
  ];
  const sum = digest([...files, ...lazy].map((f) => `${f.hash} ${f.url}`).join('\n'));
  return {
    version: `${revision.slice(0, 12)}-${sum.slice(0, 8)}`, files, lazy, shell: pageUrl(APP_PAGE),
  };
}
