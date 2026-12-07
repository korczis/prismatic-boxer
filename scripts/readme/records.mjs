// The registers of the .ai layer as Markdown: architecture decisions, curated knowledge, product
// features and the owner's projects BoxER is built on (src/landing/ecosystem.ts). Every row is
// read from a file; a reference that does not resolve stops the build instead of printing a
// dead link.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { table } from './regions.mjs';

const cell = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();
const label = (id) => id.toUpperCase().replace(/^ADR-/, 'ADR ');

/** Every architecture decision, linked, with the owner's records behind them. */
export function decisionsRegion(list, owner, b) {
  const counts = Object.entries(list.reduce((a, x) => {
    a[x.status] = (a[x.status] ?? 0) + 1;
    return a;
  }, {})).map(([k, v]) => `${v} ${k}`).join(', ');
  return [
    table(['Decision', 'What was decided', 'Status', 'Date'], list.map((a) => [
      `[${label(a.id)}](${b}${a.path})`, cell(a.title), `\`${a.status}\``, a.date,
    ])),
    '',
    `${list.length} decisions (${counts}), read from [\`.ai/repo/adrs/\`](${b}.ai/repo/adrs/). `
      + 'The owner\'s answers behind them, verbatim: '
      + `${owner.map((d) => `[${cell(d.title)}](${b}${d.path})`).join(' · ')}.`,
  ].join('\n');
}

/** Every curated note: what it says and when an agent should read it. */
export function knowledgeRegion(notes, b) {
  return table(['Note', 'Class', 'Read it', 'Date'], notes.map((n) => [
    `[${cell(n.title)}](${b}${n.path})`, `\`${n.class}\``, cell(n.when), n.date,
  ]));
}

/** Every product feature with the decisions it rests on. */
export function featuresRegion(features, adrList, b) {
  const paths = Object.fromEntries(adrList.map((a) => [a.id, a.path]));
  return table(['Feature', 'What it does', 'Decisions', 'Status'], features.map((f) => [
    `[${cell(f.name)}](${b}${f.path})`,
    cell(f.headline),
    f.adrs.map((id) => {
      if (!paths[id]) throw new Error(`${f.path} names ${id}, which is not a decision`);
      return `[${label(id)}](${b}${paths[id]})`;
    }).join(' ') || '—',
    `\`${f.status}\``,
  ]));
}

/** The owner's projects BoxER is built on or stands beside, each use shown by its paths. */
export function ecosystemRegion(eco, root, b) {
  return table(['Project', 'Role', 'What BoxER takes from it', 'Where it shows here'],
    eco.byRole().map((e) => [
      `[${cell(e.name)}](${e.url})`,
      eco.ROLE_NAME[e.role].en,
      cell(e.en),
      e.evidence.map((p) => {
        if (!existsSync(join(root, p))) throw new Error(`ecosystem ${e.id}: ${p} does not exist`);
        return `[\`${p}\`](${b}${p})`;
      }).join(' ') || 'a shared stance, no code',
    ]));
}
