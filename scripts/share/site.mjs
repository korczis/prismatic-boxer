// The share pages as the rest of the repository sees them: the sitemap's entries (with their
// language alternates), the README's region that counts them, and the example cards the README
// shows. Written and checked by scripts/readme.mjs, like every other derived file.
import { fallbackCounts, shareRoutes } from './pages.mjs';

/** The sitemap entries of every share page: each language's path with its alternates. */
export function sitemapEntries(x, share) {
  return shareRoutes(x).flatMap((route) => share.LOCALES.map((l) => ({
    path: share.sharePath(route, l),
    alternates: [...share.LOCALES.map((a) => [a, share.sharePath(route, a)]),
      ['x-default', share.sharePath(route, share.DEFAULT_LOCALE)]],
  })));
}

/** The pages the README shows as cards: the first row of each of the first two kinds. */
export const examples = (world) => world.kinds.filter((k) => !k.personal).slice(0, 2)
  .map((k) => ({ kind: k.id, id: world.rows(k.id)[0].id }));

/** docs/img path of an example card. */
export const examplePath = (e) => `docs/img/share-${e.kind}-${e.id}.svg`;

/**
 * The README's region: how many share pages there are of each kind, an example address of each,
 * the English fallbacks still open, and the example cards.
 */
export function shareRegion({ pages, world, routes, entityRoot, share, site }) {
  const cs = pages.filter((p) => p.locale === 'cs');
  const kinds = world.kinds.filter((k) => !k.personal);
  const link = (route) => `[${share.sharePath(route)}](${share.shareUrl(route, site)})`;
  const rows = [
    ['App routes (`src/ui/routes.ts`)', String(routes.length), link(routes[1].path)],
    ...kinds.map((k) => [`${k.title} (\`${k.id}\`)`, `${world.rows(k.id).length} + index`,
      link(`${entityRoot}/${k.id}/${world.rows(k.id)[0].id}`)]),
  ];
  const fb = Object.entries(fallbackCounts(pages));
  return [
    `**${cs.length} share pages in each of ${share.LOCALES.length} languages** `
      + `(${share.LOCALES.join(', ')}): ${pages.length} pages and ${pages.length} preview `
      + `images of ${share.SHARE_SIZE.width} × ${share.SHARE_SIZE.height}, all listed in `
      + '[`sitemap.xml`](public/sitemap.xml) with their language alternates.',
    '',
    '| Pages | Per language | Example |',
    '| --- | --- | --- |',
    ...rows.map((r) => `| ${r.join(' | ')} |`),
    '',
    fb.length
      ? `English text the registry does not have yet, said in Czech on the English pages: ${fb
        .map(([k, n]) => `\`${k}\` ×${n}`).join(', ')}.`
      : 'Every English page has its own English text.',
    '',
    ...examples(world).map((e) => `<img src="${examplePath(e)}" alt="The preview card of `
      + `${share.sharePath(`${entityRoot}/${e.kind}/${e.id}`)}" width="49%">`),
  ].join('\n');
}
