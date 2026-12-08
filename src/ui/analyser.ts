// The analyser laboratory (#/analyzator): one page per exercise where the demo athlete does it
// well and then with each fault, the exercise's real analyser counts it, and its overlay is drawn
// exactly as the training draws it. Every threshold the analyser applies is a slider; moving one
// recounts the whole run at once and keeps the tuning in the address, so a tuned run is a link.
import type { Fault, Tuning } from '../analysis/coach';
import { FAULTS } from '../analysis/glossary';
import type { LabChartTheme } from '../analyser/chart';
import { frameIndex, LAB_FPS, LAB_SIZE, runLab, type LabRun } from '../analyser/run';
import {
  brokenOrders, formatKnob, readTuning, TUNABLES, tuningParams, valueOf,
} from '../analyser/tunables';
import { drawMarks, TONE_COLOR } from '../biomech/exercise/draw';
import { OVERLAYS } from '../biomech/exercise';
import { TUNING } from '../analysis/coach';
import { faultsOf, SOURCES } from '../guides/catalogue';
import { scriptFailure } from '../kernel/scripts';
import { sourceUrl } from '../landing/story';
import { drawPose } from '../vision/draw';
import { EXERCISES, type Exercise } from '../vision/types';
import type { Chart } from './charts';
import { BTN, CARD, esc, icon, pageHeader } from './dom';
import { countOf, EXERCISE_NAME, KERNEL_FAILED, PUNCH_TEXT } from './labels';
import { href, setParams, type Route } from './router';

/** How fast the run may play, relative to real time. */
export const RATES = [0.25, 0.5, 1, 2] as const;
const ACCENT = '#d9f63f';
const STEP = 1000 / LAB_FPS;

const TAB = 'inline-flex min-h-11 items-center rounded-lg px-4 text-sm font-medium '
  + 'focus:outline-none focus:ring-4 focus:ring-primary-300 dark:focus:ring-primary-800';
const TAB_ON = 'bg-primary-400 text-gray-900';
const TAB_OFF = 'bg-white text-gray-700 hover:bg-gray-100 dark:bg-gray-800 dark:text-gray-300 '
  + 'dark:hover:bg-gray-700';
/** A native slider, as the glossary's figure has it: a thumb-sized row in the accent. */
const RANGE = 'h-11 w-full cursor-pointer accent-primary-400';
const LINK = 'font-medium text-primary-800 underline underline-offset-2 hover:no-underline '
  + 'dark:text-primary-400';
/** A link that stands alone in a list: a thumb-sized row, not a word in a sentence. */
const ROW_LINK = `${LINK} inline-flex min-h-11 items-center`;

const isExercise = (x: string | null): x is Exercise => EXERCISES.includes(x as Exercise);
const faultName = (f: Fault) => FAULTS.find((x) => x.id === f)!.name;
const secs = (ms: number) => `${(ms / 1000).toFixed(1).replace('.', ',')} s`;

/** What a counted event is called: the punch's or the direction's name, else a rep. */
const countLabel = (label: string) =>
  PUNCH_TEXT[label] ?? (label === 'rep' ? 'Opakování' : label);

/** The page's tabs: one per exercise, each keeping no tuning (another analyser, other knobs). */
function tabs(ex: Exercise): string {
  return `<nav class="mb-4 flex flex-wrap gap-2" aria-label="Cvik">${EXERCISES.map((e) => `<a
    href="${href('/analyzator', { ex: e })}" class="${TAB} ${e === ex ? TAB_ON : TAB_OFF}"
    data-testid="analyser-tab-${e}" ${e === ex ? 'aria-current="page"' : ''}>${
    esc(EXERCISE_NAME[e])}</a>`).join('')}</nav>`;
}

function knobs(ex: Exercise, tuning: Partial<Tuning>): string {
  return TUNABLES[ex].map((k) => {
    const v = valueOf(tuning, k.name);
    const src = SOURCES[k.name];
    return `<div class="space-y-1" data-testid="analyser-knob-row-${k.name}">
      <div class="flex flex-wrap items-baseline justify-between gap-2">
        <label for="knob-${k.name}" class="text-sm font-medium text-gray-900 dark:text-white"
          >${esc(k.label)}</label>
        <output for="knob-${k.name}" class="digits font-mono text-sm font-semibold
          text-gray-900 dark:text-white" data-testid="analyser-knob-value-${k.name}"
          >${esc(formatKnob(k.name, v))}</output>
      </div>
      <input id="knob-${k.name}" type="range" class="${RANGE}" min="${k.min}" max="${k.max}"
        step="${k.step}" value="${v}" data-knob="${k.name}"
        data-testid="analyser-knob-${k.name}" />
      <p class="text-xs text-gray-600 dark:text-gray-400">
        <a href="${esc(`${sourceUrl(src.path)}#L${src.line}`)}" class="${LINK} font-mono"
          target="_blank" rel="noopener" data-testid="analyser-source-${k.name}">${esc(k.name)}</a>
        · v kódu ${esc(formatKnob(k.name, TUNING[k.name]))}</p>
    </div>`;
  }).join('');
}

function skeleton(ex: Exercise, tuning: Partial<Tuning>, duration: number): string {
  const { width, height } = LAB_SIZE;
  return `${pageHeader('Analyzátor cviku', [['Analyzátor', '#/analyzator']])}
  <p class="mb-4 max-w-3xl text-base text-gray-600 dark:text-gray-300">Ukázkový sportovec
    cvičí ${esc(EXERCISE_NAME[ex].toLowerCase())} správně a pak s každou chybou, kterou umí
    předvést. Počítá je skutečný analyzátor aplikace a překryv je ten, který vidíš při
    tréninku. Posuň práh a celý záznam se přepočítá; nastavení zůstává v adrese.</p>
  ${tabs(ex)}
  <div class="grid grid-cols-1 gap-4 xl:grid-cols-3">
    <div class="space-y-4 xl:col-span-2">
      <section class="${CARD}" aria-label="Záznam">
        <canvas width="${width}" height="${height}" role="img" data-testid="analyser-canvas"
          class="block aspect-[4/3] h-auto w-full rounded-lg bg-gray-950"
          aria-label="${esc(OVERLAYS[ex].help)}"></canvas>
        <div class="mt-3 flex flex-wrap items-center gap-3">
          <button type="button" class="${BTN.primary} min-h-11 px-4 py-2"
            data-testid="analyser-play" aria-pressed="false">${icon('play')}
            <span class="ms-2" data-testid="analyser-play-label">Přehrát</span></button>
          <input type="range" class="${RANGE} min-w-40 flex-1" min="0" max="${duration - STEP}"
            step="${STEP}" value="0" aria-label="Čas záznamu" data-testid="analyser-time" />
          <span class="digits w-16 text-end font-mono text-sm text-gray-700 dark:text-gray-300"
            data-testid="analyser-clock">0,0 s</span>
          <label class="sr-only" for="analyser-rate">Rychlost přehrávání</label>
          <select id="analyser-rate" data-testid="analyser-rate" class="min-h-11 rounded-lg border
            border-gray-300 bg-gray-50 p-2 text-sm text-gray-900 dark:border-gray-600
            dark:bg-gray-700 dark:text-white">${RATES.map((r) => `<option value="${r}"
            ${r === 1 ? 'selected' : ''}>${String(r).replace('.', ',')}×</option>`).join('')}
          </select>
        </div>
        <p class="mt-2 min-h-6 text-sm text-gray-700 dark:text-gray-300" role="status"
          data-testid="analyser-status"></p>
      </section>
      <section class="${CARD} flex flex-col" aria-labelledby="analyser-chart-title"
        data-frame="analyser-signal">
        <div class="mb-2 flex items-start justify-between gap-2">
          <h2 id="analyser-chart-title" class="text-lg font-semibold text-gray-900
            dark:text-white">Signál, prahy a co analyzátor napočítal</h2>
          <button type="button" class="glove inline-flex shrink-0 items-center justify-center
            rounded-lg text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-700"
            aria-pressed="false" aria-label="Zvětšit graf (Esc vrátí)"
            data-testid="max-analyser-signal">${icon('expand', 'h-5 w-5')}</button>
        </div>
        <p class="mb-2 text-sm text-gray-600 dark:text-gray-400">Klepnutím do grafu skočíš na
          ten okamžik. Zbarvené úseky jsou chyby, čárkované čáry prahy.</p>
        <div class="min-h-72 w-full flex-1" data-testid="analyser-chart" role="img"
          aria-label="Signál analyzátoru v čase s prahy a značkami započítaných opakování a
          chyb"></div>
      </section>
    </div>
    <div class="space-y-4">
      <section class="${CARD}" aria-labelledby="analyser-result-title">
        <h2 id="analyser-result-title" class="mb-3 text-lg font-semibold text-gray-900
          dark:text-white">Výsledek</h2>
        <div data-testid="analyser-result"></div>
      </section>
      <section class="${CARD}" aria-labelledby="analyser-knobs-title">
        <div class="mb-3 flex items-center justify-between gap-2">
          <h2 id="analyser-knobs-title" class="text-lg font-semibold text-gray-900
            dark:text-white">Prahy</h2>
          <button type="button" class="${BTN.ghost} min-h-11" data-testid="analyser-reset"
            >Výchozí</button>
        </div>
        <div class="hidden mb-3 rounded-lg bg-orange-50 p-3 text-sm text-orange-800
          dark:bg-gray-900 dark:text-orange-300" role="alert" data-testid="analyser-order"></div>
        <div class="space-y-4" data-testid="analyser-knobs">${knobs(ex, tuning)}</div>
      </section>
      <section class="${CARD}" aria-labelledby="analyser-events-title">
        <h2 id="analyser-events-title" class="mb-2 text-lg font-semibold text-gray-900
          dark:text-white">Události</h2>
        <ol class="max-h-80 space-y-1 overflow-y-auto" data-testid="analyser-events"></ol>
      </section>
      <section class="${CARD}" aria-labelledby="analyser-links-title">
        <h2 id="analyser-links-title" class="mb-2 text-lg font-semibold text-gray-900
          dark:text-white">Souvisí</h2>
        <ul class="text-sm">
          <li><a class="${ROW_LINK}" data-testid="analyser-guide"
            href="${href('/navody', { ex })}">Návod: ${esc(EXERCISE_NAME[ex])}</a></li>
          <li><a class="${ROW_LINK}" data-testid="analyser-train"
            href="${href('/trenink', { mode: 'single', ex })}">Trénovat před kamerou</a></li>
          ${faultsOf(ex).map((f) => `<li><a class="${ROW_LINK}" data-testid="analyser-term-${f}"
            href="${href('/slovnik', { term: f })}">Slovník: ${esc(faultName(f))}</a></li>`)
            .join('')}
        </ul>
      </section>
    </div>
  </div>`;
}

/** The run's result against the analyser as the code has it. */
function result(run: LabRun, base: LabRun): string {
  const faults = Object.keys({ ...base.faults, ...run.faults }) as Fault[];
  const diff = run.count - base.count;
  return `<p class="flex items-baseline gap-3"><span class="digits text-4xl font-black
      text-gray-900 dark:text-white" data-testid="analyser-count">${run.count}</span>
    <span class="text-sm text-gray-600 dark:text-gray-400">${esc(countOf(run.exercise,
      run.count).replace(/^\d+ /, ''))}</span></p>
    <p class="mt-1 text-sm text-gray-600 dark:text-gray-400" data-testid="analyser-base">
      S prahy z kódu: <span class="digits font-semibold" data-testid="analyser-base-count"
      >${base.count}</span>${diff ? ` <span class="font-semibold ${diff > 0
      ? 'text-cyan-700 dark:text-cyan-400' : 'text-orange-700 dark:text-orange-400'}">(${
      diff > 0 ? '+' : ''}${diff})</span>` : ''}</p>
    ${faults.length ? `<ul class="mt-3 space-y-1 text-sm">${faults.map((f) => `<li
      class="flex justify-between gap-2" data-testid="analyser-fault-${f}"><a class="${ROW_LINK}"
      href="${href('/slovnik', { term: f })}">${esc(faultName(f))}</a><span class="digits
      font-mono">${run.faults[f] ?? 0} <span class="text-gray-500 dark:text-gray-400">/ ${
      base.faults[f] ?? 0}</span></span></li>`).join('')}</ul>` : ''}`;
}

function eventsList(run: LabRun): string {
  if (!run.events.length) {
    return '<li class="text-sm text-gray-600 dark:text-gray-400">Nic nenapočítáno.</li>';
  }
  return run.events.map((e) => `<li><button type="button" data-seek="${e.t}"
    data-testid="analyser-event" data-kind="${e.kind}" class="flex min-h-11 w-full items-center
    justify-between gap-2 rounded-lg px-2 text-start text-sm hover:bg-gray-100
    dark:hover:bg-gray-700"><span class="${e.kind === 'fault'
    ? 'text-red-700 dark:text-red-400' : 'text-gray-900 dark:text-white'}">${esc(
    e.kind === 'fault' ? faultName(e.label as Fault) : countLabel(e.label))}</span>
    <span class="digits font-mono text-gray-600 dark:text-gray-400">${secs(e.t)}</span>
    </button></li>`).join('');
}

export function renderAnalyser(root: HTMLElement, route: Route): () => void {
  if (scriptFailure()) {
    // Nothing recounts without the kernel's scripts (ADR 0012): say so, draw nothing made up.
    root.innerHTML = `${pageHeader('Analyzátor cviku', [['Analyzátor', '#/analyzator']])}
      <div class="rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-800
        dark:border-red-800 dark:bg-gray-800 dark:text-red-400" role="alert"
        data-testid="kernel-failed"><p class="font-semibold">${esc(KERNEL_FAILED.title)}</p>
        <p class="mt-1">${esc(KERNEL_FAILED.text)}</p></div>`;
    return () => {};
  }
  const raw = route.params.get('ex');
  const ex: Exercise = isExercise(raw) ? raw : EXERCISES[0];
  let tuning = readTuning(ex, route.params);
  const base = runLab(ex);
  let run = Object.keys(tuning).length ? runLab(ex, tuning) : base;
  const start = Number(route.params.get('t'));
  let t = Number.isFinite(start) ? Math.min(Math.max(0, start), run.duration - STEP) : 0;
  let rate = 1;
  let playing = false;
  let raf = 0;
  let last = 0;
  let chart: Chart | null = null;
  let theme: LabChartTheme | null = null;
  let gone = false;
  let labOption: typeof import('../analyser/chart').labOption | null = null;

  root.innerHTML = skeleton(ex, tuning, run.duration);
  const $ = <T extends HTMLElement>(id: string) =>
    root.querySelector<T>(`[data-testid="${id}"]`)!;
  const canvas = $<HTMLCanvasElement>('analyser-canvas');
  const ctx = canvas.getContext('2d');
  const time = $<HTMLInputElement>('analyser-time');
  const clock = $('analyser-clock');
  const status = $('analyser-status');
  const play = $<HTMLButtonElement>('analyser-play');
  const order = $('analyser-order');

  function draw(): void {
    const f = run.frames[frameIndex(run, t)];
    if (ctx) {
      drawPose(ctx, f.frame, { width: LAB_SIZE.width, height: LAB_SIZE.height, mirror: false,
        accent: ACCENT });
      drawMarks(ctx, f.marks, LAB_SIZE.width, 1);
    }
    time.value = String(t);
    clock.textContent = secs(t);
    status.textContent = f.status;
    root.dataset.t = String(Math.round(t));
    root.dataset.value = f.value === null ? '' : String(Math.round(f.value));
    root.dataset.tone = f.tone;
    chart?.live({ series: [{ id: 'signal', markLine: (labOption!(run, theme!, t)
      .series as Array<{ markLine: unknown }>)[0].markLine }] });
  }

  function paintChart(): void {
    if (chart && labOption && theme) chart.set(labOption(run, theme, t));
  }

  function recount(): void {
    run = Object.keys(tuning).length ? runLab(ex, tuning) : base;
    $('analyser-result').innerHTML = result(run, base);
    $('analyser-events').innerHTML = eventsList(run);
    const broken = brokenOrders(tuning);
    order.classList.toggle('hidden', broken.length === 0);
    order.textContent = broken.length ? `Prahy ztratily pořadí: ${broken.map((o) =>
      o.join(' < ')).join(', ')}. Analyzátor pak některé fáze nerozliší.` : '';
    root.dataset.count = String(run.count);
    root.dataset.base = String(base.count);
    paintChart();
    draw();
  }

  function seek(ms: number, keep = true): void {
    t = Math.min(Math.max(0, ms), run.duration - STEP);
    draw();
    if (keep) setParams({ t: t ? String(Math.round(t)) : null });
  }

  function setPlaying(on: boolean): void {
    playing = on;
    play.setAttribute('aria-pressed', String(on));
    play.innerHTML = `${icon(on ? 'pause' : 'play')}<span class="ms-2"
      data-testid="analyser-play-label">${on ? 'Pozastavit' : 'Přehrát'}</span>`;
    cancelAnimationFrame(raf);
    if (on) {
      last = performance.now();
      raf = requestAnimationFrame(tick);
    } else {
      setParams({ t: t ? String(Math.round(t)) : null });
    }
  }

  function tick(now: number): void {
    if (gone || !playing) return;
    t = (t + (now - last) * rate) % (run.duration - STEP);
    last = now;
    draw();
    raf = requestAnimationFrame(tick);
  }

  play.addEventListener('click', () => setPlaying(!playing));
  time.addEventListener('input', () => seek(Number(time.value), false));
  time.addEventListener('change', () => seek(Number(time.value)));
  $<HTMLSelectElement>('analyser-rate').addEventListener('change', (e) => {
    rate = Number((e.target as HTMLSelectElement).value);
  });
  $('analyser-events').addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-seek]');
    if (b) seek(Number(b.dataset.seek));
  });
  // On the knobs, never on the root: the root outlives the view, and a listener left on it would
  // go on recounting the exercise the visitor has left.
  $('analyser-knobs').addEventListener('input', (e) => {
    const el = e.target as HTMLInputElement;
    const name = el.dataset.knob as keyof Tuning;
    tuning = { ...tuning, [name]: Number(el.value) };
    if (tuning[name] === TUNING[name]) delete tuning[name];
    $(`analyser-knob-value-${name}`).textContent = formatKnob(name, Number(el.value));
    recount();
  });
  // The address once the slider is let go, not at every step of a drag (Safari limits them).
  $('analyser-knobs').addEventListener('change', () => setParams(tuningParams(ex, tuning)));
  $('analyser-reset').addEventListener('click', () => {
    tuning = {};
    for (const k of TUNABLES[ex]) {
      $<HTMLInputElement>(`analyser-knob-${k.name}`).value = String(TUNING[k.name]);
      $(`analyser-knob-value-${k.name}`).textContent = formatKnob(k.name, TUNING[k.name]);
    }
    setParams(tuningParams(ex, tuning));
    recount();
  });

  // Maximised, the chart fills the viewport; the address keeps it (?max=1), Escape restores it.
  const frame = root.querySelector<HTMLElement>('[data-frame="analyser-signal"]')!;
  const maxBtn = $<HTMLButtonElement>('max-analyser-signal');
  const isMax = () => frame.classList.contains('viz-max');
  function maximise(on: boolean): void {
    frame.classList.toggle('viz-max', on);
    maxBtn.setAttribute('aria-pressed', String(on));
    setParams({ max: on ? '1' : null });
  }
  const onKey = (ev: KeyboardEvent) => {
    if (ev.key !== 'Escape' || !isMax()) return;
    maximise(false);
    maxBtn.focus();
  };
  maxBtn.addEventListener('click', () => maximise(!isMax()));
  document.addEventListener('keydown', onKey);
  if (route.params.get('max') === '1') maximise(true);

  let readTheme = () => {};
  const onTheme = () => {
    readTheme();
    paintChart();
  };
  window.addEventListener('dark-mode', onTheme);

  // ECharts is large: the chart loads after the page is drawn, as the history's does.
  void Promise.all([import('./charts'), import('../analyser/chart')]).then(([c, l]) => {
    if (gone) return;
    readTheme = () => {
      const tk = c.themeTokens();
      theme = { ink: tk.ink, muted: tk.muted, grid: tk.grid, accent: tk.accent,
        bad: TONE_COLOR.bad, tone: TONE_COLOR };
    };
    readTheme();
    labOption = l.labOption;
    chart = c.ecInit($('analyser-chart'));
    chart?.chart.getZr().on('click', (e: { offsetX: number; offsetY: number }) => {
      const [x] = chart!.chart.convertFromPixel({ seriesIndex: 0 }, [e.offsetX, e.offsetY]);
      if (Number.isFinite(x)) seek(x * 1000);
    });
    paintChart();
    root.dataset.chart = chart ? 'ready' : 'none';
  });

  recount();
  return () => {
    gone = true;
    cancelAnimationFrame(raf);
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('dark-mode', onTheme);
    chart?.dispose();
    for (const k of ['t', 'value', 'tone', 'count', 'base', 'chart']) delete root.dataset[k];
  };
}
