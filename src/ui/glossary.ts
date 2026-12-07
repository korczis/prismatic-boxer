import * as armCircles from '../analysis/armCircles';
import * as coach from '../analysis/coach';
import * as defence from '../analysis/defence';
import * as footwork from '../analysis/footwork';
import {
  entryById, GLOSSARY, GROUP_NAME, type GlossaryEntry, type GlossaryGroup,
} from '../analysis/glossary';
import * as grading from '../analysis/grading';
import * as pushups from '../analysis/pushups';
import * as quality from '../analysis/quality';
import * as shadowbox from '../analysis/shadowbox';
import * as squats from '../analysis/squats';
import * as stance from '../analysis/stance';
import { guideOf } from '../guides/techniques';
import * as framing from '../vision/framing';
import { sourceUrl } from '../landing/story';
import { BTN, CARD, esc, icon, INPUT, onAction, pageHeader } from './dom';
import { explainer } from './explain';
import { FIGURE_AT, figureSvg } from './figure';
import { glossaryExplanation } from './glossary-explain';
import { matches } from './format';
import { href, setParams, type Route } from './router';

/** Every exported number of the analysers by name: the glossary shows the value it runs with. */
export const CONSTANTS: Record<string, number> = Object.fromEntries(
  [armCircles, coach, defence, footwork, grading, pushups, quality, shadowbox, squats, stance,
    framing]
    .flatMap((m) => Object.entries(m))
    .filter(([k, v]) => /^[A-Z][A-Z_]+$/.test(k) && typeof v === 'number') as Array<
      [string, number]>,
);

const GROUPS = Object.keys(GROUP_NAME) as GlossaryGroup[];

/** Entries matching a search (name, English term, text, id; case and accents ignored). */
export function search(q: string, group: GlossaryGroup | null): GlossaryEntry[] {
  return GLOSSARY.filter((e) => (!group || e.group === group)
    && matches(q, `${e.name} ${e.en ?? ''} ${e.text} ${e.id}`));
}

/** The address of a document of the repository, its heading anchor kept. */
export const docUrl = (path: string): string => {
  const [file, anchor] = path.split('#');
  return `${sourceUrl(file)}${anchor ? `#${anchor}` : ''}`;
};

const badge = (text: string, tone: 'gray' | 'yellow' | 'lime', id = ''): string => {
  const c = {
    gray: 'bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-300',
    yellow: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-300',
    lime: 'bg-primary-100 text-primary-900 dark:bg-primary-400 dark:text-gray-900',
  }[tone];
  return `<span class="rounded-md px-2.5 py-0.5 text-xs font-medium ${c}"${id
    ? ` data-testid="${id}"` : ''}>${esc(text)}</span>`;
};

const termHref = (id: string, group: GlossaryGroup | null): string =>
  `#/slovnik?term=${encodeURIComponent(id)}${group ? `&group=${group}` : ''}`;

function card(e: GlossaryEntry, active: boolean, group: GlossaryGroup | null): string {
  return `<li id="term-${esc(e.id)}"><a href="${termHref(e.id, group)}"
    data-testid="glossary-entry" data-term="${esc(e.id)}" ${active ? 'aria-current="true"' : ''}
    class="block min-h-11 rounded-lg border p-3 hover:bg-gray-100 dark:hover:bg-gray-700 ${active
      ? 'border-primary-400 bg-primary-50 dark:border-primary-400 dark:bg-gray-700'
      : 'border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800'}">
    <span class="flex flex-wrap items-center gap-2">
      <span class="text-base font-semibold text-gray-900 dark:text-white">${esc(e.name)}</span>
      ${e.reliability === 'experimental' ? badge('experimentální', 'yellow') : ''}
    </span>
    ${e.en ? `<span class="block text-xs text-gray-500 dark:text-gray-400">${esc(e.en)}</span>`
      : ''}
    <span class="mt-1 block text-sm text-gray-600 dark:text-gray-300">${esc(e.text)}</span>
  </a></li>`;
}

/** One entry in full: figure, signal, limits, thresholds and links. */
export function detail(e: GlossaryEntry, at: number, max: boolean): string {
  const rows = e.constants.map((c) => `<tr class="border-b border-gray-200 dark:border-gray-700">
      <th scope="row" class="py-2 pr-3 text-left font-mono text-xs font-medium text-gray-900
        dark:text-white">${esc(c)}</th>
      <td class="digits py-2 text-right text-sm" data-testid="constant-value"
        data-constant="${esc(c)}">${esc(CONSTANTS[c] ?? '—')}</td></tr>`).join('');
  const guide = guideOf(e.id) ? `<a href="${esc(href('/navody', { t: e.id }))}"
    data-testid="term-guide" class="${BTN.primary} mt-4 w-full sm:w-auto">${icon('book',
    'mr-2 h-5 w-5')}Návod: jak na to, chyby, cvičení</a>` : '';
  const links = [
    `<a href="${esc(sourceUrl(e.source))}" target="_blank" rel="noopener"
      data-testid="term-source" class="${BTN.ghost} min-h-11">${icon('chevron', 'mr-1 h-4 w-4')
      }${esc(e.source.replace(/^src\//, ''))}</a>`,
    ...e.docs.map((d) => `<a href="${esc(docUrl(d))}" target="_blank" rel="noopener"
      data-testid="term-doc" class="${BTN.ghost} min-h-11">${icon('chevron', 'mr-1 h-4 w-4')
      }${esc(d.replace(/^docs\//, '').replace('#', ' § '))}</a>`),
  ].join('');
  const related = e.related.map((id) => entryById(id)).filter(Boolean).map((r) =>
    `<a href="${termHref(r!.id, null)}" data-testid="term-related" data-term="${esc(r!.id)}"
      class="inline-flex min-h-11 items-center rounded-full border border-gray-300 px-3 text-sm
        text-gray-900 hover:bg-gray-100 dark:border-gray-600 dark:text-white
        dark:hover:bg-gray-700">${esc(r!.name)}</a>`).join('');
  const figure = e.figure ? `
    <figure data-bind="figure-wrap" data-testid="figure-wrap" data-max="${max}" class="${max
      ? 'fixed inset-0 z-[80] flex flex-col bg-white p-4 dark:bg-gray-900'
      : 'mt-4 rounded-lg border border-gray-200 p-3 dark:border-gray-700'}">
      <div data-bind="figure" data-testid="figure" class="mx-auto w-full max-w-sm flex-1
        text-gray-900 dark:text-white ${max ? 'max-w-3xl' : ''} [&>svg]:h-auto [&>svg]:w-full">
        ${figureSvg(e.figure, { at, title: e.name })}</div>
      <figcaption class="mt-2 text-xs text-gray-500 dark:text-gray-400">Syntetický sportovec
        z <code>src/demo/synth.ts</code>, cvik <code>${esc(e.figure.motion)}</code>: kostra
        v čase, šedě celý pohyb, zeleně dráha ${e.figure.hand ? 'zápěstí' : 'hlavy'}.</figcaption>
      <div class="mt-2 flex items-center gap-2">
        <button type="button" data-action="play" data-testid="figure-play" aria-pressed="false"
          class="glove inline-flex items-center justify-center rounded-lg border
            border-gray-300 text-gray-900 hover:bg-gray-100 dark:border-gray-600 dark:text-white
            dark:hover:bg-gray-700" aria-label="Přehrát pohyb">${icon('play', 'h-6 w-6')}</button>
        <label for="figure-at" class="sr-only">Okamžik pohybu</label>
        <input id="figure-at" type="range" min="0" max="100" step="1" value="${Math.round(
          at * 100)}" data-testid="figure-at" class="h-11 w-full cursor-pointer
          accent-primary-400" />
        <button type="button" data-action="max" data-testid="figure-max" aria-pressed="${max}"
          class="glove inline-flex items-center justify-center rounded-lg border
            border-gray-300 text-gray-900 hover:bg-gray-100 dark:border-gray-600 dark:text-white
            dark:hover:bg-gray-700" aria-label="${max ? 'Zmenšit (Esc)'
            : 'Na celou obrazovku'}">${icon(max ? 'close' : 'expand', 'h-6 w-6')}</button>
      </div>
    </figure>` : '';
  return `<article class="${CARD}" data-testid="term-detail" data-term="${esc(e.id)}"
    aria-labelledby="term-title">
    <div class="flex flex-wrap items-center gap-2">
      ${badge(GROUP_NAME[e.group], 'gray')}
      ${e.reliability ? badge(e.reliability === 'experimental' ? 'experimentální' : 'spolehlivé',
        e.reliability === 'experimental' ? 'yellow' : 'lime', 'term-reliability') : ''}
    </div>
    <h2 id="term-title" class="mt-2 text-xl font-bold text-gray-900 sm:text-2xl
      dark:text-white">${esc(e.name)}</h2>
    ${e.en ? `<p class="text-sm text-gray-500 dark:text-gray-400">${esc(e.en)}</p>` : ''}
    <p class="mt-3 text-base text-gray-700 dark:text-gray-300">${esc(e.text)}</p>
    ${guide}
    ${figure}
    ${e.signal ? `<h3 class="mt-4 text-sm font-semibold text-gray-900 dark:text-white">Jak to
      aplikace pozná</h3><p class="mt-1 text-sm text-gray-600 dark:text-gray-300"
      data-testid="term-signal">${esc(e.signal)}</p>` : ''}
    ${e.limits ? `<div class="mt-3 rounded-lg bg-yellow-50 p-3 text-sm text-yellow-800
      dark:bg-gray-900 dark:text-yellow-300" role="note" data-testid="term-limits">
      <span class="font-semibold">Co nerozliší:</span> ${esc(e.limits)}</div>` : ''}
    ${rows ? `<div class="mt-4 overflow-x-auto"><table class="w-full text-sm text-gray-500
      dark:text-gray-400" data-testid="term-constants"><caption class="sr-only">Prahy, se
      kterými rozpoznávání běží</caption><thead class="text-xs uppercase"><tr>
      <th scope="col" class="py-2 text-left">Práh</th>
      <th scope="col" class="py-2 text-right">Hodnota</th></tr></thead>
      <tbody>${rows}</tbody></table></div>` : ''}
    <div class="mt-4 flex flex-wrap gap-1">${links}</div>
    ${related ? `<h3 class="mt-4 text-sm font-semibold text-gray-900 dark:text-white">Souvisí
      </h3><div class="mt-2 flex flex-wrap gap-2">${related}</div>` : ''}
  </article>`;
}

export function renderGlossary(root: HTMLElement, route: Route): () => void {
  const p = route.params;
  const groupParam = p.get('group') as GlossaryGroup | null;
  const group = groupParam && GROUPS.includes(groupParam) ? groupParam : null;
  let q = p.get('q') ?? '';
  const term = entryById(p.get('term') ?? '') ?? null;
  let at = Math.min(1, Math.max(0, Number(p.get('t') ?? FIGURE_AT) || 0));
  let max = p.get('max') === '1' && Boolean(term?.figure);
  let playing = false;
  let frame = 0;
  let disposed = false;

  const pills = [null, ...GROUPS].map((g) => {
    const on = g === group;
    const n = GLOSSARY.filter((e) => !g || e.group === g).length;
    return `<a href="#/slovnik${g ? `?group=${g}` : ''}" data-testid="group-${g ?? 'all'}"
      ${on ? 'aria-current="page"' : ''} class="inline-flex min-h-11 items-center rounded-full
      border px-4 text-sm font-medium ${on
        ? 'border-primary-400 bg-primary-400 text-gray-900'
        : 'border-gray-300 text-gray-900 hover:bg-gray-100 dark:border-gray-600 dark:text-white '
          + 'dark:hover:bg-gray-700'}">${esc(g ? GROUP_NAME[g] : 'Vše')}
      <span class="ms-2 text-xs opacity-75">${n}</span></a>`;
  }).join('');

  root.innerHTML = `${pageHeader('Slovník', [['Slovník', '#/slovnik']])}
    <p class="mb-4 max-w-2xl text-sm text-gray-600 dark:text-gray-300">Každá technika, chyba,
      měření a známka, kterou aplikace pozná nebo počítá. Názvy, prahy i obrázky se berou přímo
      z kódu rozpoznávání, takže slovník vždy říká, s čím aplikace opravdu běží. Jak cvik
      provést, ukazují <a href="#/navody" data-testid="glossary-guides" class="font-medium
      text-primary-800 underline dark:text-primary-400">návody</a>.</p>
    ${term ? '' : explainer(glossaryExplanation(Object.keys(CONSTANTS).length))}
    <form role="search" class="mb-3" data-testid="glossary-form">
      <label for="glossary-q" class="sr-only">Hledat ve slovníku</label>
      <div class="relative">
        <div class="pointer-events-none absolute inset-y-0 start-0 flex items-center ps-3
          text-gray-500 dark:text-gray-400">${icon('target', 'h-4 w-4')}</div>
        <input id="glossary-q" type="search" data-testid="glossary-search" value="${esc(q)}"
          placeholder="Hledat: hák, kryt, známka…" autocomplete="off"
          class="${INPUT} min-h-11 ps-10" />
      </div>
    </form>
    <nav aria-label="Skupiny slovníku" class="mb-4 flex flex-wrap gap-2">${pills}</nav>
    <div class="grid grid-cols-1 gap-4 lg:grid-cols-5">
      ${term ? `<div class="lg:order-2 lg:col-span-3">${detail(term, at, max)}</div>` : ''}
      <div class="${term ? 'lg:order-1 lg:col-span-2' : 'lg:col-span-5'}">
        <p class="mb-2 text-sm text-gray-500 dark:text-gray-400" data-testid="glossary-count"
          aria-live="polite"></p>
        <ul class="grid grid-cols-1 gap-2 ${term ? '' : 'sm:grid-cols-2 xl:grid-cols-3'}"
          data-testid="glossary-list"></ul>
      </div>
    </div>`;

  const list = root.querySelector<HTMLElement>('[data-testid="glossary-list"]')!;
  const count = root.querySelector<HTMLElement>('[data-testid="glossary-count"]')!;
  const paintList = () => {
    const found = search(q, group);
    count.textContent = `${found.length} z ${GLOSSARY.length} hesel`;
    list.innerHTML = found.length
      ? found.map((e) => card(e, e.id === term?.id, group)).join('')
      : `<li class="text-sm text-gray-500 dark:text-gray-400" data-testid="glossary-empty">
          Nic takového ve slovníku není.</li>`;
  };
  paintList();
  const input = root.querySelector<HTMLInputElement>('[data-testid="glossary-search"]')!;
  input.addEventListener('input', () => {
    q = input.value;
    setParams({ q: q || null });
    paintList();
  });
  if (term && !p.get('q')) {
    root.querySelector('[data-testid="term-detail"]')?.scrollIntoView({ block: 'start' });
  }

  const figure = () => root.querySelector<HTMLElement>('[data-bind="figure"]');
  const slider = () => root.querySelector<HTMLInputElement>('[data-testid="figure-at"]');
  const draw = () => {
    if (!term?.figure) return;
    figure()!.innerHTML = figureSvg(term.figure, { at, title: term.name });
    slider()!.value = String(Math.round(at * 100));
  };
  const bindSlider = () => slider()?.addEventListener('input', () => {
    at = Number(slider()!.value) / 100;
    stop();
    draw();
    setParams({ t: at.toFixed(2) });
  });
  bindSlider();
  root.querySelector('form')!.addEventListener('submit', (ev) => ev.preventDefault());

  const playButton = () => root.querySelector<HTMLElement>('[data-testid="figure-play"]');
  function stop() {
    playing = false;
    cancelAnimationFrame(frame);
    playButton()?.setAttribute('aria-pressed', 'false');
  }
  function play() {
    if (!term?.figure) return;
    playing = true;
    playButton()?.setAttribute('aria-pressed', 'true');
    // The window plays at a third of its real speed: a jab takes 0.3 s, too fast to follow.
    const span = 3 * (term.figure.to - term.figure.from);
    const t0 = performance.now() - at * span;
    const step = (now: number) => {
      if (!playing || disposed) return;
      at = ((now - t0) % span) / span;
      draw();
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  }

  const setMax = (on: boolean) => {
    max = on;
    setParams({ max: on ? '1' : null });
    const wrap = root.querySelector<HTMLElement>('[data-bind="figure-wrap"]');
    if (!wrap || !term) return;
    const was = playing;
    stop();
    wrap.outerHTML = new DOMParser().parseFromString(detail(term, at, max), 'text/html')
      .querySelector('[data-bind="figure-wrap"]')!.outerHTML;
    bindSlider();
    // The old drawing left the page: watch the new one, or its absence would stop the movement.
    observer?.disconnect();
    observer?.observe(figure()!);
    root.querySelector<HTMLElement>('[data-testid="figure-max"]')?.focus();
    if (was) play();
  };
  const onKey = (ev: KeyboardEvent) => {
    if (ev.key === 'Escape' && max) setMax(false);
  };
  document.addEventListener('keydown', onKey);

  // Off screen the figure stands still; it starts by itself only for those who allow motion.
  const observer = typeof IntersectionObserver === 'function' && figure()
    ? new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting && playing) stop();
    })
    : null;
  if (observer) observer.observe(figure()!);
  if (term?.figure && !p.has('t') && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    play();
  }

  const unbind = onAction(root, {
    play: () => (playing ? stop() : play()),
    max: () => setMax(!max),
  });
  return () => {
    disposed = true;
    stop();
    unbind();
    observer?.disconnect();
    document.removeEventListener('keydown', onKey);
  };
}
