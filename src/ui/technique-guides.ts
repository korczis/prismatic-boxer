import {
  GROUP_ORDER, GROUP_TITLE, guideOf, stepName, TECHNIQUE_GUIDES, type TechniqueGuide,
} from '../guides/techniques';
import { sourceUrl } from '../landing/story';
import { BTN, CARD, esc, icon } from './dom';
import { FIGURE_AT, figureSvg, type FigureSpec } from './figure';
import { docUrl } from './glossary';
import { richText } from './guides';
import { href, setParams } from './router';
import { loadSkeleton, skeletonCard } from '../viz3d/panel';

/**
 * The technique guides of the app: one page per row of TECHNIQUES (#/navody?t=<id>), and the
 * cards that list them. Every word and number comes from src/guides/techniques.ts; this module
 * only lays the sections out, longest last and folded, so a phone shows what to do first.
 */

export const guideHref = (id: string): string => href('/navody', { t: id });

const STANCE_TEXT = { orthodox: 'ortodoxní', southpaw: 'southpaw' } as const;

const specOf = (g: TechniqueGuide): FigureSpec => ({
  motion: g.motion.motion, from: g.motion.from, to: g.motion.to, hand: g.motion.hand,
  ...(g.motion.foot ? { foot: g.motion.foot } : {}),
});

/** The guide's drill as data: what its figure draws. */
const skeletonAttrs = (g: TechniqueGuide): string => `data-skeleton="${esc(g.motion.motion)}"
  data-from="${g.motion.from}" data-to="${g.motion.to}" data-hand="${g.motion.hand ?? ''}"
  data-foot="${g.motion.foot ?? ''}" data-feet="${g.motion.feet}"`;

const badge = (text: string, tone: 'gray' | 'lime' | 'yellow', testid = '') => `<span
  class="inline-flex items-center rounded-md px-2.5 py-0.5 text-xs font-medium ${{
    gray: 'bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-300',
    lime: 'bg-primary-100 text-primary-900 dark:bg-primary-400 dark:text-gray-900',
    yellow: 'bg-yellow-100 text-yellow-800 dark:bg-gray-700 dark:text-yellow-300',
  }[tone]}" ${testid ? `data-testid="${testid}"` : ''}>${esc(text)}</span>`;

const reliabilityBadge = (g: TechniqueGuide, testid = '') => (g.reliability.level === 'stable'
  ? badge('spolehlivé', 'lime', testid) : badge('experimentální', 'yellow', testid));

const numbersText = (g: TechniqueGuide): string => (g.numbers
  ? Object.values(g.numbers).join(' / ') : '');

/** A whole-card link to a technique's guide: figure, number, name and what it is. */
export function techniqueCard(g: TechniqueGuide): string {
  const n = numbersText(g);
  return `<li><a href="${esc(guideHref(g.id))}" class="${CARD} flex h-full flex-col gap-2
      hover:border-primary-400 dark:hover:border-primary-400" data-testid="technique-card"
      data-id="${esc(g.id)}" data-group="${g.group}">
    <span class="mx-auto block w-full max-w-48 text-gray-900 dark:text-white [&>svg]:h-auto
      [&>svg]:w-full" aria-hidden="true" ${skeletonAttrs(g)}>${figureSvg(specOf(g),
      { at: FIGURE_AT })}</span>
    <span class="flex flex-wrap items-center gap-2">
      ${n ? `<span class="digits inline-flex min-w-8 items-center justify-center rounded-md
        bg-gray-900 px-2 text-sm font-bold text-primary-400 dark:bg-gray-700"
        title="Číslo úderu">${esc(n)}</span>` : ''}
      <span class="text-lg font-bold text-gray-900 dark:text-white">${esc(g.name)}</span>
      ${reliabilityBadge(g)}</span>
    <span class="text-xs font-semibold text-primary-800 dark:text-primary-400">${esc(g.en)}</span>
    <span class="text-sm text-gray-600 dark:text-gray-300">${esc(g.summary)}</span></a></li>`;
}

/** The boxing numbers as the table gives them: each number with the first punch it names. */
export const numbering = (): string => [...new Set(TECHNIQUE_GUIDES
  .flatMap((g) => Object.values(g.numbers ?? {})))].sort()
  .map((n) => `${n} ${stepName(n)}`).join(', ');

/** The guides of every technique, grouped as the table groups them. */
export function techniqueIndex(): string {
  const groups = GROUP_ORDER.map((group) => {
    const guides = TECHNIQUE_GUIDES.filter((g) => g.group === group);
    return `<section class="mb-6" aria-labelledby="tg-${group}" data-testid="technique-group"
        data-group="${group}">
      <h3 id="tg-${group}" class="mb-3 text-lg font-bold text-gray-900 dark:text-white"
        >${esc(GROUP_TITLE[group])} <span class="digits text-sm font-medium text-gray-500
        dark:text-gray-400">${guides.length}</span></h3>
      <ul class="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">${guides
        .map(techniqueCard).join('')}</ul></section>`;
  }).join('');
  return `<section class="mt-8" aria-labelledby="h-techniques" data-testid="technique-guides">
    <h2 id="h-techniques" class="mb-2 text-xl font-bold text-gray-900 dark:text-white">Box:
      údery, obrana, práce nohou a kombinace</h2>
    <p class="mb-4 max-w-3xl text-base text-gray-700 dark:text-gray-300">Ke každé technice,
      kterou aplikace z kamery pozná, je tu návod: co to je, jak ji udělat krok za krokem, kudy
      jde síla, nejčastější chyby s opravou, cvičení, varianty, cesta od začátečníka k mistrovi
      a poctivě i to, jak spolehlivě ji kamera posoudí. Čísla úderů jsou boxerská
      (${esc(numbering())}); kombinace se zapisují jejich řadou.
      Klepni na kartu.</p>
    ${groups}</section>`;
}

const h2 = (id: string, title: string) => `<h2 id="h-${id}" class="text-xl font-bold
  text-gray-900 dark:text-white">${esc(title)}</h2>`;

/** A section that is always open: what to read first. */
const open = (id: string, title: string, body: string) => `<section class="${CARD}"
  data-testid="tg-${id}" aria-labelledby="h-${id}">${h2(id, title)}<div class="mt-3">${body}
  </div></section>`;

/** A folded section: a phone shows its title, a tap the rest. */
const fold = (id: string, title: string, body: string, opened = false) => `<details
  class="${CARD} group" data-testid="tg-${id}" ${opened ? 'open' : ''}>
  <summary class="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2
    text-xl font-bold text-gray-900 dark:text-white"><span id="h-${id}">${esc(title)}</span>
    <span class="shrink-0 transition-transform group-open:rotate-90">${icon('chevron',
      'h-5 w-5')}</span></summary>
  <div class="mt-3">${body}</div></details>`;

const para = (text: string, testid = '') => `<p class="text-base text-gray-700
  dark:text-gray-300" ${testid ? `data-testid="${testid}"` : ''}>${richText(text)}</p>`;

const termLink = (id: string, testid: string) => {
  const g = guideOf(id)!;
  return `<a href="${esc(guideHref(id))}" data-testid="${testid}" data-id="${esc(id)}"
    class="inline-flex min-h-11 items-center rounded-full border border-gray-300 px-3 text-sm
    text-gray-900 hover:bg-gray-100 dark:border-gray-600 dark:text-white
    dark:hover:bg-gray-700">${esc(g.name)}</a>`;
};

/** The sections of one guide as HTML. */
export function guideBody(g: TechniqueGuide, at: number): string {
  const steps = `<ol class="space-y-3" data-testid="tg-step-list">${g.steps.map((s, i) => `<li
      class="flex gap-3" data-testid="tg-step"><span class="digits flex h-8 w-8 shrink-0
      items-center justify-center rounded-full bg-primary-400 text-sm font-bold text-gray-900"
      >${i + 1}</span><div><p class="text-sm font-semibold text-gray-900 dark:text-white">${s.see
        ? `<a href="${esc(guideHref(s.see))}" class="underline underline-offset-2"
          data-testid="tg-step-link">${esc(s.label)}</a>` : esc(s.label)}</p>
      <p class="text-base text-gray-700 dark:text-gray-300">${richText(s.text)}</p></div></li>`)
    .join('')}</ol>`;
  const faults = `<div class="grid grid-cols-1 gap-3 md:grid-cols-2">${g.faults.map((f) =>
    `<article class="rounded-lg border border-gray-200 p-4 dark:border-gray-700"
      data-testid="tg-fault"><p class="inline-flex items-start gap-2 text-base font-semibold
      text-yellow-800 dark:text-yellow-300">${icon('alert', 'mt-0.5 h-5 w-5 shrink-0')}${
      richText(f.fault)}</p><p class="mt-2 text-sm text-gray-700 dark:text-gray-300"><span
      class="font-semibold">Oprava:</span> ${richText(f.fix)}</p></article>`).join('')}</div>`;
  const demo = href('/trenink', { mode: 'auto', src: 'demo', demo: g.demo, go: '1' });
  const drills = `<ul class="space-y-3">${g.drills.map((d) => `<li data-testid="tg-drill"><p
      class="text-base font-semibold text-gray-900 dark:text-white">${esc(d.name)}</p>
      <p class="text-base text-gray-700 dark:text-gray-300">${richText(d.how)}</p></li>`)
    .join('')}</ul>
    <a href="${esc(demo)}" role="button" class="${BTN.secondary} mt-4 w-full sm:w-auto"
      data-testid="tg-demo">${icon('play', 'mr-2 h-5 w-5')}Spustit ukázku: syntetický boxer
      cvičí ${esc(g.name.toLowerCase())}</a>`;
  const variants = g.variants.length ? `<ul class="space-y-3">${g.variants.map((v) => `<li
      data-testid="tg-variant"><p class="text-base font-semibold text-gray-900
      dark:text-white">${v.see ? `<a href="${esc(guideHref(v.see))}" class="underline
      underline-offset-2" data-testid="tg-variant-link">${esc(v.name)}</a>` : esc(v.name)}</p>
      <p class="text-base text-gray-700 dark:text-gray-300">${richText(v.text)}</p></li>`)
    .join('')}</ul>` : '';
  const ladder = `<ol class="grid grid-cols-1 gap-3 md:grid-cols-3">${g.progression.map((p, i) =>
    `<li class="rounded-lg border border-gray-200 p-4 dark:border-gray-700"
      data-testid="tg-level" data-level="${p.level}"><p class="text-sm font-semibold
      text-primary-800 dark:text-primary-400">${i + 1}. ${esc(p.name)}</p>
      <p class="mt-1 text-base text-gray-700 dark:text-gray-300">${richText(p.criteria)}</p></li>`)
    .join('')}</ol>`;
  const { constants } = g.reliability;
  const reliability = `<div class="flex flex-wrap items-center gap-2">${reliabilityBadge(g,
      'tg-reliability')}<span class="text-sm text-gray-600 dark:text-gray-300">${g.reliability
      .level === 'stable' ? 'Na zkušebních záznamech ji aplikace pozná pokaždé.'
      : 'Kamera ji čte s nejistotou: ber počty jako vodítko, ne jako rozhodčího.'}</span></div>
    <h3 class="mt-3 text-sm font-semibold text-gray-900 dark:text-white">Co kamera měří</h3>
    <p class="text-base text-gray-700 dark:text-gray-300" data-testid="tg-signal">${esc(
      g.reliability.signal)}</p>
    <div class="mt-3 rounded-lg bg-yellow-50 p-3 text-sm text-yellow-800 dark:bg-gray-900
      dark:text-yellow-300" role="note" data-testid="tg-limits"><span class="font-semibold">Co
      nerozliší:</span> ${esc(g.reliability.limits)}</div>
    ${constants.length ? `<p class="mt-3 text-sm text-gray-700 dark:text-gray-300">Prahy, se
      kterými běží: ${constants.map((c) => richText(`{${c}}`) + ` <code class="text-xs">${esc(c)
      }</code>`).join(', ')}.</p>` : ''}`;
  const related = g.opens.length ? `<div class="flex flex-wrap gap-2">${g.opens.map((id) =>
    termLink(id, 'tg-open')).join('')}</div>` : '';
  const links = `<div class="flex flex-wrap gap-2">
    <a href="${esc(href('/slovnik', { term: g.id }))}" class="${BTN.secondary}"
      data-testid="tg-glossary">${icon('book', 'mr-2 h-5 w-5')}Heslo ve slovníku</a>
    <a href="${esc(href('/knihovna', { q: g.name }))}" class="${BTN.secondary}"
      data-testid="tg-library">${icon('book', 'mr-2 h-5 w-5')}V knihovně</a>
    <a href="${esc(docUrl('docs/recognition.md'))}" target="_blank" rel="noopener"
      class="${BTN.ghost} min-h-11" data-testid="tg-docs">Jak rozpoznávání funguje</a>
    <a href="${esc(sourceUrl('src/guides/techniques.ts'))}" target="_blank" rel="noopener"
      class="${BTN.ghost} min-h-11">Zdroj návodu</a></div>`;

  return `
    <div class="grid grid-cols-1 gap-4 lg:grid-cols-5">
      <div class="flex flex-col gap-4 lg:col-span-3">
        ${open('intro', 'Co to je a k čemu', `${para(g.summary, 'tg-summary')}
          <div class="mt-3">${para(g.intro, 'tg-intro')}</div>
          ${g.answers ? `<div class="mt-3">${para(`Odpověď na: ${g.answers}`, 'tg-answers')}
            </div>` : ''}
          <ul class="mt-3 space-y-1 text-sm text-gray-700 dark:text-gray-300"
            data-testid="tg-sides">${g.sides.map((s) => `<li data-stance="${s.stance}">${esc(
              s.text)}</li>`).join('')}</ul>`)}
        ${open('steps', g.group === 'combo' ? 'Úder po úderu' : 'Jak na to, krok za krokem',
          steps)}
        ${fold('chain', 'Kudy jde síla (kinetický řetězec)', para(g.chain), true)}
        ${fold('faults', 'Chyby a jak je opravit', faults, true)}
        ${fold('drills', 'Cvičení', drills)}
        ${variants ? fold('variants', 'Varianty', variants) : ''}
        ${fold('progression', 'Od začátečníka k mistrovi', `${para(g.graded
          ? 'Úroveň měří technické skóre úderu (natažení paže, otočka ramen, rychlost, návrat '
            + 'do gardy), ze kterého je známka bloku.'
          : 'Tuhle techniku aplikace pozná a počítá, ale neznámkuje; úrovně říkají, kdy je '
            + 'zvládnutá.')}<div class="mt-3">${ladder}</div>`)}
        ${fold('camera', 'Jak to kamera posoudí', reliability)}
        ${related ? fold('related', g.group === 'combo' ? 'Z čeho se skládá'
          : 'Kombinace, které otevírá', related) : ''}
        ${fold('links', 'Souvisí', links)}
      </div>
      <aside class="flex flex-col gap-4 lg:col-span-2">
        ${skeletonCard(g)}
        <figure class="${CARD} lg:sticky lg:top-20" data-testid="tg-skeleton"
          ${skeletonAttrs(g)}>
          <div data-bind="tg-figure" class="mx-auto w-full max-w-sm text-gray-900
            dark:text-white [&>svg]:h-auto [&>svg]:w-full">${figureSvg(specOf(g),
            { at, title: g.name })}</div>
          <label for="tg-at" class="mt-2 block text-sm text-gray-700 dark:text-gray-300"
            >Okamžik pohybu</label>
          <input id="tg-at" type="range" min="0" max="100" step="1" value="${Math.round(
            at * 100)}" data-testid="tg-at" class="h-11 w-full cursor-pointer
            accent-primary-400" />
          <figcaption class="mt-2 text-xs text-gray-500 dark:text-gray-400">Syntetický boxer
            (${esc(STANCE_TEXT[g.motion.stance])} postoj) z <code>src/demo/synth.ts</code>, cvik
            <code>${esc(g.motion.motion)}</code>: šedě celý pohyb, zeleně dráha ${g.motion.foot
            ? 'kotníku' : g.motion.hand ? 'zápěstí' : 'hlavy'}. Posuvníkem projdeš pohyb
            snímek po snímku.</figcaption>
        </figure>
      </aside>
    </div>`;
}

/** #/navody?t=<id>: one technique's guide. */
export function renderTechniqueGuide(root: HTMLElement, g: TechniqueGuide, at0: number): void {
  let at = at0;
  const n = numbersText(g);
  root.insertAdjacentHTML('beforeend', `<article data-testid="technique-guide"
      data-id="${esc(g.id)}" data-group="${g.group}">
    <div class="mb-4 flex flex-wrap items-center gap-2">
      ${badge(GROUP_TITLE[g.group], 'gray')}
      ${n ? badge(`číslo ${n}`, 'gray', 'tg-number') : ''}
      ${reliabilityBadge(g)}
      <span class="text-sm text-gray-500 dark:text-gray-400">${esc(g.en)}</span>
    </div>
    <p class="mb-4 max-w-3xl text-sm text-gray-600 dark:text-gray-300" data-testid="tg-how">Jak
      číst tuhle stránku: nahoře je, co technika je a jak ji udělat; pod tím, co se pokazí a
      jak to spravit, cvičení a cesta k mistrovství. Zelená čísla jsou prahy, se kterými
      aplikace opravdu běží, a vedou na řádek kódu. Vpravo (na telefonu dole) ho
      předvádí 3D kostra a obrázek s dráhou pohybu; tlačítko ukázky ho pustí v tréninku.</p>
    ${guideBody(g, at)}</article>`);
  loadSkeleton(root);
  const slider = root.querySelector<HTMLInputElement>('[data-testid="tg-at"]')!;
  const fig = root.querySelector<HTMLElement>('[data-bind="tg-figure"]')!;
  slider.addEventListener('input', () => {
    at = Number(slider.value) / 100;
    fig.innerHTML = figureSvg(specOf(g), { at, title: g.name });
    setParams({ at: at.toFixed(2) });
  });
}
