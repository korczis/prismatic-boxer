#!/usr/bin/env node
// Writes the share pages of the built site (src/ui/share.ts): for every route of the app, every
// index of a kind and every entity page, in Czech (s/<route>/) and English (en/s/<route>/), an
// index.html with its own tags, the og.svg of its preview and the og.png Chromium draws from it.
// Runs after `vite build` (package.json `build`), on the same TypeScript modules the app ships,
// loaded through Vite's SSR loader like the README's figures (scripts/readme/load.mjs).
//
//   node scripts/share.mjs [--out dist]   write pages, cards and images into <out>
//   node scripts/share.mjs --no-raster    pages and cards only (no Chromium); the head gate then
//                                         refuses the build for its missing images
//
// The HTML and the SVG are the same bytes for the same registry. A PNG is a browser's raster,
// re-encoded here as an indexed PNG stamped with the sha256 of its SVG (scripts/share/png.mjs);
// scripts/gates/head.mjs refuses a page whose image is missing, not 1200 x 630, or stamped
// with another SVG than the one beside it.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { shootSvgs } from './readme/raster.mjs';
import { openLoader } from './readme/load.mjs';
import { shareCardSvg, HEIGHT, WIDTH } from './share/card.mjs';
import { sharePageHtml } from './share/html.mjs';
import { fallbackCounts, sharePages } from './share/pages.mjs';
import { decodePng, encodePng, STAMP } from './share/png.mjs';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export const sha256 = (s) => createHash('sha256').update(s).digest('hex');

/**
 * The route table as the app renders it in each language, {locale: ROUTES}: its labels are the
 * catalogue's, read when the module is evaluated in the page's language (src/i18n/locale.ts), so
 * each language other than the default is loaded by its own loader with `<html lang>` set.
 */
export async function routesIn(root, share) {
  const out = {};
  for (const locale of share.LOCALES) {
    const had = Object.hasOwn(globalThis, 'document');
    const before = globalThis.document;
    globalThis.document = { documentElement: { lang: locale } };
    const loader = await openLoader(root);
    try {
      out[locale] = (await loader.load('/src/ui/routes.ts')).ROUTES;
    } finally {
      await loader.close();
      if (had) globalThis.document = before;
      else delete globalThis.document;
    }
  }
  return out;
}

/** The app's modules the pages are derived from, loaded through `load` (a Vite SSR loader). */
export async function loadModules(load) {
  const [registry, routes, entityRoute, share, figure, story] = await Promise.all([
    load('/src/entities/registry.ts'), load('/src/ui/routes.ts'), load('/src/entities/route.ts'),
    load('/src/ui/share.ts'), load('/src/ui/figure.ts'), load('/src/landing/story.ts'),
  ]);
  return { registry, routes, entityRoute, share, figure, story };
}

/** What the pages are derived from: {world, routes, entityRoot, share, site, siteName}. */
export const inputs = (m) => ({
  world: m.registry.buildWorld({ sessions: [] }), routes: m.routes.ROUTES, routesIn: m.routesIn,
  entityRoot: m.entityRoute.ENTITY_ROOT, share: m.share, site: m.story.SITE_URL,
  siteName: m.story.STORY.meta.siteName,
});

/** Every page with its files: {x, pages, files: [{page, html, svg}]}; `appLocale(locale)` is
 *  the language of the app a page opens. */
export function render(m, appLocale = (l) => l) {
  const x = inputs(m);
  const { site, siteName } = x;
  const pages = sharePages(x);
  return {
    x,
    pages,
    files: pages.map((page) => ({
      page,
      html: sharePageHtml(page, m.share, { siteName, appLocale: appLocale(page.locale) }),
      svg: shareCardSvg(page, { figureSvg: m.figure.figureSvg, site }),
    })),
  };
}

/** Writes every page under `out`; rasterises the cards unless `raster` is false. */
export async function write(out, files, { raster = true, log = console.log } = {}) {
  for (const dir of ['s', 'en/s']) rmSync(join(out, dir), { recursive: true, force: true });
  for (const f of files) {
    const dir = join(out, f.page.path);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'index.html'), f.html);
    writeFileSync(join(dir, 'og.svg'), f.svg);
  }
  let bytes = 0;
  if (raster) {
    await shootSvgs(files.length, { width: WIDTH, height: HEIGHT }, (i) => files[i].svg,
      (shot, i) => {
        const png = encodePng(decodePng(shot), { [STAMP]: sha256(files[i].svg) });
        writeFileSync(join(out, files[i].page.path, 'og.png'), png);
        bytes += png.length;
      });
  }
  log(`share: ${files.length} pages, ${raster ? files.length : 0} images, ${bytes} bytes of `
    + `images (${raster ? Math.round(bytes / files.length / 1024) : 0} KiB each on average)`);
  return bytes;
}

async function main() {
  const args = process.argv.slice(2);
  const at = args.indexOf('--out');
  const out = resolve(ROOT, at >= 0 ? args[at + 1] : 'dist');
  if (!existsSync(out)) throw new Error(`${out} does not exist: run vite build first`);
  const loader = await openLoader(ROOT);
  try {
    const m = { ...await loadModules(loader.load) };
    m.routesIn = await routesIn(ROOT, m.share);
    // The English app exists once the site's English mirror is built; until then an English
    // share page opens the Czech app, at the same route.
    const english = existsSync(join(out, m.share.localised('app/index.html', 'en')));
    const { pages, files } = render(m, (l) => (l === 'en' && !english ? 'cs' : l));
    await write(out, files, { raster: !args.includes('--no-raster') });
    const fb = Object.entries(fallbackCounts(pages));
    if (fb.length) {
      console.log(`share: English falls back to Czech in ${fb.map(([k, n]) => `${k} ×${n}`)
        .join(', ')}`);
    }
    if (!english) console.log('share: no English app in this build; English pages open app/');
  } finally {
    await loader.close();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(`share: ${e.message}`);
    process.exit(1);
  });
}
