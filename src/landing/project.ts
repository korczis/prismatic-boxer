// "Pod kapotou" (under the hood): a page of the site rendered at build time from the repository's
// .ai layer, the same records Majordomus serves (features, architecture decisions, rules in
// force, curated knowledge) and the derived figures. Nothing on it is typed by hand: a new
// feature, ADR, rule or lesson appears on the next build. Every record links its source on
// GitHub. Read in Node only (the Vite plugin in src/landing/html.ts and the unit tests).
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { esc, externalChip, figureImg, slides, sourceChip } from './render';
import { sourceUrl, STORY } from './story';

/** A record of the .ai layer: its front matter, its path and its first paragraph. */
export interface AiRecord {
  path: string;
  meta: Record<string, string | string[]>;
  first: string;
}

/** Top-level scalars and inline lists ([a, b]) of a Markdown file's YAML front matter. */
export function frontMatter(text: string): Record<string, string | string[]> {
  const m = /^---\n([\s\S]*?)\n---/.exec(text);
  const out: Record<string, string | string[]> = {};
  if (!m) return out;
  for (const line of m[1].split('\n')) {
    const kv = /^([A-Za-z_][\w-]*):\s*(.+)$/.exec(line);
    if (!kv) continue;
    const v = kv[2].trim();
    out[kv[1]] = v.startsWith('[') && v.endsWith(']')
      ? v.slice(1, -1).split(',').map((x) => x.trim()).filter(Boolean)
      : v.replace(/^(['"])(.*)\1$/, '$2');
  }
  return out;
}

/** The first paragraph of prose after the front matter and the first heading. */
export function firstParagraph(text: string): string {
  const body = text.replace(/^---\n[\s\S]*?\n---\n/, '').replace(/<!--[\s\S]*?-->/g, '');
  const para = body.split(/\n\s*\n/).map((p) => p.trim())
    .find((p) => p && !p.startsWith('#') && !p.startsWith('|') && !p.startsWith('```')
      && !p.startsWith('-'));
  return (para ?? '').replace(/\s+/g, ' ').replace(/`/g, '');
}

/** Every Markdown record under `dir` (recursively) whose front matter has `kind`. */
export function records(root: string, dir: string, kind: string): AiRecord[] {
  const abs = join(root, dir);
  if (!existsSync(abs)) return [];
  const walk = (d: string): string[] => readdirSync(join(root, d)).sort().flatMap((n) => {
    const p = `${d}/${n}`;
    return statSync(join(root, p)).isDirectory() ? walk(p) : [p];
  });
  return walk(dir).filter((p) => p.endsWith('.md')).map((path) => {
    const text = readFileSync(join(root, path), 'utf8');
    return { path, meta: frontMatter(text), first: firstParagraph(text) };
  }).filter((r) => r.meta.kind === kind);
}

const str = (v: string | string[] | undefined): string => (Array.isArray(v) ? v.join(', ') : v ?? '');
const list = (v: string | string[] | undefined): string[] => (Array.isArray(v) ? v : v ? [v] : []);

/** Everything the page shows, read from the repository at `root`. */
export function projectData(root = process.cwd()) {
  const rules = records(root, '.ai/repo/rules', 'rule');
  const source = (p: string) => /\/rules\/vendor\/([^/]+)\//.exec(p)?.[1] ?? 'project';
  return {
    features: records(root, '.ai/repo/features', 'feature')
      .sort((a, b) => Number(a.meta.weight ?? 99) - Number(b.meta.weight ?? 99)),
    adrs: records(root, '.ai/repo/adrs', 'adr'),
    rules: rules.filter((r) => r.meta.status !== 'retired'),
    bySource: Object.entries(rules.reduce<Record<string, number>>((a, r) => {
      a[source(r.path)] = (a[source(r.path)] ?? 0) + 1;
      return a;
    }, {})),
    knowledge: records(root, '.ai/repo/knowledge/curated', 'knowledge'),
    source,
  };
}

/** The page's sections, in order: anchor and the story key of its title. */
export const PROJECT_SECTIONS = [
  ['funkce', 'features'], ['rozhodnuti', 'adrs'], ['pravidla', 'rules'],
  ['znalosti', 'knowledge'], ['obrazky', 'figures'],
] as const;

/** The Pro sidebar's links: one per section of the page, with how many records it holds. */
export function renderSidebar(root = process.cwd()): string {
  const d = projectData(root);
  const count: Record<string, number> = {
    funkce: d.features.length, rozhodnuti: d.adrs.length, pravidla: d.rules.length,
    znalosti: d.knowledge.length, obrazky: slides().length,
  };
  return '<ul class="space-y-2 font-medium">' + PROJECT_SECTIONS.map(([id, key]) => '<li>'
    + `<a href="#${id}" data-testid="sidebar-${id}" class="flex min-h-12 items-center `
    + 'justify-between rounded-lg px-3 text-gray-900 hover:bg-gray-100 dark:text-white '
    + `dark:hover:bg-gray-700"><span>${esc(STORY.project[key])}</span><span class="rounded-full `
    + 'bg-gray-100 px-2 text-sm text-gray-800 dark:bg-gray-700 dark:text-gray-300">'
    + `${count[id]}</span></a></li>`).join('') + '</ul>';
}

const H2 = 'mb-4 text-3xl font-extrabold tracking-tight text-gray-900 dark:text-white md:text-4xl';
const CARD = 'flex min-w-0 flex-col rounded-xl border border-gray-200 bg-white p-6 '
  + '[overflow-wrap:anywhere] dark:border-gray-700 dark:bg-gray-800';
const BADGE = 'w-fit rounded-md bg-primary-100 px-2.5 py-0.5 text-xs font-semibold uppercase '
  + 'tracking-wider text-primary-800 dark:bg-primary-950 dark:text-primary-400';

const section = (id: string, title: string, lead: string, body: string, alt = false) =>
  `<section id="${id}" data-testid="project-${id}" class="scroll-mt-20 ${alt
    ? 'border-y border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800/40'
    : 'bg-gray-50 dark:bg-gray-900'}"><div class="mx-auto max-w-screen-xl px-4 py-12 lg:py-16">`
  + `<div class="mb-8 max-w-3xl"><h2 class="${H2}">${esc(title)}</h2>`
  + `<p class="text-lg text-gray-600 dark:text-gray-300">${esc(lead)}</p></div>${body}</div>`
  + '</section>';

/** The page's main content. */
export function renderProject(base: string, root = process.cwd()): string {
  const d = projectData(root);
  const p = STORY.project;
  const adrById = Object.fromEntries(d.adrs.map((a) => [str(a.meta.id), a]));
  const ruleChip = (id: string) => {
    const r = d.rules.find((x) => x.meta.id === id);
    return r ? sourceChip({ label: id, path: r.path }) : '';
  };
  const features = d.features.map((f) => `<article class="${CARD}" `
    + `data-testid="feature-${esc(str(f.meta.id))}"><span class="${BADGE} mb-3">`
    + `${esc(str(f.meta.status))}</span><h3 class="mb-2 text-xl font-bold text-gray-900 `
    + `dark:text-white">${esc(str(f.meta.short_title) || str(f.meta.title))}</h3>`
    + `<p class="mb-3 text-gray-600 dark:text-gray-300">${esc(str(f.meta.headline))}</p>`
    + `<p class="mb-4 text-sm text-gray-500 dark:text-gray-400">${esc(str(f.meta.summary))}</p>`
    + '<div class="mt-auto flex flex-wrap gap-1 border-t border-gray-200 pt-2 '
    + 'dark:border-gray-800">'
    + sourceChip({ label: f.path.split('/').pop()!, path: f.path })
    + list(f.meta.adrs).map((a) => (adrById[a]
      ? sourceChip({ label: a, path: adrById[a].path }) : '')).join('')
    + list(f.meta.rules).map(ruleChip).join('')
    + '</div></article>').join('');
  const adrs = d.adrs.map((a) => `<li class="${CARD}" data-testid="adr-${esc(str(a.meta.id))}">`
    + `<p class="mb-2 font-mono text-xs [overflow-wrap:anywhere] text-gray-500 dark:text-gray-400">${esc(str(a.meta.id))} · `
    + `${esc(str(a.meta.date))} · ${esc(str(a.meta.status))}</p><h3 class="mb-2 text-lg font-bold `
    + `text-gray-900 dark:text-white">${esc(str(a.meta.title))}</h3>`
    + `<p class="mb-3 text-gray-600 dark:text-gray-400">${esc(a.first)}</p>`
    + `<div class="mt-auto">${sourceChip({ label: a.path.split('/').pop()!, path: a.path })}</div>`
    + '</li>').join('');
  const counts = d.bySource.map(([k, v]) => `<div class="flex flex-col"><dt class="order-2 `
    + `text-sm text-gray-600 dark:text-gray-400">${esc(k)}</dt><dd class="order-1 text-3xl `
    + `font-black tabular-nums text-primary-700 dark:text-primary-400">${v}</dd></div>`).join('');
  const projectRules = d.rules.filter((r) => d.source(r.path) === 'project')
    .map((r) => `<li class="${CARD}" data-testid="rule-${esc(str(r.meta.id))}">`
      + `<p class="mb-2 font-mono text-xs [overflow-wrap:anywhere] text-gray-500 dark:text-gray-400">${esc(str(r.meta.id))}`
      + ` · ${esc(str(r.meta.class))}</p><h3 class="mb-2 text-lg font-bold text-gray-900 `
      + `dark:text-white">${esc(str(r.meta.title))}</h3><p class="mb-3 text-sm text-gray-600 `
      + `dark:text-gray-400">${esc(str(r.meta.statement))}</p><div class="mt-auto">`
      + `${sourceChip({ label: r.path.split('/').pop()!, path: r.path })}</div></li>`).join('');
  const vendor = d.rules.filter((r) => d.source(r.path) !== 'project')
    .map((r) => `<li class="flex flex-wrap items-center gap-x-2 border-b border-gray-200 py-1 `
      + `dark:border-gray-800"><a href="${esc(sourceUrl(r.path))}" class="inline-flex min-h-12 `
      + 'items-center font-mono text-sm [overflow-wrap:anywhere] text-primary-800 underline decoration-dotted '
      + `underline-offset-4 dark:text-primary-400">${esc(str(r.meta.id))}</a>`
      + `<span class="text-sm text-gray-600 dark:text-gray-400">${esc(str(r.meta.title))}</span>`
      + '</li>').join('');
  const knowledge = d.knowledge.map((k) => `<li class="${CARD}" `
    + `data-testid="knowledge-${esc(str(k.meta.id))}"><p class="mb-2 font-mono text-xs `
    + `text-gray-500 dark:text-gray-400">${esc(str(k.meta.class))} · ${esc(str(k.meta.status))}`
    + `</p><h3 class="mb-2 text-lg font-bold text-gray-900 dark:text-white">`
    + `${esc(str(k.meta.title))}</h3><p class="mb-3 text-sm text-gray-600 dark:text-gray-400">`
    + `${esc(k.first)}</p><div class="mt-auto">`
    + `${sourceChip({ label: k.path.split('/').pop()!, path: k.path })}</div></li>`).join('');
  const figures = slides().map((f) => `<li>${figureImg(base, f.name, f.caption)}`
    + `<p class="mt-2 text-sm text-gray-600 dark:text-gray-400">${esc(f.caption)}</p></li>`)
    .join('');
  return '<main id="obsah">'
    + '<section class="bg-gray-50 pt-24 dark:bg-gray-900"><div class="mx-auto max-w-screen-xl '
    + 'px-4 pb-8"><p class="mb-4 font-mono text-sm font-semibold uppercase tracking-[0.2em] '
    + `text-primary-800 dark:text-primary-400">${esc(p.kicker)}</p><h1 class="mb-6 text-4xl `
    + 'font-black tracking-tight text-gray-900 dark:text-white sm:text-5xl">'
    + `${esc(p.title)}</h1><p class="max-w-3xl text-lg text-gray-600 dark:text-gray-300">`
    + `${esc(p.lead)}</p><div class="mt-6 flex flex-wrap gap-2">`
    + `<a href="${esc(base)}" data-testid="project-home" class="inline-flex min-h-12 `
    + 'items-center rounded-lg bg-primary-400 px-5 font-semibold text-gray-950 '
    + `hover:bg-primary-300">${esc(p.home)}</a>`
    + externalChip('majordomus.dev', 'https://majordomus.dev/') + '</div></div></section>'
    + section('funkce', p.features, p.featuresLead,
      `<div class="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">${features}</div>`, true)
    + section('rozhodnuti', p.adrs, p.adrsLead, `<ol class="grid grid-cols-1 gap-6 xl:grid-cols-3">${adrs}</ol>`)
    + section('pravidla', p.rules, p.rulesLead,
      `<dl class="mb-8 grid grid-cols-2 gap-6 md:grid-cols-4">${counts}</dl>`
      + `<ul class="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">${projectRules}</ul>`
      + '<details class="mt-8 rounded-xl border border-gray-200 p-4 dark:border-gray-800">'
      + '<summary class="flex min-h-12 cursor-pointer items-center font-semibold text-gray-900 '
      + `dark:text-white">${esc(p.vendor)}</summary><ul class="mt-2">${vendor}</ul></details>`,
      true)
    + section('znalosti', p.knowledge, p.knowledgeLead,
      `<ul class="grid grid-cols-1 gap-6 md:grid-cols-2">${knowledge}</ul>`)
    + section('obrazky', p.figures, p.figuresLead,
      `<ul class="grid grid-cols-1 gap-8 lg:grid-cols-2">${figures}</ul>`, true)
    + '</main>';
}
