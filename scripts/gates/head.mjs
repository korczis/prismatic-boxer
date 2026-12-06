#!/usr/bin/env node
// The landing's head and the files a browser, a crawler or a link preview asks for (HTML5
// Boilerplate, Open Graph, Twitter cards): every tag present, every address absolute where a
// crawler needs it, the social card a real 1200 x 630 PNG, every icon and manifest entry a file.
// The rendered head is judged in dist/index.html when a build exists; without one, the static
// half in index.html is judged and the unit suite judges the rendered half (tests/unit/gates).
//
// usage: node scripts/gates/head.mjs [--root <dir>]   exit 0 holds, 1 refused
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { report, ROOT } from './lib.mjs';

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

export function check(root) {
  const findings = checkHead(readFileSync(join(root, 'index.html'), 'utf8'), STATIC);
  const dist = join(root, 'dist/index.html');
  if (existsSync(dist)) {
    findings.push(...checkHead(readFileSync(dist, 'utf8'), [...STATIC, ...RENDERED],
      'dist/index.html'));
  }
  return [...findings, ...checkFiles(root)];
}

export function main(argv) {
  const at = argv.indexOf('--root');
  const root = at >= 0 ? argv[at + 1] : ROOT;
  const judged = existsSync(join(root, 'dist/index.html')) ? 'built head' : 'static head';
  return report('head', check(root), `${judged}, social card, icons and site files hold`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(main(process.argv.slice(2)));
}
