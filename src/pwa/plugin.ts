// Vite plugin: writes dist/sw.js, the service worker of this build: one line that holds its
// manifest as JSON (src/pwa/precache.ts: the cache version, named after the commit the build is
// made from as scripts/revision.mjs reads it, and every file with the hash of its bytes), then
// src/pwa/sw-entry.ts bundled as a classic script. The worker lives at the site's base, so its
// scope is the whole site: /prismatic-boxer/ on Pages, / in the e2e build.
// Wire it in vite.config.ts: `plugins: [..., serviceWorker()]`.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, type Plugin, type ResolvedConfig } from 'vite';
import {
  type BundleInfo, type ChunkInfo, entryChunks, type SwManifest, swManifest, withInlinedEntries,
} from './precache';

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

export const sha256 = (data: string | Buffer) => createHash('sha256').update(data).digest('hex');

/** The worker's code: its manifest on the first line, then src/pwa/sw-entry.ts in one script. */
export async function bundleWorker(manifest: SwManifest, minify: boolean): Promise<string> {
  const out = await build({
    configFile: false,
    logLevel: 'silent',
    publicDir: false,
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
  return `const __SW_MANIFEST__ = ${JSON.stringify(manifest)};\n`
    + codeOf(out as BuildOutput | BuildOutput[]);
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
  // The page entries as they are before Vite's HTML plugin removes those it inlines.
  let entries: ChunkInfo[] = [];
  return {
    name: 'boxer-service-worker',
    apply: 'build',
    configResolved(c) {
      config = c;
    },
    generateBundle: {
      order: 'pre',
      handler(_, bundle) {
        entries = entryChunks(bundle as unknown as BundleInfo);
      },
    },
    async writeBundle(options, bundle) {
      const pub = config.publicDir ? listFiles(config.publicDir) : [];
      const out = options.dir ?? config.build.outDir;
      const all = withInlinedEntries(bundle as unknown as BundleInfo, entries);
      const manifest = swManifest(all, config.root, pub, revision(),
        (f, fromPublic) => sha256(readFileSync(join(fromPublic ? config.publicDir : out, f))),
        sha256);
      const code = await bundleWorker(manifest, config.build.minify !== false);
      writeFileSync(join(out, SW_FILE), code);
      config.logger.info(`service worker: ${SW_FILE} stores ${manifest.files.length} files on `
        + `install, ${manifest.lazy.length} on first use, cache ${manifest.version}`);
    },
  };
}
