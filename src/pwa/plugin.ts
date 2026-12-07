// Vite plugin: writes dist/sw.js, the service worker of this build. It bundles src/pwa/sw-entry.ts
// as a classic script and defines its manifest: the cache version (the commit the build is made
// from, as scripts/revision.mjs reads it, plus a digest of the list and of the public files'
// bytes) and the files to precache (src/pwa/precache.ts). The worker lives at the site's base, so
// its scope is the whole site: /prismatic-boxer/ on Pages, / in the e2e build.
// Wire it in vite.config.ts: `plugins: [..., serviceWorker()]`.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, type Plugin, type ResolvedConfig } from 'vite';
import { publicPrecache, type BundleInfo, type SwManifest, swManifest } from './precache';

export const SW_ENTRY = fileURLToPath(new URL('./sw-entry.ts', import.meta.url));
export const SW_FILE = 'sw.js';

/** The commit the build is made from: CI's GITHUB_SHA, else git's HEAD, else `dev`. */
export function revision(env = process.env, cwd = process.cwd()): string {
  if (env.GITHUB_SHA) return env.GITHUB_SHA;
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { cwd, encoding: 'utf8' }).trim();
  } catch {
    return 'dev';
  }
}

/** Every file under `dir` (symbolic links followed), relative, with forward slashes. */
export function listFiles(dir: string): string[] {
  const out: string[] = [];
  const walk = (d: string) => {
    for (const name of readdirSync(d)) {
      const p = join(d, name);
      if (statSync(p).isDirectory()) walk(p);
      else out.push(relative(dir, p).split(sep).join('/'));
    }
  };
  walk(dir);
  return out.sort();
}

/** sha256 of the precache list and of the bytes of its files from public/. */
export function digest(
  files: readonly string[], fromPublic: readonly string[], publicDir: string,
): string {
  const h = createHash('sha256').update(files.join('\n'));
  for (const f of fromPublic) h.update(readFileSync(join(publicDir, f)));
  return h.digest('hex');
}

/** The worker's code for a manifest: src/pwa/sw-entry.ts bundled into one classic script. */
export async function bundleWorker(manifest: SwManifest, minify: boolean): Promise<string> {
  const out = await build({
    configFile: false,
    logLevel: 'silent',
    publicDir: false,
    define: { __SW_MANIFEST__: JSON.stringify(manifest) },
    build: {
      write: false,
      minify,
      sourcemap: false,
      copyPublicDir: false,
      emptyOutDir: false,
      lib: {
        entry: SW_ENTRY, formats: ['iife'], name: 'boxerServiceWorker', fileName: () => SW_FILE,
      },
    },
  });
  return codeOf(out as BuildOutput | BuildOutput[]);
}

type BuildOutput = { output: Array<{ code?: string }> };

/** The code of the one chunk a build without writing returns. */
export function codeOf(out: BuildOutput | BuildOutput[]): string {
  const code = (Array.isArray(out) ? out : [out]).flatMap((o) => o.output)
    .find((c) => typeof c.code === 'string')?.code;
  if (!code) throw new Error('service worker: the bundle has no code');
  return code;
}

export function serviceWorker(): Plugin {
  let config: ResolvedConfig;
  return {
    name: 'boxer-service-worker',
    apply: 'build',
    configResolved(c) {
      config = c;
    },
    async writeBundle(options, bundle) {
      const pub = config.publicDir ? listFiles(config.publicDir) : [];
      const info = bundle as unknown as BundleInfo;
      const rev = revision();
      const { files } = swManifest(info, config.root, pub, rev, '');
      const manifest = swManifest(info, config.root, pub, rev,
        digest(files, publicPrecache(pub), config.publicDir));
      const code = await bundleWorker(manifest, config.build.minify !== false);
      writeFileSync(join(options.dir ?? config.build.outDir, SW_FILE), code);
      config.logger.info(`service worker: ${SW_FILE} precaches ${manifest.files.length} files, `
        + `cache ${manifest.version}`);
    },
  };
}
