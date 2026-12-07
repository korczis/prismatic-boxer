// docs/entities.md: the kinds of entity pages, their source tables, how many pages each has and
// how the relation graph joins them, read from the registry the app renders from.
import { table } from './regions.mjs';

const APP = 'https://korczis.github.io/prismatic-boxer/app/';

/** How many pages have a chart of a type. */
const charted = (type) => (world) => world.kinds.flatMap((k) => world.rows(k.id))
  .filter((e) => e.charts.some((c) => c.type === type)).length;
const live = charted('demo');
const journal = charted('journal');

/** The kinds table and the kind-to-kind graph (Mermaid), from a world built without a journal. */
export function entitiesRegion(world) {
  const rows = world.kinds.map((k) => {
    const n = world.rows(k.id).length;
    const out = world.edges.filter((e) => e.from.kind === k.id).length;
    const back = world.edges.filter((e) => e.kind === k.id).length;
    return [`\`${k.id}\``, k.title, `[\`${k.source}\`](../${k.source})`,
      k.personal ? `${n} (the journal: one per training)` : String(n), String(out), String(back),
      `<${APP}#/k/${k.id}>`];
  });
  const pairs = new Map();
  for (const e of world.edges) {
    const key = `${e.from.kind}>${e.kind}`;
    pairs.set(key, (pairs.get(key) ?? 0) + 1);
  }
  const pages = world.kinds.reduce((s, k) => s + world.rows(k.id).length, 0);
  return [
    table(['Kind', 'Czech', 'Source table', 'Pages', 'Relations out', 'Relations in', 'Index'],
      rows),
    '',
    `**${pages} pages** without a journal, joined by **${world.links} links** (distinct pairs of `
      + `pages). The tables declare them in ${world.edges.length} relations, `
      + `${world.broken.length} unresolved: some links are declared from both ends. Every link is `
      + 'walkable both ways and is one card on either page. '
      + `**${live(world)} pages** draw a live chart of the synthetic athlete, ${journal(world)} a `
      + 'chart of the journal; the rest have nothing that moves to draw.',
    '',
    '```mermaid',
    'graph LR',
    ...[...pairs].sort(([a], [b]) => a.localeCompare(b)).map(([key, n]) => {
      const [a, b] = key.split('>');
      return `  ${a} -->|${n}| ${b}`;
    }),
    '```',
  ].join('\n');
}
