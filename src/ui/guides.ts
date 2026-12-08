import type { Fault } from '../analysis/coach';
import {
  FAULT_GUIDES, faultsOf, GUIDES, needsOf, pieces, shotFraming, SOURCES, type ExerciseGuide,
  type Shot,
} from '../guides/catalogue';
import { guideOf, type TechniqueGuide } from '../guides/techniques';
import { sourceUrl } from '../landing/story';
import { EXERCISES, type Exercise } from '../vision/types';
import { BTN, CARD, CARD_LINK, esc, icon, pageHeader } from './dom';
import {
  ADVICE_TEXT, BODY_TEXT, counted, EXERCISE_NAME, EXERCISE_TAG, FACING_TEXT, FAULT_TEXT, JOINT_TEXT,
} from './labels';
import { href, type Route } from './router';
import { guideHref, renderTechniqueGuide, techniqueIndex } from './technique-guides';
import { cycleOf } from './figure';
import { INSET, momentOf, mountPanel, panelHtml, type Panel, type PanelHandle }
  from '../viz3d/panel';

/** The demo programme that shows each exercise without a camera (src/demo/synth.ts). */
const DEMO: Record<Exercise, string> = { armCircles: 'circles', pushups: 'pushups',
  shadowbox: 'shadowbox', squats: 'squats', lunges: 'lunges', jumpingJacks: 'jacks',
  highKnees: 'highKnees', plank: 'plank' };

const figureUrl = (name: string) => `${import.meta.env.BASE_URL}guides/${name}.svg`;

/** A guide's sentence as HTML: every quoted threshold links to the line that defines it. */
export function richText(text: string): string {
  return pieces(text).map((p) => {
    if ('text' in p) return esc(p.text);
    const src = SOURCES[p.name];
    return `<a href="${esc(`${sourceUrl(src.path)}#L${src.line}`)}" class="digits font-semibold
      text-primary-800 underline underline-offset-2 dark:text-primary-400"
      data-testid="threshold" data-name="${esc(p.name)}" title="${esc(p.name)} v ${esc(
        src.path)}" target="_blank" rel="noopener">${esc(p.value)}</a>`;
  }).join('');
}

function figure(name: string, caption: string, testid: string, attrs = ''): string {
  return `<figure class="overflow-hidden rounded-lg border border-gray-200 dark:border-gray-700"
      data-testid="${testid}" ${attrs}>
    <img src="${figureUrl(name)}" alt="${esc(caption)}" width="480" height="360"
      loading="lazy" class="block h-auto w-full bg-gray-950" />
    <figcaption class="p-2 text-sm text-gray-600 dark:text-gray-300">${esc(caption)}</figcaption>
  </figure>`;
}

/**
 * A camera picture of the athlete, captioned with what the app's framing says about it: the
 * same judgement the overlay makes over the live camera.
 */
function shotFigure(shot: Shot): string {
  const ex = exerciseOf(shot);
  const advice = shotFraming(shot).advice;
  return figure(`${ex}-${shot.name}`, `${shot.title}. Rámeček: ${ADVICE_TEXT[advice]}`,
    `guide-shot-${ex}-${shot.name}`, `data-advice="${advice}"`);
}

const exerciseOf = (shot: Shot): Exercise =>
  EXERCISES.find((ex) => GUIDES[ex].shots.includes(shot))!;

const list = (items: string[], ordered = false) => {
  const tag = ordered ? 'ol' : 'ul';
  return `<${tag} class="space-y-2 ps-5 text-base text-gray-700 ${ordered ? 'list-decimal'
    : 'list-disc'} marker:text-primary-800 dark:text-gray-300 dark:marker:text-primary-400"
    >${items.map((t) => `<li>${richText(t)}</li>`).join('')}</${tag}>`;
};

function section(title: string, body: string, id: string): string {
  return `<section class="${CARD}" data-testid="guide-${id}" aria-labelledby="h-${id}">
    <h2 id="h-${id}" class="mb-3 text-xl font-bold text-gray-900 dark:text-white">${esc(title)}
    </h2>${body}</section>`;
}

/** A moving figure of an exercise's guide, seen from the guide's angle: good form, or a fault. */
const guidePanel = (ex: Exercise, f?: Fault): Panel => ({
  figure: { motion: f ? FAULT_GUIDES[f].motion! : GUIDES[ex].motion, from: 0, to: cycleOf(ex),
    hand: null, view: GUIDES[ex].view },
  title: f ? `Chyba: ${FAULT_TEXT[f]}` : `${EXERCISE_NAME[ex]}: správně`,
  at: f ? `at-${f}` : 'at', max: ['max', f ?? 'form'],
  id: f ? `fault-figure-${f}` : 'guide-form-figure', slider: `figure-at-${f ?? 'form'}`,
  note: `${esc(f ? `Chyba: ${FAULT_TEXT[f]}` : `${EXERCISE_NAME[ex]}: správně`)}.`, brief: !!f,
  frame: INSET,
});

/** The figures of an exercise's guide: the form, then every fault the demo can show. */
const guidePanels = (ex: Exercise): Panel[] => [guidePanel(ex),
  ...faultsOf(ex).filter((f) => FAULT_GUIDES[f].motion).map((f) => guidePanel(ex, f))];

function drawPanel(p: Panel, params: URLSearchParams): string {
  return panelHtml(p, momentOf(params, p.at), params.get(p.max[0]) === p.max[1]);
}

function faultCard(ex: Exercise, f: Fault, params: URLSearchParams): string {
  const g = FAULT_GUIDES[f];
  return `<article class="flex flex-col gap-2 rounded-lg border border-gray-200 p-4
      dark:border-gray-700" data-testid="fault-${f}">
    <p class="inline-flex items-center gap-2 text-base font-semibold text-yellow-800
      dark:text-yellow-300">${icon('alert', 'h-5 w-5 shrink-0')}„${esc(FAULT_TEXT[f])}“</p>
    <p class="text-sm text-gray-700 dark:text-gray-300"><span class="font-semibold">Proč:</span>
      ${richText(g.why)}</p>
    <p class="text-sm text-gray-700 dark:text-gray-300"><span class="font-semibold">Jak to
      opravit:</span> ${richText(g.fix)}</p>
    ${g.motion ? `<div class="sm:max-w-xs">${drawPanel(guidePanel(ex, f),
      params)}</div>` : ''}
  </article>`;
}

/** Pills for the exercises: the guide shown is part of the address. */
function tabs(active: Exercise | null | 'technique'): string {
  const item = (label: string, to: string, on: boolean, id: string) => `<li><a href="${to}"
    class="glove inline-flex items-center justify-center rounded-lg px-4 text-sm font-medium
    ${on ? 'bg-primary-400 text-gray-900' : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'
      + ' dark:text-gray-300 dark:hover:bg-gray-700 dark:hover:text-white'}"
    ${on ? 'aria-current="page"' : ''} data-testid="guide-tab-${id}">${esc(label)}</a></li>`;
  return `<ul class="mb-4 flex flex-wrap gap-2" data-testid="guide-tabs">
    ${item('Přehled', '#/navody', active === null, 'all')}
    ${EXERCISES.map((ex) => item(EXERCISE_NAME[ex], href('/navody', { ex }), ex === active, ex))
      .join('')}</ul>`;
}

/**
 * The longer write-up of a guide, where it has one: what the exercise is for and the muscles
 * it works open; variations, safety and how far the reading can be trusted fold away.
 */
function writeUp(g: ExerciseGuide): string {
  const fold = (title: string, items: string[] | undefined, id: string) => (items?.length
    ? `<details class="group rounded-lg border border-gray-200 dark:border-gray-700"
        data-testid="guide-${id}">
        <summary class="glove flex cursor-pointer items-center justify-between gap-2 p-4
          text-base font-semibold text-gray-900 dark:text-white">${esc(title)}
          ${icon('chevron', 'h-5 w-5 shrink-0 transition-transform group-open:rotate-90')}
        </summary><div class="px-4 pb-4">${list(items)}</div></details>`
    : '');
  const purpose = g.purpose ? section('K čemu to je', `
      <p class="mb-3 text-base text-gray-700 dark:text-gray-300">${richText(g.purpose)}</p>
      ${g.muscles?.length ? `<p class="mb-1 text-sm font-semibold text-gray-900
        dark:text-white">Co posiluje</p>${list(g.muscles)}` : ''}`, 'purpose') : '';
  const folds = [
    fold('Jak spolehlivé je měření', g.reliability, 'reliability'),
    fold('Lehčí a těžší varianty', g.variations, 'variations'),
    fold('Bezpečnost', g.safety, 'safety'),
  ].join('');
  return purpose + (folds ? section('Podrobnosti', `<div class="flex flex-col gap-3">${folds}
    </div>`, 'details') : '');
}

function renderGuide(root: HTMLElement, g: ExerciseGuide,
  params: URLSearchParams): PanelHandle[] {
  const ex = g.exercise;
  const name = EXERCISE_NAME[ex];
  const needs = needsOf(ex).map((j) => `<span class="rounded-md bg-gray-100 px-2.5 py-0.5
    text-xs font-medium text-gray-800 dark:bg-gray-700 dark:text-gray-300"
    data-testid="guide-need" data-joint="${j}">${esc(JOINT_TEXT[j])}</span>`).join('');
  root.innerHTML = `${pageHeader(`Návod: ${name}`, [['Návody', '#/navody'], [name,
    href('/navody', { ex })]])}
    ${tabs(ex)}
    <div class="grid grid-cols-1 gap-4 lg:grid-cols-2" data-testid="guide" data-exercise="${ex}">
      ${writeUp(g)}
      ${section('Kam s kamerou', `
        <p class="mb-2 text-sm font-semibold text-gray-900 dark:text-white"
          data-testid="guide-body">${esc(BODY_TEXT[g.camera.body])},
          ${esc(FACING_TEXT[g.camera.facing])}</p>
        <p class="mb-3 text-base text-gray-700 dark:text-gray-300">${richText(g.camera.place)}</p>
        <p class="mb-1 text-sm text-gray-600 dark:text-gray-300">V záběru musí být:</p>
        <div class="mb-4 flex flex-wrap gap-2">${needs}</div>
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">${g.shots.map(shotFigure)
          .join('')}</div>`,
        'camera')}
      ${section('Správná technika', `
        <div class="mb-3 sm:max-w-sm">${drawPanel(guidePanel(ex), params)}
        </div>${list(g.form, true)}`, 'form')}
      ${section('Co aplikace hlídá', list(g.recognition), 'recognition')}
      ${section('Chyby a jak je opravit', `<div class="grid grid-cols-1 gap-3">
        ${faultsOf(ex).map((f) => faultCard(ex, f, params)).join('')}</div>`, 'faults')}
      ${section('Tipy pro překryv v obraze', list(g.ar), 'ar')}
      <section class="${CARD} flex flex-col gap-3" data-testid="guide-try">
        <h2 class="text-xl font-bold text-gray-900 dark:text-white">Vyzkoušej si to</h2>
        <a href="${href('/trenink', { mode: 'auto', src: 'camera', go: '1' })}" role="button"
          class="${BTN.primary}" data-testid="guide-start-camera">${icon('camera',
          'mr-2 h-5 w-5')}Zapnout kameru s rámečkem</a>
        <a href="${href('/trenink', { mode: 'auto', src: 'demo', demo: DEMO[ex] })}"
          role="button" class="${BTN.secondary}" data-testid="guide-demo">${icon('user',
          'mr-2 h-5 w-5')}Ukázka bez kamery</a>
        <a href="#/slovnik" class="${BTN.secondary}" data-testid="guide-glossary">${icon('book',
          'mr-2 h-5 w-5')}Techniky a chyby ve slovníku</a>
      </section>
    </div>`;
  return guidePanels(ex).map((p) => mountPanel(root, p, params));
}

function renderIndex(root: HTMLElement): void {
  const cards = EXERCISES.map((ex) => {
    const g = GUIDES[ex];
    return `<a href="${href('/navody', { ex })}" class="${CARD_LINK} group flex flex-col gap-3"
        data-testid="guide-card-${ex}" data-card>
      <img src="${figureUrl(ex)}" alt="${esc(EXERCISE_NAME[ex])}: správně" width="480"
        height="360" loading="lazy" class="block h-auto w-full rounded-lg bg-gray-950" />
      <span class="text-xs font-semibold tracking-widest text-primary-800 uppercase
        dark:text-primary-400">— ${esc(EXERCISE_TAG[ex])}</span>
      <span class="text-xl font-bold text-gray-900 dark:text-white">${esc(EXERCISE_NAME[ex])}
      </span>
      <span class="text-sm text-gray-600 dark:text-gray-300">${esc(BODY_TEXT[g.camera.body])},
        ${esc(FACING_TEXT[g.camera.facing])} · hlídá ${esc(counted('fault',
          faultsOf(ex).length))}</span>
    </a>`;
  }).join('');
  const advice = (Object.keys(ADVICE_TEXT) as Array<keyof typeof ADVICE_TEXT>).map((a) =>
    `<li data-testid="advice-${a}"><span class="font-semibold">${esc(ADVICE_TEXT[a])}</span>
      ${esc(ADVICE_HELP[a])}</li>`).join('');
  root.innerHTML = `${pageHeader('Návody', [['Návody', '#/navody']])}
    ${tabs(null)}
    <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3" data-testid="guide-list"
      >${cards}</div>
    <div class="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
      ${section('Rámeček záběru v obraze', `
        <p class="mb-3 text-base text-gray-700 dark:text-gray-300">Při tréninku s kamerou
          ukazuje překryv nad obrazem, které klouby kamera vidí, kam dosáhnou paže
          (přerušované kruhy kolem ramen) a co udělat, aby záběr seděl. Vypneš ho tlačítkem
          s terčem nad obrazem.</p>
        <ul class="space-y-2 ps-5 text-base text-gray-700 list-disc marker:text-primary-800
          dark:text-gray-300 dark:marker:text-primary-400">${advice}</ul>
        ${list(['Překryv vyzve k odstupu, když paže přesáhne obraz o víc než {REACH_SLACK} '
          + 'svého dosahu; dosah je nejméně {ARM_TO_SHOULDERS} šířky ramen.',
        'Ke kameře blíž vyzve, když ramena zabírají méně než {MIN_SHOULDERS} šířky obrazu.'])}`,
        'overlay')}
      ${section('Kamera u stolu, nebo v místnosti', `
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          ${shotFigure(GUIDES.armCircles.shots[0])}
          ${shotFigure(GUIDES.pushups.shots[0])}</div>`,
        'placement')}
    </div>
    ${techniqueIndex()}`;
}

function renderTechnique(root: HTMLElement, g: TechniqueGuide,
  params: URLSearchParams): PanelHandle {
  root.innerHTML = `${pageHeader(`Návod: ${g.name}`, [['Návody', '#/navody'], [g.name,
    guideHref(g.id)]])}
    ${tabs('technique')}`;
  return renderTechniqueGuide(root, g, params);
}

/** What each piece of advice means for the person in front of the camera. */
const ADVICE_HELP: Record<keyof typeof ADVICE_TEXT, string> = {
  nobody: '— kamera nenašla ani jedno rameno.',
  back: '— kruh dosahu paže vyjíždí z obrazu, nebo u kliků chybí hlava či kotníky.',
  closer: '— v obraze jsi tak malý, že klouby nejdou spolehlivě přečíst.',
  left: '— stojíš mimo střed obrazu; směr je tvůj, jako v zrcadle.',
  right: '— stojíš mimo střed obrazu; směr je tvůj, jako v zrcadle.',
  ok: '— všechno, co cvik potřebuje, je v záběru.',
};

/**
 * #/navody lists the guides; #/navody?ex=<exercise> shows an exercise's, #/navody?t=<id> a
 * technique's (at=<0..1> the moment its figure shows, max=<figure> the one that fills the
 * screen).
 */
export function renderGuides(root: HTMLElement, route: Route): () => void {
  const ex = route.params.get('ex') as Exercise | null;
  const technique = guideOf(route.params.get('t') ?? '');
  let figures: PanelHandle[] = [];
  if (technique) figures = [renderTechnique(root, technique, route.params)];
  else if (ex && EXERCISES.includes(ex)) figures = renderGuide(root, GUIDES[ex], route.params);
  else renderIndex(root);
  return () => figures.forEach((f) => f.dispose());
}
