#!/usr/bin/env node
// The landing's head and the files a browser, a crawler or a link preview asks for (HTML5
// Boilerplate, Open Graph, Twitter cards): every tag present, every address absolute where a
// crawler needs it, the social card a real 1200 x 630 PNG, every icon and manifest entry a file.
// The rendered head is judged in dist/index.html and dist/app/index.html when a build exists;
// without one, the static half in index.html is judged and the unit suite judges the rendered
// half (tests/unit/gates).
//
// The share pages of a build (src/ui/share.ts, scripts/share.mjs) are judged too: every page the
// sitemap lists exists and the build has none it does not list; each carries every tag, its own
// address as og:url and canonical, its own image, its language (og:locale and the alternate,
// hreflang cs, en and x-default) and JSON-LD that parses; its og.png exists, is 1200 x 630 and is
// stamped with the sha256 of the og.svg beside it, so an image drawn from another card is stale.
//
// usage: node scripts/gates/head.mjs [--root <dir>]   exit 0 holds, 1 refused
//        node scripts/gates/head.mjs --self-test      proves it refuses a broken share page:
//          a good page passes, and each of nine breakages of it (a tag, the address, the
//          language, the JSON-LD, the image missing, wrongly sized or stale, a page missing or
//          unlisted) is refused; it breaks a real page of dist/ when a build exists
import { createHash } from 'node:crypto';
import {
  cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { encodePng, STAMP, textOf } from '../share/png.mjs';
import {
  DEFAULT_LOCALE, LOCALES, OG_LOCALE, prefixOf, splitPath,
} from '../../src/i18n/scheme.mjs';
import { report, ROOT, walk } from './lib.mjs';

/** Tags every page head must carry, as [name, test] over the head's HTML. */
const meta = (attr, key) => new RegExp(`<meta ${attr}="${key}" content="([^"]+)"`);
const link = (rel) => new RegExp(`<link rel="${rel}"[^>]* href="([^"]+)"`);

export const STATIC = [
  ['charset', /<meta charset="utf-8"/i],
  ['viewport', meta('name', 'viewport')],
  ['theme-color', meta('name', 'theme-color')],
  ['icon', link('icon')],
  ['apple-touch-icon', link('apple-touch-icon')],
  ['manifest', link('manifest')],
];

export const RENDERED = [
  ['title', /<title>[^<]+<\/title>/],
  ['description', meta('name', 'description')],
  ['canonical', /<link rel="canonical" href="https:\/\/[^"]+"/],
  ['og:type', meta('property', 'og:type')],
  ['og:url', /<meta property="og:url" content="https:\/\/[^"]+"/],
  ['og:title', meta('property', 'og:title')],
  ['og:description', meta('property', 'og:description')],
  ['og:image', /<meta property="og:image" content="https:\/\/[^"]+\.png"/],
  ['og:image:width', /<meta property="og:image:width" content="1200"/],
  ['og:image:height', /<meta property="og:image:height" content="630"/],
  ['og:image:alt', meta('property', 'og:image:alt')],
  ['og:locale', meta('property', 'og:locale')],
  ['twitter:card', /<meta name="twitter:card" content="summary_large_image"/],
  ['twitter:image', /<meta name="twitter:image" content="https:\/\/[^"]+"/],
];

/** Findings for a head's HTML against `rules` ([name, regexp]). */
export function checkHead(html, rules, path = 'index.html') {
  return rules.filter(([, re]) => !re.test(html))
    .map(([name]) => ({ path, message: `the head has no ${name}` }));
}

/** Width and height of a PNG, read from its IHDR chunk; null when it is not a PNG. */
export function pngSize(buf) {
  const sig = '89504e470d0a1a0a';
  if (buf.length < 24 || buf.subarray(0, 8).toString('hex') !== sig) return null;
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

/** Findings for the files under public/ the head and the crawlers point at. */
export function checkFiles(root) {
  const out = [];
  const pub = (p) => join(root, 'public', p);
  const png = (p, w, h) => {
    if (!existsSync(pub(p))) return out.push({ path: `public/${p}`, message: 'missing' });
    const size = pngSize(readFileSync(pub(p)));
    if (!size || size.width !== w || size.height !== h) {
      out.push({ path: `public/${p}`, message: `must be a ${w}x${h} PNG` });
    }
    return 0;
  };
  png('og/og.png', 1200, 630);
  png('icons/apple-touch-icon.png', 180, 180);
  for (const f of ['robots.txt', 'sitemap.xml', 'humans.txt', 'icons/icon.svg']) {
    if (!existsSync(pub(f))) out.push({ path: `public/${f}`, message: 'missing' });
  }
  if (existsSync(pub('robots.txt'))
    && !/^Sitemap: https:\/\/\S+sitemap\.xml$/m.test(readFileSync(pub('robots.txt'), 'utf8'))) {
    out.push({ path: 'public/robots.txt', message: 'names no absolute Sitemap' });
  }
  const manifest = pub('site.webmanifest');
  if (!existsSync(manifest)) {
    out.push({ path: 'public/site.webmanifest', message: 'missing' });
    return out;
  }
  let m;
  try {
    m = JSON.parse(readFileSync(manifest, 'utf8'));
  } catch {
    out.push({ path: 'public/site.webmanifest', message: 'is not JSON' });
    return out;
  }
  for (const key of ['name', 'short_name', 'start_url', 'display', 'icons']) {
    if (!m[key]) out.push({ path: 'public/site.webmanifest', message: `has no ${key}` });
  }
  for (const icon of m.icons ?? []) {
    if (!existsSync(pub(icon.src))) {
      out.push({ path: 'public/site.webmanifest', message: `icon ${icon.src} is missing` });
    }
    const [w, h] = String(icon.sizes ?? '').split('x').map(Number);
    if (icon.type === 'image/png' && w && existsSync(pub(icon.src))) png(icon.src, w, h);
  }
  return out;
}

const sha256 = (s) => createHash('sha256').update(s).digest('hex');
const attr = (html, re) => re.exec(html)?.[1];

/** Every <loc> of a sitemap, in order. */
export const locs = (xml) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);

/** Findings for one share page at `path` (`s/.../` or `en/s/.../`) of the site `site`. */
export function checkSharePage(root, path, site) {
  const file = `dist/${path}index.html`;
  const html = readFileSync(join(root, file), 'utf8');
  const out = checkHead(html, [...STATIC, ...RENDERED], file);
  const say = (message) => out.push({ path: file, message });
  const url = `${site}${path}`;
  const { locale } = splitPath(`/${path}`);
  if (attr(html, /<meta property="og:url" content="([^"]+)"/) !== url) say(`og:url is not ${url}`);
  if (attr(html, /<link rel="canonical" href="([^"]+)"/) !== url) say(`canonical is not ${url}`);
  if (attr(html, /<meta property="og:image" content="([^"]+)"/) !== `${url}og.png`) {
    say('og:image is not the page\'s own og.png');
  }
  if (attr(html, /<meta property="og:locale" content="([^"]+)"/) !== OG_LOCALE[locale]) {
    say(`og:locale is not ${OG_LOCALE[locale]}`);
  }
  for (const other of LOCALES.filter((l) => l !== locale).map((l) => OG_LOCALE[l])) {
    if (!html.includes(`<meta property="og:locale:alternate" content="${other}">`)) {
      say(`the head has no og:locale:alternate ${other}`);
    }
  }
  for (const lang of [...LOCALES, 'x-default']) {
    if (!new RegExp(`<link rel="alternate" hreflang="${lang}" href="https://`).test(html)) {
      say(`the head has no hreflang ${lang}`);
    }
  }
  for (const m of html.matchAll(/<script type="application\/ld\+json">([^<]*)<\/script>/g)) {
    try {
      JSON.parse(m[1]);
    } catch {
      say('its JSON-LD does not parse');
    }
  }
  const png = join(root, 'dist', path, 'og.png');
  const svg = join(root, 'dist', path, 'og.svg');
  if (!existsSync(png)) return [...out, { path: `dist/${path}og.png`, message: 'missing' }];
  const buf = readFileSync(png);
  const size = pngSize(buf);
  if (!size || size.width !== 1200 || size.height !== 630) {
    say('its og.png is not a 1200x630 PNG');
  }
  if (!existsSync(svg)) say('its og.svg is missing');
  else if (textOf(buf)[STAMP] !== sha256(readFileSync(svg, 'utf8'))) {
    say('its og.png is stale: drawn from another og.svg (run node scripts/share.mjs)');
  }
  return out;
}

/** Findings for the share pages of a build against the sitemap; none without a build. */
export function checkShare(root) {
  if (!existsSync(join(root, 'dist'))) return [];
  const sitemap = join(root, 'public/sitemap.xml');
  const all = existsSync(sitemap) ? locs(readFileSync(sitemap, 'utf8')) : [];
  const site = all[0] ?? '';
  const listed = all.filter((l) => /^(?:en\/)?s\//.test(l.slice(site.length)))
    .map((l) => l.slice(site.length));
  const built = walk(root, 'dist', (p) => /^dist\/(?:en\/)?s\/(?:.*\/)?index\.html$/.test(p))
    .map((p) => p.slice('dist/'.length, -'index.html'.length));
  const has = new Set(built);
  const want = new Set(listed);
  return [
    ...listed.filter((p) => !has.has(p)).map((p) => ({ path: `dist/${p}index.html`,
      message: 'missing: the sitemap lists this share page and the build has none' })),
    ...built.filter((p) => !want.has(p)).map((p) => ({ path: `dist/${p}index.html`,
      message: 'not in public/sitemap.xml (run node scripts/readme.mjs)' })),
    ...built.filter((p) => want.has(p)).flatMap((p) => checkSharePage(root, p, site)),
  ];
}

export function check(root) {
  const findings = checkHead(readFileSync(join(root, 'index.html'), 'utf8'), STATIC);
  for (const page of ['dist/index.html', 'dist/app/index.html']) {
    if (!existsSync(join(root, page))) continue;
    findings.push(...checkHead(readFileSync(join(root, page), 'utf8'), [...STATIC, ...RENDERED],
      page));
  }
  return [...findings, ...checkFiles(root), ...checkShare(root)];
}

const SITE = 'https://example.org/boxer/';

/** A share page that holds, as scripts/share.mjs writes one: [path, html, svg]. */
export function fixturePage(path) {
  const url = `${SITE}${path}`;
  const { locale, rest } = splitPath(`/${path}`);
  const other = LOCALES.find((l) => l !== locale);
  const alt = (l) => `${SITE}${prefixOf(l)}${rest}`;
  const html = [
    '<!doctype html><html><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width">',
    '<meta name="theme-color" content="#111312">',
    '<link rel="icon" href="../../icons/icon.svg">',
    '<link rel="apple-touch-icon" href="../../icons/apple-touch-icon.png">',
    '<link rel="manifest" href="../../site.webmanifest">',
    '<title>Dřepy</title><meta name="description" content="Celé tělo.">',
    `<link rel="canonical" href="${url}">`,
    ...LOCALES.map((l) => `<link rel="alternate" hreflang="${l}" href="${alt(l)}">`),
    `<link rel="alternate" hreflang="x-default" href="${alt(DEFAULT_LOCALE)}">`,
    '<meta property="og:type" content="article">',
    `<meta property="og:url" content="${url}">`,
    '<meta property="og:title" content="Dřepy">',
    '<meta property="og:description" content="Celé tělo.">',
    `<meta property="og:image" content="${url}og.png">`,
    '<meta property="og:image:width" content="1200">',
    '<meta property="og:image:height" content="630">',
    '<meta property="og:image:alt" content="Dřepy">',
    `<meta property="og:locale" content="${OG_LOCALE[locale]}">`,
    `<meta property="og:locale:alternate" content="${OG_LOCALE[other]}">`,
    '<meta name="twitter:card" content="summary_large_image">',
    `<meta name="twitter:image" content="${url}og.png">`,
    '<script type="application/ld+json">{"@type":"ExercisePlan"}</script>',
    '</head><body></body></html>',
  ].join('\n');
  return [path, html, `<svg xmlns="http://www.w3.org/2000/svg"><title>${path}</title></svg>`];
}

/** A stamped PNG of `w` x `h` for `svg`. */
const pngFor = (svg, w = 1200, h = 630) =>
  encodePng({ width: w, height: h, rgb: Buffer.alloc(w * h * 3, 11) }, { [STAMP]: sha256(svg) });

/** A site with share pages `pages` ([path, html, svg]) built and listed in its sitemap. */
export function fixtureSite(pages, site = SITE) {
  const root = mkdtempSync(join(tmpdir(), 'boxer-share-'));
  mkdirSync(join(root, 'public'), { recursive: true });
  writeFileSync(join(root, 'public/sitemap.xml'), `<urlset>\n<url><loc>${site}</loc></url>\n`
    + `${pages.map(([p]) => `<url><loc>${site}${p}</loc></url>`).join('\n')}\n</urlset>\n`);
  for (const [path, html, svg] of pages) {
    const dir = join(root, 'dist', path);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'index.html'), html);
    writeFileSync(join(dir, 'og.svg'), svg);
    writeFileSync(join(dir, 'og.png'), pngFor(svg));
  }
  return root;
}

/** The pages the self-test breaks: a real page of dist/ in both languages when a build has it,
 *  else the fixture's. */
export function selfTestPages(root = ROOT) {
  const real = ['s/k/exercise/squats/', 'en/s/k/exercise/squats/'];
  const sitemap = join(root, 'public/sitemap.xml');
  if (real.every((p) => existsSync(join(root, 'dist', p, 'og.png'))) && existsSync(sitemap)) {
    return { site: locs(readFileSync(sitemap, 'utf8'))[0], from: root, pages: real };
  }
  return { site: SITE, from: null, pages: real.map(fixturePage) };
}

const edit = (root, path, f) => {
  const file = join(root, 'dist', path);
  writeFileSync(file, f(readFileSync(file, 'utf8')));
};

/** Each breakage of a good site (`cs` and `en` its two pages): [name, break(root)]. */
export const BREAKAGES = [
  ['a tag missing', (r, cs) => edit(r, `${cs}index.html`,
    (h) => h.replace(/<meta property="og:image:alt"[^>]*>/, ''))],
  ['og:url naming another page', (r, cs) => edit(r, `${cs}index.html`,
    (h) => h.replace(/(<meta property="og:url" content=")[^"]+/, '$1https://example.org/x/'))],
  ['the wrong og:locale', (r, cs, en) => edit(r, `${en}index.html`,
    (h) => h.replace(`content="${OG_LOCALE.en}"`, `content="${OG_LOCALE.cs}"`))],
  ['JSON-LD that does not parse', (r, cs) => edit(r, `${cs}index.html`,
    (h) => h.replace('application/ld+json">{', 'application/ld+json">{{'))],
  ['the image missing', (r, cs) => rmSync(join(r, 'dist', cs, 'og.png'))],
  ['the image wrongly sized', (r, cs) => writeFileSync(join(r, 'dist', cs, 'og.png'),
    pngFor(readFileSync(join(r, 'dist', cs, 'og.svg'), 'utf8'), 600, 315))],
  ['a stale image', (r, cs) => edit(r, `${cs}og.svg`, (s) => `${s}<!-- changed -->`)],
  ['a listed page missing', (r, cs, en) => rmSync(join(r, 'dist', en), { recursive: true })],
  ['a page the sitemap does not list', (r, cs) => cpSync(join(r, 'dist', cs),
    join(r, 'dist/s/unlisted'), { recursive: true })],
];

/** Builds the good site of the self-test into a new directory. */
function goodSite(t) {
  if (!t.from) return fixtureSite(t.pages, t.site);
  const root = mkdtempSync(join(tmpdir(), 'boxer-share-'));
  mkdirSync(join(root, 'public'), { recursive: true });
  writeFileSync(join(root, 'public/sitemap.xml'), `<urlset>\n<url><loc>${t.site}</loc></url>\n`
    + `${t.pages.map((p) => `<url><loc>${t.site}${p}</loc></url>`).join('\n')}\n</urlset>\n`);
  for (const p of t.pages) {
    mkdirSync(dirname(join(root, 'dist', p)), { recursive: true });
    cpSync(join(t.from, 'dist', p), join(root, 'dist', p), { recursive: true });
  }
  return root;
}

/** Proves the share check: the good site holds, every breakage is refused. Returns failures. */
export function selfTest(t = selfTestPages(), log = console.log) {
  const [cs, en] = t.from ? t.pages : t.pages.map(([p]) => p);
  const failures = [];
  const good = goodSite(t);
  try {
    const found = checkShare(good);
    if (found.length) {
      failures.push(`the good site is refused: ${found.map((f) => f.message).join('; ')}`);
    } else log(`head self-test: holds a good page (${t.from ? 'from dist/' : 'fixture'})`);
  } finally {
    rmSync(good, { recursive: true, force: true });
  }
  for (const [name, breakIt] of BREAKAGES) {
    const root = goodSite(t);
    try {
      breakIt(root, cs, en);
      const found = checkShare(root);
      if (found.length) log(`head self-test: refuses ${name}: ${found[0].message}`);
      else failures.push(`${name} is not refused`);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }
  return failures;
}

export function main(argv) {
  if (argv.includes('--self-test')) {
    const failures = selfTest();
    for (const f of failures) console.error(`head self-test: ${f}`);
    return failures.length ? 1 : 0;
  }
  const at = argv.indexOf('--root');
  const root = at >= 0 ? argv[at + 1] : ROOT;
  const judged = existsSync(join(root, 'dist/index.html')) ? 'built head' : 'static head';
  return report('head', check(root), `${judged}, social card, icons and site files hold`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(main(process.argv.slice(2)));
}
