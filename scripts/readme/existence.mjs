// The existence matrix in the documentation (rule project.existence-matrix): the table of
// docs/existence.md and the gap counts of README.md, from scripts/existence.mjs with the build's
// columns read from the committed baseline, so the regions are the same with or without dist/.
import { COLUMNS, counts, matrix } from '../existence.mjs';
import { table } from './regions.mjs';

const SITE = 'https://korczis.github.io/prismatic-boxer/';

/** Where an item of evidence leads, from a page `prefix` away from the repository's root. */
const href = (e, prefix) => (e.kind === 'site' ? `${SITE}${e.ref}`
  : e.kind === 'repo' ? `${prefix}${e.ref}` : `${SITE}${e.ref.replace(/^public\//, '')}`);

/** One cell: the count of evidence linked to the first, a gap linked to its issue, or n/a. */
export function cellText(cell, record, prefix) {
  if (cell.state === 'ok') return `[${cell.evidence.length}](${href(cell.evidence[0], prefix)})`;
  if (cell.state === 'na') return `[n/a](${prefix}${record} "${cell.reason.replace(/"/g, "'")}")`;
  return cell.issue ? `[gap](${prefix}${cell.issue})` : 'gap';
}

/** The whole matrix as a Markdown table, one row per feature, then the gaps per column. */
export function existenceRegion(root, prefix = '../') {
  const m = matrix(root, { built: 'baseline' });
  const n = counts(m);
  return table(['Feature', ...COLUMNS], [
    ...m.rows.map((r) => [`[${r.title}](${prefix}${r.path})`,
      ...COLUMNS.map((c) => cellText(r.cells[c], r.path, prefix))]),
    ['**gaps**', ...COLUMNS.map((c) => `**${n[c].gap}**`)],
  ]);
}

/** README's line: how many features, and the gaps per column. */
export function existenceSummary(root, prefix = '') {
  const m = matrix(root, { built: 'baseline' });
  const n = counts(m);
  const gaps = COLUMNS.map((c) => n[c].gap).reduce((a, b) => a + b, 0);
  return [
    `${m.rows.length} features, ${gaps} open gaps, listed in `
      + `[\`scripts/gates/existence-baseline.json\`](${prefix}scripts/gates/existence-baseline.json),`
      + ' which only shrinks. The whole matrix: '
      + `[docs/existence.md](${prefix}docs/existence.md) and [/projekt/#existence](${SITE}projekt/#existence).`,
    '',
    table(['Column', ...COLUMNS], [['gaps', ...COLUMNS.map((c) => String(n[c].gap))],
      ['not applicable', ...COLUMNS.map((c) => String(n[c].na))]]),
  ].join('\n');
}
