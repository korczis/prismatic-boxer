#!/usr/bin/env node
// Writes the static API into the built site (ADR 0015, docs/api.md): dist/api/v1/index.json,
// openapi.json and every resource in each language, from the registries the app reads, through
// the same TypeScript modules (src/api/documents.ts) loaded by Vite's SSR loader, once per
// language, the way every page is built once per language. Runs after `vite build`
// (package.json `build`); the MCP server (scripts/mcp.mjs) answers from the same documents.
//
//   node scripts/api.mjs [--out dist]    write the files into <out>
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildInfo } from './release/build-info.mjs';
import { pending, tagged } from './release/changelog.mjs';
import { openLoader } from './readme/load.mjs';
import { LOCALES } from '../src/i18n/scheme.mjs';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** Runs `fn` with the page language set to `locale` (`<html lang>`, src/i18n/locale.ts), as
 *  scripts/share.mjs renders each language. */
async function inLocale(locale, fn) {
  const had = Object.hasOwn(globalThis, 'document');
  const before = globalThis.document;
  globalThis.document = { documentElement: { lang: locale } };
  try {
    return await fn();
  } finally {
    if (had) globalThis.document = before;
    else delete globalThis.document;
  }
}

/**
 * Every file of the API by path under the site's base, and the build it describes. The build's
 * version, commit and changelog are derived as vite.config.ts derives them for the app. Each
 * language gets a loader of its own; the kernel's module is loaded before the page language is
 * set, so it knows it runs in Node and reads public/wasm/ rather than waiting for a download.
 */
export async function buildApi(root = ROOT) {
  const meta = buildInfo(root);
  globalThis.__BUILD__ = meta;
  globalThis.__CHANGELOG__ = pending();
  globalThis.__TAGGED__ = tagged(meta.version);
  const trees = {};
  let api;
  for (const locale of LOCALES) {
    const loader = await openLoader(root);
    try {
      await loader.load('/src/kernel/scripts.ts');
      await inLocale(locale, async () => {
        api = await loader.load('/src/api/documents.ts');
        trees[locale] = api.localeFiles(meta, locale);
      });
    } finally {
      await loader.close();
    }
  }
  return { meta, files: api.apiFiles(meta, trees) };
}

/** Writes `files` under `out`, replacing what an earlier build wrote there. */
export function writeApi(out, files) {
  rmSync(join(out, 'api'), { recursive: true, force: true });
  for (const [path, doc] of Object.entries(files)) {
    mkdirSync(dirname(join(out, path)), { recursive: true });
    writeFileSync(join(out, path), `${JSON.stringify(doc)}\n`);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const at = process.argv.indexOf('--out');
  const out = resolve(ROOT, at >= 0 ? process.argv[at + 1] : 'dist');
  const { meta, files } = await buildApi();
  writeApi(out, files);
  console.log(`api: ${Object.keys(files).length} files under ${out}/api/v1 at ${meta.sha}`);
}
