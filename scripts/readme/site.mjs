// The site's plain-text companions, derived like every other page: robots.txt and sitemap.xml
// from the site's address and its HTML entries, humans.txt from package.json. They live in
// public/ and are written and checked by scripts/readme.mjs.
import { alternates, LOCALES, localizedUrl } from '../../src/i18n/scheme.mjs';

/** robots.txt: everything may be crawled; the sitemap is named by its absolute address. */
export const robotsTxt = (site) => `User-agent: *\nAllow: /\n\nSitemap: ${site}sitemap.xml\n`;

/**
 * sitemap.xml over the site's pages (paths relative to the site, '' for the landing): each page
 * in every language of src/i18n/scheme.mjs, each with its hreflang alternates (ADR 0014).
 */
export function sitemapXml(site, pages) {
  const urls = pages.flatMap((p) => LOCALES.map((l) => [
    '  <url>',
    `    <loc>${localizedUrl(p, l, site)}</loc>`,
    ...alternates(p, site).map((a) =>
      `    <xhtml:link rel="alternate" hreflang="${a.hreflang}" href="${a.href}"/>`),
    '  </url>',
  ].join('\n'))).join('\n');
  return '<?xml version="1.0" encoding="UTF-8"?>\n'
    + '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"\n'
    + '        xmlns:xhtml="http://www.w3.org/1999/xhtml">\n'
    + `${urls}\n</urlset>\n`;
}

/** humans.txt (humanstxt.org): who made it and with what, from package.json. */
export function humansTxt(pkg, { repo, site }) {
  const deps = Object.keys(pkg.devDependencies ?? {}).filter((n) => !n.startsWith('@types/'))
    .sort();
  return [
    '/* TEAM */',
    `  Author: ${pkg.author}`,
    `  Source: ${repo}`,
    '',
    '/* SITE */',
    `  Site: ${site}`,
    `  Licence: ${pkg.license}`,
    '  Language: Czech and English (site), English (source and documentation)',
    `  Standards: HTML5, CSS3, WebAssembly; Node ${pkg.engines?.node ?? ''}`,
    `  Components: ${deps.join(', ')}`,
    '',
  ].join('\n');
}
