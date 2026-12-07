// docs/entities.md: the kinds of entity pages, their source tables, how many pages each has and
// how the relation graph joins them, read from the registry the app renders from.
import { table } from './regions.mjs';

const APP = 'https://korczis.github.io/prismatic-boxer/app/';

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
    `**${pages} pages** without a journal, joined by **${world.edges.length} relations**, `
      + `${world.broken.length} of them unresolved. Every relation is walkable both ways: a page `
      + 'lists what it leads to and what leads to it.',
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
