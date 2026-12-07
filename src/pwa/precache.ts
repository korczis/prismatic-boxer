/**
 * What the service worker stores on install, derived from the build and never typed by hand:
 * every HTML page of the build (the app, the landing, under the hood, and any page a later
 * change adds) with every chunk, stylesheet and asset it loads, dynamic imports included (the
 * history's charts, the MediaPipe library, any lazy 3D chunk), plus every file of public/ but
 * the few no page ever asks for. Paths are relative to the site's base, so one list serves under
 * / (the e2e build) and under /prismatic-boxer/ (Pages).
 */

/** The SW's build-time manifest: the cache's version and the paths it precaches. */
export interface SwManifest {
  /** `<revision 12>-<digest 8>`: a new commit or new content is a new cache. */
  version: string;
  /** Paths relative to the base; a page is its directory (`app/`), as a browser asks for it. */
  files: string[];
  /** The page a navigation under `app/` falls back to offline. */
  shell: string;
}

/**
 * Files of public/ no page loads, kept out of the install download: the ES-module twin of the
 * MediaPipe runtime (FilesetResolver loads the classic one; the twin is another 15 MB) and the
 * files only crawlers read.
 */
export const PUBLIC_SKIP: readonly RegExp[] = [
  /^mediapipe\/wasm\/vision_wasm_module_internal\./,
  /^(?:robots\.txt|sitemap\.xml|humans\.txt)$/,
  /(?:^|\/)\.[^/]+$/,
];
/** The part of a Rollup/Vite output chunk the list needs. */
export interface ChunkInfo {
  type: 'chunk';
  fileName: string;
  isEntry: boolean;
  facadeModuleId: string | null;
  imports: string[];
  dynamicImports: string[];
  viteMetadata?: { importedCss: Set<string>; importedAssets: Set<string> };
}
export type BundleInfo = Record<string, ChunkInfo | { type: 'asset'; fileName: string }>;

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
  const walk = (c: ChunkInfo) => {
    if (out.has(c.fileName)) return;
    out.add(c.fileName);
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
 * The manifest: every page, its graph and the public files; `digest` hashes the list and the
 * public files' bytes (the caller computes it), `revision` is the commit the build is made from.
 * Throws when the build has no app page: a renamed page fails the build.
 */
export function swManifest(
  bundle: BundleInfo, root: string, publicFiles: readonly string[], revision: string,
  digest: string,
): SwManifest {
  const shell = pageUrl(APP_PAGE);
  const all = pages(bundle, root);
  const graph = new Set(pageGraph(bundle, root, APP_PAGE));
  for (const p of all) for (const f of pageGraph(bundle, root, p)) graph.add(f);
  const files = [...all.map(pageUrl), ...[...graph].sort(), ...publicPrecache(publicFiles)];
  return { version: `${revision.slice(0, 12)}-${digest.slice(0, 8)}`, files, shell };
}
