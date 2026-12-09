import { exerciseOfDemo } from '../analyser/run';
import { TECHNIQUES } from '../analysis/techniques';
import { PROGRAMMES } from '../demo/synth';
import { DemoSource } from '../vision/demo';
import { loadPrefs, massOf } from '../biomech/prefs';
import { format, GROUP_NOTES, METRICS, type Metric } from '../biomech/metrics';
import { ecInit, themeTokens, type Chart, type EChartsOption } from '../ui/charts';
import { BTN, esc, PANEL, pageHeader } from '../ui/dom';
import { EXERCISE_NAME, GROUP_TITLE } from '../ui/labels';
import { readTrace } from '../replay/trace';
import { href, parse, setParams, type Route } from '../ui/router';
import { jointSpeed, type Track } from './clip';
import { estimateNote, failNote, groupsOf } from './common';
import { mountSkeleton } from './index';
import { availableLayers, defaultLayers, readoutMetrics } from './registry';
import { cameraText, specFromAttributes, type SkeletonSpec } from './spec';
import type { SkeletonView, ViewInfo } from './view';
import { placeXrButton } from './xr-button';

/**
 * The 3D laboratory (#/laborator): one skeleton at full size with every control, the layers
 * explained, a live chart of the clip on the same timeline (a click on the chart seeks the
 * skeleton, the skeleton's time moves the chart's cursor), the values of the shown layers in a
 * table, and the whole state in the address. Maximised it fills the window; Escape returns.
 */

/** The metrics a colour scale can show: every one drawn at joints. */
export const COLOUR_METRICS: readonly Metric[] = METRICS.filter((m) => m.joints.length > 0
  && m.source === 'kernel' && m.unit !== '');

/** The colour scale's choices, value and Czech label: none, speed, then each metric. */
export const colourChoices = (): Array<[string, string]> => [['', 'Nebarvit'],
  ['speed', 'Rychlost každého kloubu'], ...COLOUR_METRICS.map((m): [string, string] =>
    [m.id, `${m.label} (${m.unit})`])];

/** The spec of the laboratory's address. */
export function labSpec(params: URLSearchParams): { spec: SkeletonSpec; errors: string[] } {
  const r = specFromAttributes((n) => params.get(n));
  r.spec.controls = 'full';
  r.spec.layers ??= defaultLayers('lab');
  return r;
}

/**
 * The chart under the skeleton: the speed of each joint the metric table charts as speed (the
 * wrists), and the joint-colouring metric when one is chosen, over the clip; hits as marks; the
 * view's time as a cursor.
 */
export function timelineOption(track: Track, colorBy: string | null, t: number,
  tokens = { ink: '#e5e7eb', muted: '#9ca3af', grid: '#374151', accent: '#d9f63f',
    palette: ['#22d3ee', '#f97316', '#a78bfa', '#34d399'] }): EChartsOption {
  const speedJoints = [...new Set(METRICS.filter((m) => m.chart === 'speed')
    .flatMap((m) => m.joints.slice(0, m.sided ? 2 : m.joints.length)))];
  const x0 = track.start;
  const series: Array<Record<string, unknown>> = speedJoints.map((j, k) => ({
    name: `${j === 15 ? 'levé' : j === 16 ? 'pravé' : `kloub ${j}`} zápěstí (m/s)`,
    type: 'line', showSymbol: false, smooth: true, color: tokens.palette[k % 4],
    data: track.samples.map((s, i) => [Math.round(s.t - x0),
      +jointSpeed(track.samples[Math.max(0, i - 1)], s, j).toFixed(2)]),
  }));
  const m = colorBy ? METRICS.find((x) => x.id === colorBy) : undefined;
  // An estimate says so wherever its unit stands.
  const unit = m && (m.estimate ? `≈ ${m.unit}` : m.unit);
  if (m) {
    for (let side = 0; side < (m.sided ? 2 : 1); side++) {
      series.push({
        name: `${m.label}${m.sided ? (side ? ' P' : ' L') : ''} (${unit})`, type: 'line',
        showSymbol: false, yAxisIndex: 1, color: tokens.palette[(2 + side) % 4],
        data: track.samples.map((s) => [Math.round(s.t - x0), track.value(m, s, side)]),
      });
    }
  }
  series[0] = {
    ...series[0],
    markLine: { symbol: 'none', silent: true, animation: false,
      lineStyle: { color: tokens.accent, width: 2 }, label: { show: false },
      data: [{ xAxis: Math.round(t) }] },
    markPoint: { symbol: 'pin', symbolSize: 36, itemStyle: { color: '#f97316' },
      data: track.events.map((e) => ({ coord: [Math.round(e.t - x0), 0], value: e.kind === 'hit' ? 'zásah' : 'kryt',
        name: `≈${Math.round(e.force)} N (${estimateNote(track)})` })) },
  };
  return {
    grid: { left: 44, right: m ? 52 : 16, top: 36, bottom: 40 },
    legend: { top: 0, textStyle: { color: tokens.ink, fontSize: 14 } },
    tooltip: { trigger: 'axis', valueFormatter: (v: unknown) => String(v ?? '–') },
    xAxis: { type: 'value', name: 'ms', min: 0, max: Math.round(track.duration),
      axisLabel: { color: tokens.muted }, splitLine: { lineStyle: { color: tokens.grid } } },
    yAxis: [
      { type: 'value', name: 'm/s', axisLabel: { color: tokens.muted },
        splitLine: { lineStyle: { color: tokens.grid } } },
      ...(m ? [{ type: 'value', name: unit, axisLabel: { color: tokens.muted },
        splitLine: { show: false } }] : []),
    ],
    series,
  };
}

/** The table of values at the view's time: each metric of the shown layers, left and right. */
export function readoutRows(track: Track, ms: number, layers: readonly string[]): string {
  const s = track.samples[track.index(track.start + ms)];
  const rows = readoutMetrics(layers);
  if (!s || !rows.length) {
    return '<tr><td colspan="3" class="px-3 py-2">Zapni vrstvu s veličinami (úhly, těžiště, '
      + 'rovnováhu, sílu, řetězec).</td></tr>';
  }
  return rows.map((m) => {
    const cell = (side: number) => esc(format(m, track.value(m, s, side)));
    return `<tr class="border-t border-gray-200 dark:border-gray-700"><th scope="row"
      class="px-3 py-2 text-left font-medium text-gray-900 dark:text-white">${esc(m.label)}
      <span class="text-gray-500 dark:text-gray-400">${esc(m.symbol)}</span></th>
      <td class="px-3 py-2 digits">${cell(0)}</td><td class="px-3 py-2 digits">${m.sided
        ? cell(1) : ''}</td></tr>`;
  }).join('');
}

/** The metric groups the laboratory's layers draw from, with what each assumes and its limits. */
const NOTES = (['motion', 'joint', 'punch', 'body', 'energy'] as const).map((g) => GROUP_NOTES[g]);

const SELECT = 'glove block w-full rounded-lg border border-gray-300 bg-gray-50 p-2.5 text-sm '
  + 'text-gray-900 focus:border-primary-500 focus:ring-primary-500 dark:border-gray-600 '
  + 'dark:bg-gray-700 dark:text-white';
const LABEL = 'mb-2 block text-sm font-medium text-gray-900 dark:text-white';
const DETAILS = `${PANEL} mt-3`;
const SUMMARY = 'flex min-h-11 cursor-pointer items-center text-base font-semibold '
  + 'text-gray-900 dark:text-white';
const PROSE = 'mt-2 space-y-2 text-sm text-gray-700 dark:text-gray-300';
const LINK = 'font-medium text-primary-800 underline dark:text-primary-400';

/** Leaves only `keep` (the maximised frame, the page's heading) reachable by focus and by a
 *  screen reader; returns the undo. */
function isolate(keep: readonly Element[]): () => void {
  const off: HTMLElement[] = [];
  const walk = (n: Element) => {
    for (const c of n.children) {
      if (keep.includes(c)) continue;
      if (keep.some((k) => c.contains(k))) walk(c);
      else if (c instanceof HTMLElement && !c.inert) off.push(c);
    }
  };
  walk(document.body);
  for (const c of off) c.inert = true;
  return () => {
    for (const c of off) c.inert = false;
  };
}

/** How long the address waits for the last of a run of changes (ms). Safari refuses more than
 *  100 address changes in 10 s, and a scrub makes hundreds. */
export const ADDRESS_MS = 300;

/** The address, written after a run of changes and only when it would differ: an idle or playing
 *  laboratory writes nothing. A change never lands on another page's address. */
function addressWriter(): { set(changes: Record<string, string | null>): void; stop(): void } {
  let pending: Record<string, string | null> = {};
  let timer: ReturnType<typeof setTimeout> | undefined;
  const differs = () => {
    const now = parse();
    return now.path === '/laborator'
      && Object.entries(pending).some(([k, v]) => now.params.get(k) !== v);
  };
  return {
    set(changes) {
      const was = JSON.stringify(pending);
      Object.assign(pending, changes);
      if (JSON.stringify(pending) === was || !differs()) return;
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (differs()) setParams(pending);
        pending = {};
      }, ADDRESS_MS);
    },
    stop: () => clearTimeout(timer),
  };
}

export function renderLab(root: HTMLElement, route: Route): () => void {
  const params = route.params;
  const { spec, errors } = labSpec(params);
  if (!spec.technique && !spec.sequence?.length && !spec.trace) spec.technique = 'jab';
  let layers = [...spec.layers!];
  let colorBy = spec.style?.colorBy ?? null;
  let max = params.get('max') === '1';
  let view: SkeletonView | null = null;
  let chart: Chart | null = null;
  /** The newest mount; an older one that finishes late is thrown away. */
  let gen = 0;
  /** The page was left: nothing that arrives after an async gap is put on it. */
  let disposed = false;
  const address = addressWriter();
  let lastInfo: ViewInfo | null = null;
  /** The address's moment, for the first view only: a technique chosen later starts at 0. */
  let startAt = params.has('t') ? Number(params.get('t')) : Number.NaN;
  /** `?src=demo`: the demo athlete live, through the same source the training view uses. */
  let live = params.get('src') === 'demo';
  const programme = params.get('demo') ?? 'shadowbox';
  /** The analyser of what plays: the demo's exercise, else boxing (techniques, recordings). */
  const analyserHref = () => href('/analyzator', { ex: exerciseOfDemo(live ? programme : '') });
  /** What to read about what plays: the demo's exercise guide, else the technique's term. */
  const about = (technique = spec.technique) => {
    if (live) {
      const ex = exerciseOfDemo(programme);
      return { href: href('/navody', { ex }), text: `návod: ${EXERCISE_NAME[ex]}` };
    }
    return technique
      ? { href: href('/slovnik', { term: technique }), text: 'slovník: tato technika' }
      : { href: href('/slovnik', { group: 'technique' }), text: 'slovník technik' };
  };
  let source: DemoSource | null = null;

  const named = !live && !!spec.technique;
  const techOption = (t: (typeof TECHNIQUES)[number]) => `<option value="${esc(t.id)}" ${
    named && t.id === spec.technique ? 'selected' : ''}>${esc(t.name)} · ${esc(t.en)}</option>`;
  // Nothing is chosen while an exercise, a sequence or a recording plays.
  const techOptions = `<option value="" disabled hidden ${named ? '' : 'selected'}>Vyber
    techniku</option>${groupsOf().map((g) => `<optgroup label="${esc(GROUP_TITLE[g])}">${
      TECHNIQUES.filter((t) => t.group === g).map(techOption).join('')}</optgroup>`).join('')}`;
  const colourOptions = colourChoices().map(([v, l]) => `<option value="${esc(v)}" ${
    v === (colorBy ?? '') ? 'selected' : ''}>${esc(l)}</option>`).join('');
  const layerBoxes = availableLayers().map((l) => `<li><label class="flex min-h-11 items-start
      gap-3 py-1"><input type="checkbox" class="mt-1 h-5 w-5 rounded border-gray-300
      text-primary-600 focus:ring-primary-500 dark:border-gray-600 dark:bg-gray-700"
      data-layer="${l.id}" data-testid="lab-layer-${l.id}" ${layers.includes(l.id) ? 'checked'
      : ''} /><span><span class="block text-sm font-semibold text-gray-900 dark:text-white">${esc(
      l.label)}</span><span class="block text-sm text-gray-600 dark:text-gray-400">${esc(
      l.explain)}</span></span></label></li>`).join('');

  root.innerHTML = `${pageHeader('3D laboratoř', [['3D laboratoř', '#/laborator']])}
    <div class="grid grid-cols-1 gap-4 lg:grid-cols-3">
      <div class="lg:col-span-2" data-testid="lab-frame">
        <div class="sticky top-0 z-10 mb-2 flex justify-end bg-gray-900" data-testid="lab-bar"
          hidden><button type="button" class="glove inline-flex items-center justify-center
          rounded-lg bg-primary-400 px-5 text-base font-semibold text-gray-900
          hover:bg-primary-300 focus:ring-4 focus:ring-primary-200 focus:outline-none"
          data-testid="lab-close">Zmenšit</button></div>
        <div class="h-[60vh] min-h-80" data-testid="lab-stage"><p class="text-sm text-gray-700
          dark:text-gray-300" data-testid="lab-loading">Načítám 3D kostru…</p></div>
        <div class="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div><label class="${LABEL}" for="lab-technique">Technika</label>
            <select id="lab-technique" class="${SELECT}" data-testid="lab-technique">${techOptions}
            </select></div>
          <div><label class="${LABEL}" for="lab-colour">Barva kloubů podle</label>
            <select id="lab-colour" class="${SELECT}" data-testid="lab-colour">${colourOptions}
            </select></div>
          <div><label class="${LABEL}" for="lab-trace">Vlastní záznam (.json)</label>
            <input id="lab-trace" type="file" accept=".json,application/json" class="${SELECT}"
              data-testid="lab-trace" /></div>
          <div class="flex items-end"><button type="button" class="glove inline-flex w-full
            items-center justify-center rounded-lg bg-primary-400 px-5 text-base font-semibold
            text-gray-900 hover:bg-primary-300 focus:ring-4 focus:ring-primary-200
            focus:outline-none" data-testid="lab-max">Maximalizovat</button></div>
          <div class="flex items-end empty:hidden" data-bind="xr"></div>
        </div>
        <p class="mt-2 text-sm text-red-700 dark:text-red-400" data-testid="lab-errors"
          role="status">${
          errors.length ? esc(`Adresa obsahuje, co laboratoř nezná: ${errors.join('; ')}`) : ''}</p>
        <div class="${PANEL} mt-3">
          <h2 class="text-base font-semibold text-gray-900 dark:text-white">Časová osa</h2>
          <p class="text-sm text-gray-600 dark:text-gray-400">Rychlost zápěstí (m/s) v čase;
            oranžové značky jsou zásahy, svislá čára je okamžik na kostře. Klepnutí do grafu na
            něj kostru přesune.</p>
          <div class="mt-2 h-56 w-full" data-testid="lab-chart" data-chart="lab-timeline"
            role="img" aria-label="Rychlost zápěstí v čase se zásahy"></div>
        </div>
      </div>
      <div class="space-y-3">
        <fieldset class="${PANEL}"><legend class="sr-only">Vrstvy</legend>
          <h2 class="text-base font-semibold text-gray-900 dark:text-white">Vrstvy</h2>
          <ul data-testid="lab-layers">${layerBoxes}</ul></fieldset>
        <div class="${PANEL}">
          <h2 class="text-base font-semibold text-gray-900 dark:text-white">Hodnoty v tomto
            okamžiku</h2>
          <p class="mt-1 text-sm text-gray-600 dark:text-gray-400" data-testid="lab-estimate"></p>
          <table class="mt-2 w-full text-sm text-gray-700 dark:text-gray-300"
            data-testid="lab-readouts"><caption class="sr-only">Veličiny zapnutých vrstev v
            okamžiku na kostře, levá a pravá strana</caption>
            <thead><tr><th scope="col" class="px-3 py-2 text-left">Veličina</th>
              <th scope="col" class="px-3 py-2 text-left">L</th>
              <th scope="col" class="px-3 py-2 text-left">P</th></tr></thead>
            <tbody></tbody></table>
        </div>
      </div>
    </div>
    <p class="mt-4 mb-3 max-w-3xl text-base text-gray-700 dark:text-gray-300">Technika jako
      průhledná kostra, kterou můžeš otáčet, zpomalit a krokovat, s vrstvami biomechaniky a grafem na stejné
      časové ose. Pro trenéry, sportovce i zvědavce, kteří chtějí vidět, co se v úderu děje.</p>
    <details class="${PANEL}" data-testid="lab-howto">
      <summary class="${SUMMARY}">Jak laboratoř ovládat</summary>
      <ol class="${PROSE} list-decimal ps-5">
        <li>Vyber techniku. Kostra ji přehrává ve smyčce; rychlost změníš pod obrazem (0,1× až 2×).</li>
        <li>Táhni prstem do strany nebo myší pro otočení; tah nahoru a dolů posouvá stránku.
          Přiblížíš dvěma prsty, kolečkem se stisknutým Ctrl, nebo kolečkem po klepnutí do obrazu.
          Na klávesnici: šipky otáčejí, plus a minus přibližují, mezerník zastaví, Home vrátí na
          začátek.</li>
        <li>Posuvník nebo klepnutí do grafu přesune čas; graf ukazuje rychlost zápěstí a zásahy.</li>
        <li>Vrstvy zapínej vpravo (na telefonu pod obrazem); každá má vysvětlení.</li>
        <li>Celá obrazovka: tlačítko Maximalizovat, zpět tlačítkem Zmenšit nebo klávesou Escape.
          Adresa stránky drží
          všechno nastavení, takže ji můžeš poslat dál.</li>
      </ol>
    </details>
    <details class="${DETAILS}" data-testid="lab-method">
      <summary class="${SUMMARY}">Jak se to měří</summary>
      <div class="${PROSE}">
        <p>Každý snímek prochází stejným biomechanickým jádrem jako trénink s kamerou (úhly,
          rychlosti, těžiště, energie segmentů podle de Levy). Vrstvy čtou jeho výstup a jednu
          tabulku veličin, takže nová veličina se tu objeví sama.</p>
        ${NOTES.map((g) => `<p><strong>${esc(g.title)}:</strong> ${esc(g.assumes)}</p>`)
          .join('')}
      </div>
    </details>
    <details class="${DETAILS}" data-testid="lab-limits">
      <summary class="${SUMMARY}">Meze měření</summary>
      <div class="${PROSE}">${NOTES.map((g) => `<p><strong>${esc(g.title)}:</strong> ${esc(
        g.limits)}</p>`).join('')}
        <p>Z jedné kamery je hloubka nejslabší osa: co jde přímo ke kameře, je kratší a pomalejší,
          než bylo.</p></div>
    </details>
    <details class="${DETAILS}" data-testid="lab-mistakes">
      <summary class="${SUMMARY}">Časté chyby</summary>
      <ul class="${PROSE} list-disc ps-5">
        <li>Hodnoty v tabulce jsou pomlčky: zapni vrstvu s veličinami, nebo posuň čas na úder;
          síla úderu platí jen pro box.</li>
        <li>Kostra zmizela z obrazu: Home vrátí čas, pohled vrátíš volbou Ze tří čtvrtin.</li>
        <li>Vlastní záznam se nenačte: musí to být boxer.trace/v1 z přehrávacího nástroje
          (scripts/replay.mjs), ne video.</li>
      </ul>
    </details>
    <p class="mt-3 text-sm text-gray-700 dark:text-gray-300">Dál:
      <a class="${LINK}" href="${href('/galerie', {})}">3D galerie</a>,
      <a class="${LINK}" href="${href('/laborator', { src: 'demo', demo: 'shadowbox' })}"
        data-testid="lab-live">živý shadowboxing ukázkového sportovce</a>,
      <a class="${LINK}" href="${about().href}" data-testid="lab-glossary">${about().text}</a>,
      <a class="${LINK}" href="${analyserHref()}" data-testid="lab-analyser">analyzátor a jeho
        prahy</a>,
      <a class="${LINK}" href="#/navody">návody</a>,
      <a class="${LINK}" href="#/trenink?mode=auto&src=demo">trénink s ukázkou</a>.</p>`;

  const q = <T extends HTMLElement>(id: string) => root.querySelector<T>(`[data-testid="${id}"]`)!;
  const frame = q('lab-frame');
  const maxBtn = q<HTMLButtonElement>('lab-max');
  const tbody = q('lab-readouts').querySelector('tbody')!;
  const chartBox = q('lab-chart');

  let release = () => {};
  const applyMax = () => {
    frame.classList.toggle('fixed', max);
    frame.classList.toggle('inset-0', max);
    frame.classList.toggle('z-[60]', max);
    frame.classList.toggle('overflow-y-auto', max);
    frame.classList.toggle('bg-gray-900', max);
    frame.classList.toggle('p-2', max);
    q('lab-stage').classList.toggle('h-[60vh]', !max);
    q('lab-stage').classList.toggle('h-[80dvh]', max);
    q('lab-bar').hidden = !max;
    maxBtn.hidden = max;
    frame.dataset.max = String(max);
    if (max) {
      release = isolate([frame, root.querySelector('h1')!]);
      q('lab-close').focus();
    }
  };
  const setMax = (on: boolean) => {
    max = on;
    release();
    applyMax();
    if (!on) maxBtn.focus();
    address.set({ max: on ? '1' : null });
  };
  maxBtn.addEventListener('click', () => setMax(true));
  q('lab-close').addEventListener('click', () => setMax(false));
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && max) setMax(false);
  };
  document.addEventListener('keydown', onKey);
  applyMax();

  function paintChart(i: ViewInfo): void {
    if (!view) return;
    chart ??= ecInit(chartBox);
    if (!chart) return;
    const opt = timelineOption(view.track, colorBy, i.time, themeTokens());
    if (live && lastInfo) chart.live(opt);
    else if (!lastInfo || lastInfo.duration !== i.duration) chart.set(opt);
    else chart.live({ series: [{ markLine: (opt.series as Array<Record<string, unknown>>)[0]
      .markLine }] });
  }

  function onChange(i: ViewInfo): void {
    tbody.innerHTML = readoutRows(view!.track, i.time, i.layers);
    paintChart(i);
    lastInfo = i;
    address.set({ t: i.state === 'paused' ? String(Math.round(i.time)) : null,
      camera: i.preset ?? cameraText(i.camera), speed: i.speed === 1 ? null : String(i.speed) });
  }

  async function mount(s: SkeletonSpec): Promise<void> {
    const mine = ++gen;
    view?.dispose();
    view = null;
    chart?.dispose();
    chart = null;
    lastInfo = null;
    source?.stop();
    source = null;
    const stage = q('lab-stage');
    try {
      const v = await mountSkeleton(stage, { ...s, layers, style: { ...s.style,
        colorBy: colorBy ?? undefined } }, { live, synthetic: live,
        massKg: massOf(loadPrefs()) });
      if (mine !== gen) {
        v.dispose();
        return;
      }
      // Everything but the new skeleton goes; the skeleton itself never leaves the page.
      for (const old of [...stage.children]) if (old !== v.root) old.remove();
      view = v;
    } catch (e) {
      if (mine === gen) stage.replaceChildren(failNote(e));
      return;
    }
    const v = view;
    q('lab-estimate').textContent = `≈ je odhad, ne měření: ${estimateNote(v.track)}. Hmotnost
      změníš v nastavení.`;
    if (params.get('mirror') === '1') v.setMirror(true);
    if (live) {
      source = new DemoSource(Object.hasOwn(PROGRAMMES, programme) ? PROGRAMMES[programme]
        : PROGRAMMES.shadowbox);
      void source.start((f, _v, t, raw) => v.push(f, t, raw));
    }
    if (Number.isFinite(startAt)) v.seek(startAt);
    startAt = Number.NaN;
    v.onChange(onChange);
    onChange(v.info());
  }
  const first = mount(spec);
  // In VR where the browser has it and the view draws with WebGL; its code loads with the click
  // (src/viz3d/xr-button.ts). Asked once the first view is up, and placed only if the page is
  // still here by then.
  void placeXrButton(first.then(() => import('./view'))
    .then(({ xrButton }) => xrButton(() => view, `${BTN.secondary} w-full`)), () => !disposed,
  (b) => root.querySelector('[data-bind="xr"]')!.append(b));

  /** Plays something else: a chosen technique or a recording ends whatever played before it. */
  function play(what: Pick<SkeletonSpec, 'technique' | 'trace'>): Promise<void> {
    live = false;
    startAt = Number.NaN;
    q<HTMLAnchorElement>('lab-analyser').href = analyserHref();
    address.set({ technique: what.technique ?? null, sequence: null, trace: null, t: null,
      src: null, demo: null });
    const read = about(what.technique ?? '');
    q<HTMLAnchorElement>('lab-glossary').href = read.href;
    q('lab-glossary').textContent = read.text;
    q<HTMLSelectElement>('lab-technique').value = what.technique ?? '';
    return mount({ ...spec, technique: undefined, sequence: undefined, trace: undefined, ...what });
  }

  const onChartClick = (e: MouseEvent) => {
    if (!view || !chart) return;
    const [x] = chart.chart.convertFromPixel({ gridIndex: 0 }, [e.offsetX, e.offsetY]);
    if (Number.isFinite(x)) view.seek(x);
  };
  chartBox.addEventListener('click', onChartClick);

  q<HTMLSelectElement>('lab-technique').addEventListener('change', (e) => {
    void play({ technique: (e.target as HTMLSelectElement).value });
  });
  q<HTMLSelectElement>('lab-colour').addEventListener('change', (e) => {
    colorBy = (e.target as HTMLSelectElement).value || null;
    address.set({ 'color-by': colorBy });
    view?.setStyle({ ...spec.style, colorBy: colorBy ?? undefined });
    lastInfo = null;
    if (view) onChange(view.info());
  });
  q<HTMLInputElement>('lab-trace').addEventListener('change', async (e) => {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;
    try {
      const trace = readTrace(JSON.parse(await file.text()));
      q('lab-errors').textContent = '';
      await play({ trace });
    } catch (err) {
      q('lab-errors').textContent = `Záznam se nepodařilo přečíst: ${(err as Error).message}`;
    }
  });
  q('lab-layers').addEventListener('change', (e) => {
    const box = e.target as HTMLInputElement;
    const id = box.dataset.layer!;
    layers = box.checked ? [...layers, id] : layers.filter((l) => l !== id);
    view?.setLayers(layers);
    address.set({ layers: layers.join(',') });
    if (view) onChange(view.info());
  });

  return () => {
    disposed = true;
    gen++;
    address.stop();
    release();
    source?.stop();
    document.removeEventListener('keydown', onKey);
    chartBox.removeEventListener('click', onChartClick);
    view?.dispose();
    chart?.dispose();
  };
}
