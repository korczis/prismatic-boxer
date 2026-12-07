// The site's plain-text companions, derived like every other page: robots.txt and sitemap.xml
// from the site's address and its HTML entries, humans.txt from package.json. They live in
// public/ and are written and checked by scripts/readme.mjs.

/** robots.txt: everything may be crawled; the sitemap is named by its absolute address. */
export const robotsTxt = (site) => `User-agent: *\nAllow: /\n\nSitemap: ${site}sitemap.xml\n`;

/** sitemap.xml over the site's pages (paths relative to the site, '' for the landing). */
export function sitemapXml(site, pages) {
  const urls = pages.map((p) => `  <url><loc>${site}${p}</loc></url>`).join('\n');
  return '<?xml version="1.0" encoding="UTF-8"?>\n'
    + '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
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
    '  Language: Czech (site), English (source and documentation)',
    `  Standards: HTML5, CSS3, WebAssembly; Node ${pkg.engines?.node ?? ''}`,
    `  Components: ${deps.join(', ')}`,
    '',
  ].join('\n');
}
