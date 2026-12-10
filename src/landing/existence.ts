// "Does it really exist?" (#existence of the project page): the existence matrix of
// scripts/existence.mjs rendered at build time, one row per feature record and one column per
// kind of evidence, every cell a link to its evidence (or to the plan issue that closes its gap,
// or to the record that says why it does not apply). The columns that read the build come from
// the committed baseline, which scripts/gates/existence.mjs holds equal to the build in CI. The
// words are the catalogue's ({{t:existence.*}}, content/i18n/existence.json), filled per language
// after this renders; the filters, the deep link and the maximised frame are
// src/landing/existence-view.ts. Node only, like src/landing/project.ts.
import {
  type Cell, type Column, COLUMNS, counts, type Evidence, matrix, type Matrix,
} from '../../scripts/existence.mjs';
import { esc } from './render';
import { sourceUrl } from './story';

/** The section's anchor (the same word in both languages). */
export const EXISTENCE_ID = 'existence';

const T = (key: string): string => `{{t:existence.${key}}}`;

/** Where an item of evidence leads: a repository file on GitHub, a page of the site, an entry. */
export function evidenceHref(e: Evidence, base: string): string {
  if (e.kind === 'site') return `${base}${e.ref}`;
  if (e.kind === 'repo') return sourceUrl(e.ref);
  // An endpoint or a tool: its document, served from public/ at the site's base.
  return `${base}${e.ref.replace(/^public\//, '')}`;
}

/** Where a cell leads: its first evidence, the issue that closes its gap, or its record. */
export function cellHref(cell: Cell, recordPath: string, base: string): string {
  if (cell.state === 'ok') return evidenceHref(cell.evidence[0], base);
  if (cell.state === 'gap' && cell.issue) return sourceUrl(cell.issue);
  return sourceUrl(recordPath);
}

const TONE: Record<string, string> = {
  ok: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300',
  gap: 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-300',
  na: 'bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-300',
};

/** The words a cell shows: the number of evidence items, a dash for a gap, n/a. */
const mark = (cell: Cell): string => (cell.state === 'ok' ? String(cell.evidence.length)
  : cell.state === 'gap' ? '–' : 'n/a');

/** One cell: a link with its state, its evidence listed in the title. */
export function renderCell(col: Column, cell: Cell, recordPath: string, base: string): string {
  const state = cell.state === 'unjudged' ? 'gap' : cell.state;
  const detail = cell.state === 'ok' ? cell.evidence.map((e) => e.label).join(' · ')
    : cell.state === 'na' ? cell.reason ?? '' : cell.looked ?? '';
  // Below xl a row is a grid of labelled cells; from xl a table row under its column heads.
  return '<td class="flex min-w-0 flex-col items-center gap-1 px-1 py-1 text-center '
    + 'xl:table-cell xl:px-2"><span class="text-sm [overflow-wrap:anywhere] text-gray-600 '
    + `dark:text-gray-300 xl:hidden">${T(`col.${col}`)}</span>`
    + `<a href="${esc(cellHref(cell, recordPath, base))}" `
    + `data-testid="existence-cell" data-col="${col}" data-state="${state}" `
    + `title="${esc(detail)}" `
    + 'class="inline-flex min-h-12 min-w-12 items-center justify-center rounded-md px-2 '
    + `text-sm font-semibold tabular-nums hover:ring-2 hover:ring-primary-400 ${TONE[state]}">`
    + `<span class="sr-only">${T(`col.${col}`)}: ${T(`state.${state}`)}, </span>${mark(cell)}`
    + '</a></td>';
}

const CONTROL = 'block min-h-12 w-full rounded-lg border border-gray-300 bg-gray-50 p-2.5 text-sm '
  + 'text-gray-900 focus:border-primary-500 focus:ring-primary-500 dark:border-gray-600 '
  + 'dark:bg-gray-700 dark:text-white dark:placeholder-gray-400';
const LABEL = 'mb-2 block text-sm font-medium text-gray-900 dark:text-white';

/** The filters: text, domain, a column's gaps, only rows with a gap, and the reset. */
function filters(domains: string[], total: number): string {
  const options = (all: string, values: Array<[string, string]>) => `<option value="">${all}`
    + `</option>${values.map(([v, l]) => `<option value="${esc(v)}">${l}</option>`).join('')}`;
  return '<form data-testid="existence-filters" class="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2 '
    + 'xl:grid-cols-5 xl:items-end" role="search">'
    + `<div><label for="ex-q" class="${LABEL}">${T('search')}</label><input id="ex-q" `
    + `type="search" data-testid="existence-search" class="${CONTROL}" autocomplete="off"></div>`
    + `<div><label for="ex-domain" class="${LABEL}">${T('domain')}</label><select id="ex-domain" `
    + `data-testid="existence-domain" class="${CONTROL}">${options(T('any'), domains.map((d) =>
      [d, `{{t:showcase.domain.${d}.title}}`]))}</select></div>`
    + `<div><label for="ex-col" class="${LABEL}">${T('column')}</label><select id="ex-col" `
    + `data-testid="existence-column" class="${CONTROL}">${options(T('any'), COLUMNS.map((c) =>
      [c, T(`col.${c}`)]))}</select></div>`
    + '<label class="flex min-h-12 cursor-pointer items-center gap-2 text-sm font-medium '
    + 'text-gray-900 dark:text-white"><input type="checkbox" id="ex-gaps" '
    + 'data-testid="existence-gaps" class="h-5 w-5 rounded border-gray-300 bg-gray-100 '
    + 'text-primary-600 focus:ring-2 focus:ring-primary-500 dark:border-gray-600 dark:bg-gray-700">'
    + `${T('gapsOnly')}</label>`
    + '<div class="flex items-center justify-between gap-2"><p class="text-sm text-gray-600 '
    + `dark:text-gray-300">${T('shown')}: <span data-testid="existence-shown" `
    + `class="font-semibold tabular-nums">${total}</span>/${total}</p>`
    + '<button type="button" data-testid="existence-reset" class="inline-flex min-h-12 '
    + 'items-center rounded-lg border border-gray-200 bg-white px-4 text-sm font-medium '
    + 'text-gray-900 hover:bg-gray-100 focus:ring-4 focus:ring-gray-100 dark:border-gray-600 '
    + 'dark:bg-gray-800 dark:text-white dark:hover:bg-gray-700 dark:focus:ring-gray-700">'
    + `${T('reset')}</button></div></form>`;
}

/** The section, from a matrix (by default the repository's, its built columns from the baseline). */
export function renderExistence(base: string, m: Matrix = matrix(process.cwd(),
  { built: 'baseline' })): string {
  const n = counts(m);
  const domains = [...new Set(m.rows.map((r) => r.domain))].filter(Boolean).sort();
  const TH = 'p-3 text-xs font-medium uppercase tracking-wider text-gray-700 dark:text-gray-200';
  const head = `<thead class="hidden bg-gray-50 dark:bg-gray-700 xl:table-header-group"><tr>`
    + `<th scope="col" class="${TH} `
    + `sticky left-0 z-10 bg-gray-50 text-left dark:bg-gray-700">${T('feature')}</th>`
    + COLUMNS.map((c) => `<th scope="col" class="${TH} text-center" title="${T(`rule.${c}`)}">`
      + `<a href="#ex-rule-${c}" class="inline-flex min-h-12 items-center justify-center `
      + 'underline decoration-dotted underline-offset-4">'
      + `${T(`col.${c}`)}</a></th>`).join('') + '</tr></thead>';
  const rows = m.rows.map((r, i) => {
    const gaps = COLUMNS.filter((c) => r.cells[c].state === 'gap' || r.cells[c].state === 'unjudged');
    const zebra = i % 2 ? 'bg-gray-50 dark:bg-gray-900' : 'bg-white dark:bg-gray-800';
    return `<tr data-testid="existence-row" data-feature="${esc(r.id)}" `
      + `data-domain="${esc(r.domain)}" data-gaps="${gaps.join(' ')}" `
      + `data-search="${esc(`${r.id} ${r.title}`.toLowerCase())}" class="grid grid-cols-3 `
      + `gap-1 border-b border-gray-200 p-2 dark:border-gray-700 sm:grid-cols-5 md:grid-cols-9 `
      + `xl:table-row xl:border-0 xl:p-0 ${zebra}">`
      + '<th scope="row" class="col-span-3 p-2 text-left font-medium sm:col-span-5 '
      + `md:col-span-9 xl:sticky xl:left-0 xl:z-10 xl:table-cell xl:p-3 ${zebra}">`
      + `<a href="#f-${esc(r.id)}" lang="en" class="inline-flex min-h-11 items-center `
      + 'text-gray-900 underline decoration-dotted '
      + `underline-offset-4 hover:text-primary-700 dark:text-white dark:hover:text-primary-400" `
      + `title="${esc(r.headline)}">${esc(r.title)}</a><span class="block font-mono text-xs `
      + `font-normal text-gray-600 dark:text-gray-300">${esc(r.id)}</span></th>`
      + COLUMNS.map((c) => renderCell(c, r.cells[c], r.path, base)).join('') + '</tr>';
  }).join('');
  const foot = '<tfoot class="hidden bg-gray-50 dark:bg-gray-700 xl:table-footer-group"><tr>'
    + `<th scope="row" class="${TH} `
    + `sticky left-0 bg-gray-50 text-left dark:bg-gray-700">${T('gaps')}</th>`
    + COLUMNS.map((c) => `<td class="p-1 text-center"><button type="button" `
      + `data-testid="existence-gap-count" data-col="${c}" class="inline-flex min-h-12 `
      + 'min-w-12 items-center justify-center rounded-lg text-sm font-bold tabular-nums '
      + `${n[c].gap ? 'text-red-800 hover:bg-red-100 dark:text-red-300 dark:hover:bg-red-950'
        : 'text-green-800 dark:text-green-300'}"><span class="sr-only">${T('gaps')}: `
      + `${T(`col.${c}`)}, </span>${n[c].gap}</button></td>`).join('') + '</tr></tfoot>';
  const legend = (['ok', 'gap', 'na'] as const).map((s) => '<div class="flex items-start gap-3">'
    + `<dt class="inline-flex min-w-12 justify-center rounded-md px-2 py-1 text-sm font-semibold `
    + `${TONE[s]}">${T(`state.${s}`)}</dt><dd class="text-sm text-gray-600 dark:text-gray-300">`
    + `${T(`legend.${s}`)}</dd></div>`).join('');
  const rules = COLUMNS.map((c) => `<li id="ex-rule-${c}" class="scroll-mt-20"><span `
    + `class="font-semibold text-gray-900 dark:text-white">${T(`col.${c}`)}</span>: `
    + `${T(`rule.${c}`)}</li>`).join('');
  const chip = (path: string) => `<a href="${esc(sourceUrl(path))}" data-source="${esc(path)}" `
    + 'class="inline-flex min-h-12 items-center font-mono text-sm text-primary-800 underline '
    + `underline-offset-4 dark:text-primary-400">${esc(path)}</a>`;
  return `<section id="${EXISTENCE_ID}" data-testid="project-${EXISTENCE_ID}" lang="{{lang}}" `
    + 'class="scroll-mt-20 border-y border-gray-200 bg-white dark:border-gray-700 '
    + 'dark:bg-gray-800/40"><div class="mx-auto max-w-screen-xl px-4 py-12 lg:py-16">'
    + '<div class="mb-8 max-w-3xl"><h2 class="mb-4 text-3xl font-extrabold tracking-tight '
    + `text-gray-900 dark:text-white md:text-4xl">${T('title')}</h2><p class="text-lg `
    + `text-gray-600 dark:text-gray-300">${T('lead')}</p></div>`
    + filters(domains, m.rows.length)
    + '<div data-frame data-testid="existence-frame" class="flex flex-col rounded-lg border '
    + 'border-gray-200 bg-white shadow-sm dark:border-gray-700 dark:bg-gray-800">'
    + '<div class="flex items-center justify-end border-b border-gray-200 p-1 '
    + 'dark:border-gray-700"><button type="button" data-viz-max aria-pressed="false" '
    + `data-testid="max-existence" aria-label="${T('max')}" title="${T('max')}" `
    + 'class="glove inline-flex items-center justify-center rounded-lg text-gray-500 '
    + 'hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-700"><svg class="h-5 w-5" '
    + 'aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">'
    + '<path stroke-linecap="round" stroke-linejoin="round" d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 '
    + '15v5h-5"/></svg></button></div><div class="overflow-x-auto">'
    + '<table data-testid="existence-table" class="block min-w-full text-sm text-gray-700 '
    + 'dark:text-gray-300 xl:table xl:divide-y xl:divide-gray-200 xl:dark:divide-gray-600">'
    + `${head}<tbody class="block xl:table-row-group">${rows}</tbody>${foot}`
    + '</table></div><p data-testid="existence-empty" hidden class="p-4 text-sm text-gray-600 '
    + `dark:text-gray-300">${T('empty')}</p></div>`
    + '<div class="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-2"><div><h3 class="mb-3 text-lg '
    + `font-bold text-gray-900 dark:text-white">${T('legend')}</h3><dl class="space-y-3">${legend}`
    + '</dl></div><details data-testid="existence-how" class="rounded-xl border border-gray-200 '
    + 'p-4 dark:border-gray-700"><summary class="flex min-h-12 cursor-pointer items-center '
    + `font-semibold text-gray-900 dark:text-white">${T('how')}</summary><p class="mt-2 text-sm `
    + `text-gray-600 dark:text-gray-300">${T('how.body')}</p><ul class="mt-3 space-y-2 text-sm `
    + `text-gray-600 dark:text-gray-300">${rules}</ul><div class="mt-3 flex flex-wrap gap-x-4">`
    + `${['scripts/existence.mjs', 'scripts/gates/existence.mjs',
      'scripts/gates/existence-baseline.json'].map(chip).join('')}</div></details></div>`
    + '</div></section>';
}
