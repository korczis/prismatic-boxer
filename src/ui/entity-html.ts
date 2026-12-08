import { metric } from '../biomech/metrics';
import { DEMO_FPS } from '../entities/demo';
import { entityHref, kindHref } from '../entities/route';
import { facets, keyOf, neighbours, type World } from '../entities/registry';
import { constantPiece } from '../entities/derive';
import type {
  Block, ChartSpec, Entity, Kind, Link, Part, Piece, Rel, Section, Step,
} from '../entities/types';
import { sourceUrl } from '../landing/story';
import { BTN, CARD, esc, icon, INPUT } from './dom';
import { figureSlotClass, figureSvg } from './figure';
import { skeletonCard } from '../viz3d/panel';
import { plural } from './format';

/**
 * The entity pages as HTML text: the hub of every kind, a kind's index, one row's page. Pure
 * (no document), so the unit suite renders every page of every kind; src/ui/entity.ts mounts the
 * text and drives what moves (figure, live charts, address).
 */

/** The state of a page that lives in its address. */
export interface PageState {
  /** Sections unfolded (ids); null: the first one only. */
  open: string[] | null;
  /** The figure's moment, 0..1. */
  at: number;
  /** The chosen metric and side; null: the chart's own first. */
  metric: string | null;
  side: number | null;
  /** What fills the screen: 'figure', 'chart-<n>' or nothing. */
  max: string | null;
}

/** A whole card that is one link: focus ring, hover and pressed states, a 44 px target. */
export const CARD_LINK = `${CARD} block h-full min-h-11 transition-colors `
  + 'motion-reduce:transition-none hover:border-primary-400 hover:bg-gray-50 focus:ring-4 '
  + 'focus:ring-primary-200 focus:outline-none active:bg-gray-100 '
  + 'dark:hover:border-primary-400 dark:hover:bg-gray-700 dark:focus:ring-primary-800 '
  + 'dark:active:bg-gray-600';

const LINK = 'font-medium text-primary-800 underline decoration-dotted underline-offset-4 '
  + 'hover:no-underline dark:text-primary-400';

const TONE = {
  gray: 'bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-300',
  yellow: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-300',
  lime: 'bg-primary-100 text-primary-900 dark:bg-primary-400 dark:text-gray-900',
} as const;

export const badge = (text: string, tone: keyof typeof TONE): string =>
  `<span class="rounded-md px-2.5 py-0.5 text-xs font-medium ${TONE[tone]}">${esc(text)}</span>`;

export function piece(p: Piece): string {
  if (typeof p === 'string') return esc(p);
  if ('constant' in p) {
    return `<a href="${esc(entityHref({ kind: 'constant', id: p.constant }))}" class="${LINK}"
      title="${esc(p.constant)}" data-testid="piece-constant" data-constant="${esc(p.constant)}"
      >${esc(p.label ?? p.value)}</a>`;
  }
  return `<a href="${esc(entityHref(p.ref))}" class="${LINK}" data-testid="piece-ref"
    data-ref="${esc(keyOf(p.ref))}">${esc(p.text)}</a>`;
}

const pieces = (ps: Piece[]): string => ps.map(piece).join('');

const linkButton = (l: Link, testid: string): string => `<a href="${esc(l.href)}"
  data-testid="${testid}" class="${BTN.secondary} w-full sm:w-auto" ${l.external
  ? 'target="_blank" rel="noopener"' : ''}>${esc(l.label)}${l.external ? `<span class="sr-only">
  (otevře se v nové záložce)</span>` : ''}</a>`;

export function block(b: Block): string {
  const text = 'text-base text-gray-700 dark:text-gray-300';
  switch (b.t) {
    case 'p':
      return `<p class="${text}">${pieces(b.parts)}</p>`;
    case 'list': {
      const tag = b.ordered ? 'ol' : 'ul';
      return `<${tag} class="${b.ordered ? 'list-decimal' : 'list-disc'} space-y-2 ps-5 ${text}"
        >${b.items.map((i) => `<li>${pieces(i)}</li>`).join('')}</${tag}>`;
    }
    case 'facts':
      return `<dl class="grid grid-cols-1 gap-x-4 gap-y-2 sm:grid-cols-3">${b.rows.map(([k, v]) =>
        `<dt class="text-sm font-semibold text-gray-900 dark:text-white">${esc(k)}</dt>
        <dd class="text-base text-gray-700 sm:col-span-2 dark:text-gray-300">${pieces(v)
          || '–'}</dd>`).join('')}</dl>`;
    case 'note':
      return `<div role="note" class="rounded-lg p-3 text-base ${b.tone === 'warn'
        ? 'bg-yellow-50 text-yellow-900 dark:bg-gray-900 dark:text-yellow-300'
        : 'bg-primary-50 text-gray-900 dark:bg-gray-900 dark:text-primary-300'}"
        >${pieces(b.parts)}</div>`;
    case 'code':
      return `<p lang="en" class="rounded-lg bg-gray-50 p-3 font-mono text-sm break-words
        text-gray-800 dark:bg-gray-900 dark:text-gray-200" data-testid="entity-code"
        >${esc(b.text)}</p>`;
    default:
      return `<div class="flex flex-col gap-2 sm:flex-row sm:flex-wrap">${b.links
        .map((l) => linkButton(l, 'entity-link')).join('')}</div>`;
  }
}

/** A foldable part of a page: a native disclosure with a thumb-sized summary. */
export function fold(id: string, title: string, body: string, open: boolean, testid =
  'entity-section'): string {
  return `<details class="${CARD} group" data-testid="${testid}" data-section="${esc(id)}"
    ${open ? 'open' : ''}><summary class="flex min-h-11 cursor-pointer list-none items-center
    justify-between gap-2 text-lg font-semibold text-gray-900 dark:text-white"><span
    >${esc(title)}</span>${icon('chevron', 'h-5 w-5 shrink-0 transition-transform '
    + 'group-open:rotate-90')}</summary><div class="mt-3 space-y-3">${body}</div></details>`;
}

export const sectionHtml = (s: Section, open: boolean): string =>
  fold(s.id, s.title, s.blocks.map(block).join(''), open);

/** One row as a card that leads to its page. */
export function entityCard(e: Entity, w: World, via?: string): string {
  const n = plural(w.near(e), 'souvislost', 'souvislosti', 'souvislostí');
  return `<li><a href="${esc(entityHref(e))}" data-card data-testid="entity-card"
    data-kind="${esc(e.kind)}" data-id="${esc(e.id)}" class="${CARD_LINK} flex flex-col gap-2">
    <span class="flex flex-wrap items-center gap-2">${via ? badge(via, 'gray')
      : badge(e.facet, 'gray')}${e.badges.slice(0, 1).map((b) => badge(b.text, b.tone)).join('')}
    </span>
    <span class="text-lg font-bold break-words text-gray-900 dark:text-white">${esc(e.title)}
    </span>${e.en ? `<span lang="en" class="text-sm text-gray-600 dark:text-gray-400">${esc(e.en)}
    </span>` : ''}
    <span class="text-sm text-gray-600 dark:text-gray-300">${esc(e.summary)}</span>
    <span class="mt-auto text-sm text-gray-600 dark:text-gray-400">${n}</span>
  </a></li>`;
}

const GRID = 'grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3';

/** Relations grouped by the kind they lead to; a long group folds after its first cards. */
export function relGroups(w: World, rels: Array<Rel & { from?: { kind: string; id: string } }>,
  testid: string, back: boolean): string {
  const byKind = new Map<string, Entity[]>();
  const via = new Map<string, string>();
  for (const r of rels) {
    const target = back ? r.from! : r;
    const e = w.get(target);
    if (!e) continue;
    byKind.set(e.kind, [...byKind.get(e.kind) ?? [], e]);
    via.set(keyOf(e), r.via);
  }
  return [...byKind].map(([kind, es]) => {
    const k = w.kind(kind)!;
    const cards = es.map((e) => entityCard(e, w, via.get(keyOf(e))));
    return `<div data-testid="${testid}" data-kind="${esc(kind)}">
      <h3 class="mb-2 text-base font-semibold text-gray-900 dark:text-white">${esc(k.title)}
        <span class="digits text-gray-600 dark:text-gray-400">${es.length}</span></h3>
      <ul class="${GRID}">${cards.slice(0, 6).join('')}</ul>
      ${cards.length > 6 ? `<details class="mt-3" data-testid="rel-more"><summary
        class="${BTN.ghost} min-h-11 cursor-pointer list-none">Zobrazit ještě ${plural(
        cards.length - 6, 'kartu', 'karty', 'karet')}</summary><ul class="${GRID} mt-3">${cards
        .slice(6).join('')}</ul></details>` : ''}
    </div>`;
  }).join('');
}

/** A figure's or a chart's frame: a card, or the whole screen. */
export const frameClass = (max: boolean): string => (max
  ? 'fixed inset-0 z-[80] flex flex-col overflow-auto bg-white p-4 dark:bg-gray-900' : CARD);

/** A chart's box, in its card or filling the screen. */
export const chartBoxClass = (max: boolean): string =>
  `mt-3 w-full ${max ? 'min-h-80 flex-1' : 'h-64'}`;

/** What the full-screen button says and shows. */
export const maxLabel = (max: boolean, what: 'figure' | 'chart'): string => (max
  ? 'Zmenšit (Esc)' : what === 'figure' ? 'Na celou obrazovku' : 'Graf na celou obrazovku');
export const maxIcon = (max: boolean): string => icon(max ? 'close' : 'expand', 'h-6 w-6');

/** A side button: pressed, or one of the group. */
export const sideClass = (side: number, on: boolean): string => `glove border border-gray-300 px-4
  text-base font-medium ${side ? 'rounded-e-lg' : 'rounded-s-lg'} ${on
  ? 'bg-primary-400 text-gray-900' : 'bg-white text-gray-900 hover:bg-gray-100 '
    + 'dark:border-gray-600 dark:bg-gray-800 dark:text-white dark:hover:bg-gray-700'}`;

/** The metric a demo chart shows: the address's choice when the chart has it, else its first. */
export const chosenMetric = (c: ChartSpec & { type: 'demo' }, s: PageState): string =>
  (c.metrics.includes(s.metric ?? '') ? s.metric! : c.metrics[0]);

/** The side it shows: the address's choice, else the one the chart opens on. */
export const chosenSide = (c: ChartSpec & { type: 'demo' }, s: PageState): number =>
  s.side ?? c.side;

/** The 2D figure of the synthetic athlete, with the motion it draws as data. */
export function figureHtml(e: Entity, s: PageState): string {
  const hook = e.hook!;
  const max = s.max === 'figure';
  return `<figure class="${frameClass(max)}" data-testid="entity-figure" data-max="${max}">
    <div data-skeleton-slot="${esc(hook.key)}" data-motion="${esc(e.figure!.motion)}"
      data-from="${e.figure!.from}" data-to="${e.figure!.to}" data-hand="${e.figure!.hand ?? ''}"
      data-joints="${(hook.joints ?? []).join(',')}" data-testid="skeleton-slot"
      class="${figureSlotClass(max)}" data-bind="figure">${figureSvg(e.figure!,
        { at: s.at, title: e.title })}</div>
    <figcaption class="mt-2 text-sm break-words text-gray-600 dark:text-gray-400">${
      e.figureNote ? `<strong class="block font-semibold text-gray-900 dark:text-white"
      data-testid="figure-note">${esc(e.figureNote)}</strong>` : ''}Syntetický sportovec, pohyb
      <code>${esc(e.figure!.motion)}</code>: šedě celý pohyb, zeleně dráha ${e.figure!.hand
      ? 'zápěstí' : 'hlavy'}, plně okamžik z posuvníku. Pohyb počítá stejný model těla jako
      ukázka v tréninku.</figcaption>
    <div class="mt-2 flex items-center gap-2">
      <button type="button" data-action="figure-play" data-testid="figure-play"
        aria-pressed="false" class="${BTN.secondary} px-3" aria-label="Přehrát pohyb"
        >${icon('play', 'h-6 w-6')}</button>
      <label for="entity-at" class="sr-only">Okamžik pohybu</label>
      <input id="entity-at" type="range" min="0" max="100" step="1" value="${Math.round(
        s.at * 100)}" data-testid="figure-at" class="h-11 w-full cursor-pointer
        accent-primary-400" />
      <button type="button" data-action="figure-max" data-testid="figure-max"
        aria-pressed="${max}" class="${BTN.secondary} px-3" aria-label="${
        maxLabel(max, 'figure')}">${maxIcon(max)}</button>
    </div>
  </figure>`;
}

/** What a chart shows, how it is measured and its limits, for the text under it. */
export function chartText(c: ChartSpec, chosen: string | null): string {
  if (c.type === 'journal') {
    const unit = `hodnota v jednotkách „${esc(c.unit)}“`;
    return c.blocks ? `Každý sloupec je jeden blok tohoto tréninku, ${unit}. Deník ukládá souhrn
      bloku, ne jednotlivé snímky. Najeď nebo klepni na sloupec pro přesné číslo.`
      : `Každý sloupec je jeden tvůj trénink z deníku v tomto prohlížeči, ${unit}; klepnutím ho
      otevřeš. Tréninky ukázkového sportovce se nepočítají. Deník ukládá souhrn bloku, ne
      jednotlivé snímky.${c.note ? ` ${esc(c.note)}` : ''}`;
  }
  const m = metric(chosen ?? c.metrics[0]);
  const lines = c.lines[m.id];
  return `Živě: syntetický sportovec dělá pohyb <code>${esc(c.motion)}</code> a TypeScriptové
    dvojče jádra z něj ${DEMO_FPS}krát za sekundu počítá veličinu ${esc(m.label)}
    (${esc(m.symbol)}${m.unit ? `, ${esc(m.unit)}` : ''}).${lines.length ? ` Čárkovaně prahy z
    kódu: ${lines.map((l) => piece(constantPiece(l.name))).join(', ')}.` : ''}
    Graf drží posledních několik sekund; mimo obrazovku stojí.${m.estimate ? ' Hodnota je '
    + 'odhad.' : ''}`;
}

/** A chart's card: title, explanation, controls (metric, side, pause, full screen), the box. */
export function chartHtml(c: ChartSpec, i: number, s: PageState): string {
  const max = s.max === `chart-${i}`;
  const chosen = c.type === 'demo' ? chosenMetric(c, s) : null;
  const controls = c.type === 'demo' ? `
    ${c.metrics.length > 1 ? `<label for="chart-metric-${i}" class="sr-only">Veličina</label>
      <select id="chart-metric-${i}" data-testid="chart-metric" data-chart-index="${i}"
        class="${INPUT} glove w-full sm:w-auto">${c.metrics.map((id) => `<option value="${esc(id)}"
        ${id === chosen ? 'selected' : ''}>${esc(metric(id).label)} (${esc(metric(id).unit
        || '–')})</option>`).join('')}</select>` : ''}
    ${c.metrics.some((id) => metric(id).sided) ? `<div class="inline-flex rounded-lg" role="group"
      aria-label="Strana těla" data-testid="chart-sides" ${metric(chosen!).sided ? '' : 'hidden'}
      >${[0, 1].map((side) => `<button type="button" data-action="chart-side" data-side="${side}"
        data-testid="chart-side-${side}" aria-pressed="${chosenSide(c, s) === side}"
        class="${sideClass(side, chosenSide(c, s) === side)}">${side ? 'Pravá' : 'Levá'}</button>`).join('')}</div>` : ''}
    <button type="button" data-action="chart-pause" data-testid="chart-pause"
      aria-pressed="false" class="${BTN.secondary} px-3" aria-label="Pozastavit graf"
      >${icon('pause', 'h-6 w-6')}</button>` : '';
  return `<section class="${frameClass(max)}" data-testid="entity-chart" data-chart-type="${c.type}"
    data-chart-index="${i}" data-max="${max}" aria-labelledby="chart-title-${i}">
    <h2 id="chart-title-${i}" class="text-lg font-semibold text-gray-900 dark:text-white"
      >${esc(c.title)}</h2>
    <p class="mt-1 text-sm text-gray-600 dark:text-gray-400" data-testid="chart-text"
      >${chartText(c, chosen)}</p>
    <div class="mt-3 flex flex-wrap items-center gap-2">${controls}
      <button type="button" data-action="chart-max" data-testid="chart-max" aria-pressed="${max}"
        class="${BTN.secondary} px-3" aria-label="${maxLabel(max, 'chart')}"
        >${maxIcon(max)}</button>
    </div>
    <div class="${chartBoxClass(max)}" data-chart="entity-${c.type}"
      data-testid="chart-${c.type}" data-metric="${esc(chosen ?? '')}" data-points="0"
      role="img" aria-label="${esc(c.title)}"></div>
    ${c.type === 'journal' ? `<p class="mt-2 text-base text-gray-600 dark:text-gray-400"
      data-testid="chart-empty" hidden>Tvůj deník zatím nic takového nemá. Zatrénuj si
      <a href="#/trenink?mode=auto" class="${LINK}">s kamerou</a> a graf se naplní.</p>` : ''}
  </section>`;
}

/** Whether any of these rows' pages has a part, for the texts that speak of it. */
const hasPart = (of: readonly Entity[], p: Part): boolean => of.some((e) => (p === 'figure'
  ? e.figure : p === 'run' ? e.demo : e.charts.some((c) => c.type === p)));

/** The how-to steps that hold for these rows' pages. */
export const stepsFor = (steps: readonly Step[], of: readonly Entity[]): string[] => steps
  .filter((x) => typeof x === 'string' || hasPart(of, x.needs))
  .map((x) => (typeof x === 'string' ? x : x.text));

/** The parts every page of a kind shares: how to use it, what its parts mean, method, mistakes;
 *  only of what the pages in hand (`of`) have. */
export function kindFolds(k: Kind, of: readonly Entity[], open: (id: string) => boolean): string {
  const demo = hasPart(of, 'demo');
  const charts = demo || hasPart(of, 'journal');
  return [
    fold('how', 'Jak stránku používat', `<ol class="list-decimal space-y-2 ps-5 text-base
      text-gray-700 dark:text-gray-300">${stepsFor(k.howTo, of).map((h) => `<li>${esc(h)}</li>`)
      .join('')}</ol>`, open('how'), 'entity-kind-section'),
    fold('legend', 'Co znamenají prvky stránky', `<ul class="list-disc space-y-2 ps-5 text-base
      text-gray-700 dark:text-gray-300">
      <li>Štítky nahoře: skupina, do které ${esc(k.one.toLowerCase())} patří, a jak spolehlivě
        ji aplikace pozná (zelená spolehlivě, žlutá experimentálně nebo odhadem).</li>
      <li>Podtržená čísla jsou prahy z kódu: klepnutím otevřeš stránku prahu s jeho řádkem.</li>
      ${charts ? `<li>Grafy: plná čára je měření, čárkovaná práh; „Živě“ počítá ukázkový
        sportovec, sloupce jsou tvé uložené tréninky.</li>` : ''}
      <li>Souvisí: kam tato stránka vede. Odkazují sem: co dalšího vede sem. Každá karta je
        odkaz.</li>
      <li>Stav stránky (rozbalené oddíly${hasPart(of, 'figure') ? ', okamžik obrázku' : ''}${
        demo ? ', veličina a strana grafu' : ''}${charts ? ', celá obrazovka'
        : ''}) je v adrese: odkaz otevře stránku přesně takhle.</li></ul>`, open('legend'),
    'entity-kind-section'),
    fold('method', 'Metoda a meze', `<p class="text-base text-gray-700 dark:text-gray-300"
      >${esc(k.method)}</p><p class="text-base text-gray-700 dark:text-gray-300">Zdrojová
      tabulka: <a href="${esc(sourceUrl(k.source))}" target="_blank" rel="noopener"
      class="${LINK}" data-testid="kind-source">${esc(k.source)}</a>.</p>`, open('method'),
    'entity-kind-section'),
    fold('mistakes', 'Časté chyby a opravy', `<dl class="space-y-3">${k.mistakes.map(([m, f]) =>
      `<dt class="text-base font-semibold text-gray-900 dark:text-white">${esc(m)}</dt>
      <dd class="text-base text-gray-700 dark:text-gray-300">${esc(f)}</dd>`).join('')}</dl>`,
    open('mistakes'), 'entity-kind-section'),
  ].join('');
}

/** An address that names no page. The id comes from the address: text, never markup. */
export function missingHtml(k: Kind | undefined, id: string | undefined): string {
  const why = !k ? 'Takový druh stránek neznáme.' : k.personal
    ? `${k.one} „${id}“ v deníku tohoto prohlížeče není: možná je smazaný, nebo je v jiném
      prohlížeči.` : `${k.one} „${id}“ v tabulce není: řádek se možná jmenuje jinak.`;
  return `<p class="text-base [overflow-wrap:anywhere] text-gray-700 dark:text-gray-300"
    data-testid="entity-missing">${esc(why)} Pokračuj <a href="${esc(k ? kindHref(k.id) : '#/k')}"
    class="font-medium text-primary-800 underline dark:text-primary-400">${esc(k
    ? `na seznam: ${k.title}` : 'do rejstříku')}</a>.</p>`;
}

/** One row's page. */
export function pageHtml(w: World, e: Entity, s: PageState): string {
  const k = w.kind(e.kind)!;
  const open = (id: string, i = -1) => (s.open ? s.open.includes(id) : i === 0);
  const nb = neighbours(w, e);
  const out = w.out(e);
  const back = w.onlyBack(e);
  const actions = [...e.demo ? [linkButton(e.demo, 'entity-demo')] : [],
    ...e.pages.map((l) => linkButton(l, 'entity-app-page'))].join('');
  return `<article class="flex min-w-0 flex-col gap-4 [overflow-wrap:anywhere]"
    data-testid="entity-page" data-kind="${esc(e.kind)}"
    data-id="${esc(e.id)}">
    <header class="flex flex-col gap-2">
      <div class="flex flex-wrap items-center gap-2"><a href="${esc(kindHref(k.id))}"
        class="inline-flex min-h-11 items-center" data-testid="entity-kind">${badge(k.one, 'gray')}
        </a>${e.badges.map((b) => badge(b.text, b.tone)).join('')}</div>
      <h1 class="text-2xl font-bold break-words text-gray-900 sm:text-3xl dark:text-white"
        data-testid="entity-title">${esc(e.title)}</h1>
      ${e.en ? `<p lang="en" class="text-base text-gray-600 dark:text-gray-400">${esc(e.en)}</p>`
        : ''}
      <p class="max-w-3xl text-lg text-gray-700 dark:text-gray-300" data-testid="entity-summary"
        >${esc(e.summary)}</p>
      <p class="max-w-3xl text-base text-gray-600 dark:text-gray-400">${esc(k.intro)}</p>
      ${actions ? `<div class="flex flex-col gap-2 sm:flex-row sm:flex-wrap">${actions}</div>` : ''}
    </header>
    ${e.hook && !e.figure ? `<div hidden data-skeleton-slot="${esc(e.hook.key)}"
      data-joints="${(e.hook.joints ?? []).join(',')}" data-testid="skeleton-slot"></div>` : ''}
    <div class="grid grid-cols-1 gap-4 lg:grid-cols-2">
      ${e.figure ? figureHtml(e, s) : ''}
      ${e.hook?.technique ? skeletonCard({ id: e.hook.technique }) : ''}
      ${e.charts.map((c, i) => chartHtml(c, i, s)).join('')}
    </div>
    ${e.sections.map((x, i) => sectionHtml(x, open(x.id, i))).join('')}
    ${kindFolds(k, [e], (id) => open(id))}
    <section class="${CARD}" aria-labelledby="rel-title" data-testid="entity-related">
      <h2 id="rel-title" class="mb-3 text-xl font-bold text-gray-900 dark:text-white">Souvisí
        <span class="digits text-gray-600 dark:text-gray-400">${out.length}</span></h2>
      ${out.length ? `<div class="flex flex-col gap-4">${relGroups(w, out, 'rel-group', false)}
        </div>` : `<p class="text-base text-gray-600 dark:text-gray-400">Tento řádek sám nikam
        nevede; co na něj odkazuje, je níže.</p>`}
    </section>
    <section class="${CARD}" aria-labelledby="back-title" data-testid="entity-backlinks">
      <h2 id="back-title" class="mb-3 text-xl font-bold text-gray-900 dark:text-white">Odkazují
        sem <span class="digits text-gray-600 dark:text-gray-400">${back.length}</span></h2>
      ${back.length ? `<div class="flex flex-col gap-4">${relGroups(w, back, 'back-group', true)}
        </div>` : `<p class="text-base text-gray-600 dark:text-gray-400">${w.back(e).length
        ? 'Všechno, co sem odkazuje, už je v oddílu Souvisí.' : 'Na tento řádek zatím nic '
        + 'neodkazuje.'}</p>`}
    </section>
    ${nb ? `<nav aria-label="${esc(k.title)}: předchozí a další" class="grid grid-cols-1 gap-4
      sm:grid-cols-2">
      <a href="${esc(entityHref(nb.prev))}" data-card data-testid="entity-prev"
        class="${CARD_LINK}"><span class="block text-sm text-gray-600 dark:text-gray-400"
        >Předchozí</span><span class="font-semibold break-words text-gray-900 dark:text-white"
        >${esc(nb.prev.title)}</span></a>
      <a href="${esc(entityHref(nb.next))}" data-card data-testid="entity-next"
        class="${CARD_LINK} sm:text-right"><span class="block text-sm text-gray-600
        dark:text-gray-400">Další</span><span class="font-semibold break-words text-gray-900
        dark:text-white">${esc(nb.next.title)}</span></a></nav>` : ''}
  </article>`;
}

/** The index's filter: each group with how many of its rows match the search, which its link
 *  keeps. */
export function facetsHtml(w: World, k: Kind, q: string, facet: string | null): string {
  const fs = facets(w, k.id, q);
  if (fs.length < 2) return '';
  const all: Array<[string | null, number]> = [[null, fs.reduce((n, [, x]) => n + x, 0)], ...fs];
  return all.map(([f, n]) => `<a href="${esc(kindHref(k.id, { f: f ?? undefined,
    q: q || undefined }))}" data-testid="facet" data-facet="${esc(f ?? '')}" ${f === facet
    ? 'aria-current="true"' : ''} class="inline-flex min-h-11 items-center rounded-full border px-4
    text-sm font-medium ${f === facet ? 'border-primary-400 bg-primary-400 text-gray-900'
    : 'border-gray-300 text-gray-900 hover:bg-gray-100 dark:border-gray-600 dark:text-white '
      + 'dark:hover:bg-gray-700'}">${esc(f ?? 'Vše')}<span class="digits ms-2">${n}</span></a>`)
    .join('');
}

/** A kind's index: intro, folds, search, and the places of the filter and the cards. */
export function indexHtml(w: World, k: Kind, q: string): string {
  return `<div class="flex min-w-0 flex-col gap-4 [overflow-wrap:anywhere]"
    data-testid="entity-index" data-kind="${esc(k.id)}">
    <p class="max-w-3xl text-lg text-gray-700 dark:text-gray-300">${esc(k.intro)}</p>
    ${kindFolds(k, w.rows(k.id), () => false)}
    <form role="search" data-testid="entity-search-form">
      <label for="entity-q" class="sr-only">Hledat: ${esc(k.title)}</label>
      <input id="entity-q" type="search" data-testid="entity-search" value="${esc(q)}"
        autocomplete="off" placeholder="Hledat v: ${esc(k.title.toLowerCase())}"
        class="${INPUT} min-h-12" />
    </form>
    <nav aria-label="Skupiny" class="flex flex-wrap gap-2 empty:hidden" data-bind="facets"></nav>
    <p class="text-base text-gray-600 dark:text-gray-400" role="status"
      data-testid="entity-count"></p>
    <ul class="${GRID}" data-testid="entity-list"></ul>
  </div>`;
}

/** Every kind with its count: the way into every page. */
export function hubHtml(w: World): string {
  return `<div class="flex flex-col gap-4" data-testid="entity-hub">
    <p class="max-w-3xl text-lg text-gray-700 dark:text-gray-300">Všechno, co aplikace zná, má
      svou stránku: cviky, techniky, chyby, veličiny, prahy, plány i tvé tréninky. Stránky se
      skládají přímo z tabulek, na kterých běží rozpoznávání, takže říkají přesně to, co kód
      dělá, a nový řádek tabulky tu má stránku hned.</p>
    ${fold('how', 'Jak rejstřík používat', `<ol class="list-decimal space-y-2 ps-5 text-base
      text-gray-700 dark:text-gray-300"><li>Vyber druh, třeba Chyby nebo Veličiny.</li>
      <li>V seznamu hledej slovem nebo filtruj skupinu; obojí zůstane v adrese.</li>
      <li>Otevři stránku: shrnutí, podrobnosti, souvislosti s ostatními stránkami a živý
      graf tam, kde je co měřit.</li><li>Fulltext přes všechno najdeš v Knihovně.</li></ol>`, false,
    'entity-kind-section')}
    <ul class="${GRID}">${w.kinds.map((k) => `<li><a href="${esc(kindHref(k.id))}" data-card
      data-testid="kind-card" data-kind="${esc(k.id)}" class="${CARD_LINK} flex flex-col gap-2">
      <span class="flex items-baseline justify-between gap-2"><span class="text-lg font-bold
        text-gray-900 dark:text-white">${esc(k.title)}</span><span class="digits text-lg
        font-semibold text-primary-800 dark:text-primary-400">${w.rows(k.id).length}</span></span>
      <span class="text-sm text-gray-600 dark:text-gray-300">${esc(k.intro)}</span></a></li>`)
      .join('')}</ul>
  </div>`;
}
