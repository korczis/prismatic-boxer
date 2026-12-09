import type { Fault } from '../analysis/coach';
import { entryById, FAULTS, termOf } from '../analysis/glossary';
import { GRADES, SCORE_PARTS } from '../analysis/grading';
import { SCORE_MAX_LATENCY, SCORE_MIN_FPS } from '../analysis/quality';
import type { Metric } from '../biomech/metrics';
import {
  compare, hypotheticalText, isHypothetical, LABELS, relativeOnly, VERSUS, VERSUS_PREVIOUS,
} from '../biomech/evidence';
import { format as formatMetric, PUNCH_BIAS, PUNCH_ERROR } from '../biomech/metrics';
import { FAULT_GUIDES, faultsOf } from '../guides/catalogue';
import { localized, t } from '../i18n/t';
import {
  analysisMetric, ANALYSIS_METRICS, bests, biomechMetrics, drillSessions, faultFrequency,
  FLAT_PER_WEEK, goalInsight, gradeDistribution, punchMix, select, stateParams, trend,
  trendInsights, TREND_MIN_POINTS, weeklyLoad, parseState, rowsOf,
  type AnalysisState, type Drill, type Point, type Row, type Tally,
} from '../store/analyses';
import { replayOf } from '../store/demo';
import { demoJournalAsync } from '../store/demo-client';
import { JOURNAL_KEY } from '../store/journal';
import type { Session } from '../store/types';
import { EXERCISES, type Exercise } from '../vision/types';
import { journal } from './adapters';
import { ecInit, themeTokens, type Chart, type EChartsOption } from './charts';
import { $, BTN, CARD, esc, icon, INPUT, LABEL, onAction, pageHeader } from './dom';
import { dayOf, duration, longDate, parseDay, shortDate, timeOf } from './format';
import { counted, EXERCISE_NAME, PUNCH_TEXT, SOURCE_TEXT } from './labels';
import { href, setParams, type Route } from './router';
import { toast } from './stores';
import { maxButton, maximisable } from './viz-frame';

/**
 * The analyses page (#/analyza): the person's own journal, or the demo athlete's, turned into
 * trends, the punch mix, grades, faults, weekly load, personal bests and biomechanics. Every
 * filter, chosen measure and drill-down lives in the address; every chart maximises and has a
 * table beside it; every name leads to its glossary entry or guide.
 */

const NUM = new Map<number, Intl.NumberFormat>();
function num(v: number, digits = 0): string {
  if (!NUM.has(digits)) {
    NUM.set(digits, new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: digits }));
  }
  return NUM.get(digits)!.format(v);
}

const exName = (ex: Exercise): string => EXERCISE_NAME[ex] ?? ex;
const punchName = (k: string): string => PUNCH_TEXT[k] ?? termOf(k)?.name ?? k;
const faultName = (id: string): string => FAULTS.find((f) => f.id === id)?.name ?? id;
const gradeName = (g: string): string => {
  const x = GRADES.find((y) => String(y.grade) === g)!;
  return `${x.grade} · ${x.name}`;
};
const dateText = (day: string): string => shortDate(parseDay(day));

/** An inline link that is also a thumb-sized target. */
const link = (url: string, text: string, attrs = ''): string => `<a href="${esc(url)}"
  class="inline-flex min-h-11 min-w-11 items-center font-medium text-primary-800 underline
  decoration-dotted underline-offset-4 dark:text-primary-400" ${attrs}>${esc(text)}</a>`;

/** A link when there is a page to go to, plain text when there is none. */
const maybeLink = (url: string | null, text: string, attrs = ''): string =>
  (url ? link(url, text, attrs) : esc(text));

const PRESSES = ['pointerdown', 'pointerup', 'pointercancel'] as const;
const isDate = (el: HTMLInputElement) => el.name === 'from' || el.name === 'to';

/** One control's own key: many share a testid (a drill button per row), none share all of
 *  testid, kind, key, metric and exercise. */
function focusKey(el: Element | null): string | null {
  if (!(el instanceof HTMLElement) || !el.dataset.testid) return null;
  const d = el.dataset;
  return [d.testid, d.kind, d.key, d.metric, d.ex].join('|');
}

/** The chart frames of the page, in the order they are drawn; charts.ts REGISTRY names them. */
/** How the demo journal streams in: steps and the time between them (ms). */
const STREAM_STEPS = 8;
const STREAM_MS = 120;

const FRAMES = ['trend', 'weekly', 'punches', 'grades', 'faults', 'biomech'] as const;
type FrameId = (typeof FRAMES)[number];

export function renderAnalyses(root: HTMLElement, route: Route): () => void {
  const today = new Date();
  let state: AnalysisState = parseState(route.params);
  let own = journal.list();
  let demo: Session[] | null = null;
  const goal = journal.goal.daysPerWeek;
  const charts: Chart[] = [];
  let current: Model | null = null;
  // The demo journal is computed in workers (issue #117); null until it is here.
  const data = () => (state.demo ? demo : own);
  let asked = false;
  let gone = false;

  root.innerHTML = `${pageHeader('Analýzy', [['Analýzy', '#/analyza']])}
    ${intro()}
    <div data-testid="analyses-body"></div>
    ${guide()}`;
  const body = $('[data-testid="analyses-body"]', root);

  const update = (changes: Partial<AnalysisState>) => {
    const drillKey = (d: Drill | null | undefined) => (d ? `${d.kind}:${d.key}` : '');
    const drillMoved = 'drill' in changes && drillKey(changes.drill) !== drillKey(state.drill);
    state = { ...state, ...changes };
    setParams(stateParams(state));
    paint(drillMoved);
  };

  // A date left for another control is in the state and the address at once, and on screen
  // once that control has its focus or its click: a repaint before would remove it.
  let stale = false;
  let pressed = false;
  let painting = false;
  let repaint = 0;
  const repaintSoon = () => {
    clearTimeout(repaint);
    if (stale && !pressed) repaint = window.setTimeout(() => paint(), 0);
  };

  /**
   * Draws the body for the state. Focus stays on the control that had it (found again by its
   * own key, not by a testid many share) and open explanations stay open; only a new drill moves
   * focus and the view, to the drill's heading.
   */
  const paint = (drillMoved = false) => {
    clearTimeout(repaint);
    stale = false;
    const focused = focusKey(document.activeElement);
    const open = [...body.querySelectorAll<HTMLElement>('details[open]')]
      .map((d) => d.dataset.testid);
    charts.splice(0).forEach((c) => c.dispose());
    const sessions = data();
    if (!sessions) {
      current = null;
      body.innerHTML = computingCard();
      root.dataset.charts = '0';
      if (!asked) {
        asked = true;
        void demoJournalAsync(today).then((j) => {
          demo = j;
          if (!gone && state.demo) paint(!!state.drill);
        });
      }
      return;
    }
    if (!sessions.length) {
      current = null;
      body.innerHTML = emptyCard();
      root.dataset.charts = '0';
      return;
    }
    const sel = select(state, sessions, today);
    const view = model(state, sel, goal, today);
    current = view;
    root.dataset.charts = '0';
    painting = true;
    body.innerHTML = page(state, view, sel.range);
    painting = false;
    for (const d of body.querySelectorAll<HTMLDetailsElement>('details[data-testid]')) {
      if (open.includes(d.dataset.testid)) d.open = true;
    }
    const heading = body.querySelector<HTMLElement>('[data-testid="drill-heading"]');
    if (drillMoved && heading) {
      heading.focus({ preventScroll: true });
      heading.scrollIntoView({ block: 'start' });
    } else if (focused) {
      [...body.querySelectorAll<HTMLElement>('[data-testid]')]
        .find((e) => focusKey(e) === focused)?.focus({ preventScroll: true });
    }
    drawLater(view);
  };

  let timers: number[] = [];
  const drawLater = (view: Model) => {
    timers.forEach(clearTimeout);
    // Charts initialise once the page has laid out (not on rAF, which hidden tabs hold back).
    timers = [
      window.setTimeout(() => draw(view), 30),
      window.setTimeout(() => charts.forEach((c) => c.chart.resize()), 300),
    ];
  };

  const drill = (d: Drill) => update({ drill: d });

  const draw = (view: Model) => {
    charts.splice(0).forEach((c) => c.dispose());
    const t = themeTokens();
    for (const id of FRAMES) {
      const el = root.querySelector<HTMLElement>(`[data-chart="an-${id}"]`);
      if (!el) continue;
      const c = ecInit(el);
      // untested: ecInit refuses only a hidden box, and the page shows every frame it draws
      if (!c) continue;
      c.set(OPTIONS[id](view, t));
      // A click anywhere in the plot picks the nearest mark: a bar's whole band, the training
      // closest in time; a finger never has to hit a dot.
      c.chart.getZr().on('click', (ev) => {
        const px = [ev.offsetX, ev.offsetY];
        if (!c.chart.containPixel('grid', px)) return;
        const d = CLICK[id](view, c.chart.convertFromPixel('grid', px) as number[]);
        if (d) drill(d);
      });
      charts.push(c);
    }
    root.dataset.charts = String(charts.length);
    if (streaming) stream(view);
  };

  /**
   * The demo journal streams in: the charts and tiles grow training by training, oldest first,
   * as a live journal would (off under reduced motion), then the page settles on the whole.
   */
  let streaming = false;
  const stream = (view: Model) => {
    streaming = false;
    const all = [...view.sessions].reverse();
    root.dataset.streaming = 'true';
    for (let i = 1; i <= STREAM_STEPS; i++) {
      timers.push(window.setTimeout(() => {
        const part = all.slice(0, Math.ceil((all.length * i) / STREAM_STEPS));
        const sel = select(state, part, today);
        const step = model(state, { ...sel, range: { from: view.weeks[0].week,
          to: sel.range.to } }, goal, today);
        const t = themeTokens();
        charts.forEach((c) => c.live(OPTIONS[c.chart.getDom().dataset.chart!.slice(3) as
          FrameId](step, t)));
        root.querySelector('[data-testid="kpi-trainings"] [data-value]')!.textContent =
          String(step.sessions.length);
        if (i === STREAM_STEPS) root.dataset.streaming = 'false';
      }, (i - 1) * STREAM_MS));
    }
  };

  const unbind = onAction(root, {
    'demo-on': () => {
      streaming = !matchMedia('(prefers-reduced-motion: reduce)').matches;
      update({ demo: true, drill: null });
    },
    'demo-off': () => update({ demo: false, drill: null }),
    'demo-save': () => {
      let added = 0;
      for (const s of demo ?? []) {
        const { hash: _hash, ...record } = s;
        if (journal.save(record).status === 'saved') added++;
      }
      own = journal.list();
      toast(`Uloženo do deníku: ${counted('training', added)} z ukázky.`);
      update({ demo: false, drill: null });
    },
    reset: () => update({ ex: null, from: null, to: null, drill: null }),
    'drill-close': () => update({ drill: null }),
    metric: (el) => {
      update({ metric: el.dataset.metric! });
      root.querySelector('[data-frame="trend"]')!.scrollIntoView();
    },
    'focus-trend': (el) => {
      update({ ex: el.dataset.ex as Exercise, metric: el.dataset.metric!, drill: null });
      root.querySelector('[data-frame="trend"]')!.scrollIntoView();
    },
    drill: (el) => drill({ kind: el.dataset.kind as Drill['kind'], key: el.dataset.key! }),
  });

  const onChange = (ev: Event) => {
    const el = ev.target as HTMLInputElement | HTMLSelectElement;
    const v = el.value || null;
    if (el.name === 'ex') update({ ex: v as Exercise | null, drill: null });
    else if (el.name === 'metric') update({ metric: el.value });
    else if (el.name === 'bio') update({ bio: v });
  };
  root.addEventListener('change', onChange);

  // A date applies when it is left or confirmed: Chromium fires `change` on every digit, and a
  // repaint then would replace the field under the keyboard. Enter also pins the date shown.
  const onDateKey = (ev: KeyboardEvent) => {
    pressed = false;
    const el = ev.target as HTMLInputElement;
    if (ev.key === 'Enter' && isDate(el)) update({ [el.name]: el.value || null, drill: null });
  };
  const onDateLeft = (ev: FocusEvent) => {
    const el = ev.target as HTMLInputElement;
    // A repaint removes the focused field, which fires this too: that is not leaving it.
    if (painting || !isDate(el) || el.value === el.defaultValue) return;
    state = { ...state, [el.name]: el.value || null, drill: null };
    setParams(stateParams(state));
    stale = true;
    repaintSoon();
  };
  const onPress = (ev: PointerEvent) => {
    pressed = ev.type === 'pointerdown';
    repaintSoon();
  };
  root.addEventListener('keydown', onDateKey);
  root.addEventListener('focusout', onDateLeft);
  for (const type of PRESSES) document.addEventListener(type, onPress, true);

  const unframe = maximisable(root);
  // The theme switch redraws the charts of the model on screen.
  const onTheme = () => {
    if (current) draw(current);
  };
  window.addEventListener('dark-mode', onTheme);
  // A training saved in another tab (or an import there) shows up here at once.
  const onStorage = (ev: StorageEvent) => {
    if (ev.key !== JOURNAL_KEY) return;
    own = journal.list();
    if (!state.demo) paint();
  };
  window.addEventListener('storage', onStorage);
  paint(!!state.drill);

  return () => {
    gone = true;
    timers.forEach(clearTimeout);
    unbind();
    root.removeEventListener('change', onChange);
    clearTimeout(repaint);
    root.removeEventListener('keydown', onDateKey);
    root.removeEventListener('focusout', onDateLeft);
    for (const type of PRESSES) document.removeEventListener(type, onPress, true);
    unframe();
    window.removeEventListener('dark-mode', onTheme);
    window.removeEventListener('storage', onStorage);
    charts.forEach((c) => c.dispose());
  };
}

/** Everything the page shows for one state, computed once. */
interface Model {
  state: AnalysisState;
  rows: Row[];
  /** Every exercise's rows in the range: a week and the goal are about any training. */
  allRows: Row[];
  sessions: Session[];
  metric: ReturnType<typeof analysisMetric>;
  trend: ReturnType<typeof trend>;
  weeks: ReturnType<typeof weeklyLoad>;
  goal: number;
  punches: Tally[];
  grades: Tally[];
  faults: Tally[];
  bio: Metric[];
  bioMetric: Metric | null;
  bioTrend: ReturnType<typeof trend>;
  /** The stored readings, as the journal keeps them. */
  bioRaw: ReturnType<typeof trend>;
  /** Whether they carry nothing as numbers (src/biomech/evidence.ts): then the trend is only
   *  faster, the same or slower than the person's own average, and no unit is shown. */
  bioRelative: boolean;
}

/** A comparison as a point on the relative chart. */
const STEP = { above: 1, same: 0, below: -1 } as const;

/** Each stored reading as above, at or below the average of every reading shown. */
function relativeTrend(m: Metric, raw: ReturnType<typeof trend>): ReturnType<typeof trend> {
  const all = raw.flatMap((s) => s.points.map((p) => p.value));
  const mean = all.reduce((a, b) => a + b, 0) / Math.max(1, all.length);
  return raw.map((s) => ({ ...s, points: s.points.map((p) => ({
    ...p, value: STEP[compare(m, p.value, mean)] })) }));
}

/** Every stored reading, oldest first, with how it compares with the average and with the
 *  training before it. */
function relativeRows(m: Metric, raw: ReturnType<typeof trend>) {
  const all = raw.flatMap((s) => s.points.map((p) => ({ ...p, exercise: s.exercise })))
    .sort((a, b) => a.day.localeCompare(b.day));
  const mean = all.reduce((a, b) => a + b.value, 0) / Math.max(1, all.length);
  return all.map((p, i) => ({ ...p, average: VERSUS[compare(m, p.value, mean)],
    previous: i ? VERSUS_PREVIOUS[compare(m, p.value, all[i - 1].value)] : null }));
}

function model(state: AnalysisState, sel: ReturnType<typeof select>, goal: number,
  today: Date): Model {
  const { rows, sessions, range } = sel;
  const metric = analysisMetric(state.metric);
  const bio = biomechMetrics(rows);
  const bioMetric = bio.find((m) => m.id === state.bio) ?? bio[0] ?? null;
  const bioRaw = bioMetric ? trend(rows, (r) => r.biomech[bioMetric.id] ?? null) : [];
  const bioRelative = relativeOnly(bioMetric);
  return {
    state,
    rows,
    allRows: rowsOf(sel.all),
    sessions,
    metric,
    trend: trend(rows, metric.read),
    weeks: weeklyLoad(sel.all, goal, range.from, range.to, dayOf(today)),
    goal,
    punches: punchMix(rows),
    grades: gradeDistribution(rows),
    faults: faultFrequency(rows),
    bio,
    bioMetric,
    bioTrend: bioRelative ? relativeTrend(bioMetric!, bioRaw) : bioRaw,
    bioRaw,
    bioRelative,
  };
}

type Tokens = ReturnType<typeof themeTokens>;

const axisText = (t: Tokens) => ({ color: t.muted });
const grid = { left: 44, right: 16, top: 40, bottom: 40, containLabel: false };

function lineOption(series: Model['trend'], t: Tokens, unit: string, digits: number,
  label = ''): EChartsOption {
  return {
    color: t.palette,
    tooltip: {
      trigger: 'item',
      formatter: (p: { seriesName: string; value: [string, number] }) =>
        `${esc(p.seriesName)}, ${esc(dateText(p.value[0]))}: ${num(p.value[1], digits)} `
        + esc(unit) + (label ? ` (${esc(label)})` : ''),
    },
    legend: { textStyle: { color: t.ink }, top: 0 },
    grid,
    xAxis: { type: 'time', axisLabel: axisText(t), axisLine: { lineStyle: { color: t.grid } } },
    yAxis: {
      type: 'value', scale: true, axisLabel: axisText(t),
      splitLine: { lineStyle: { color: t.grid, type: 'dashed' } },
    },
    dataZoom: [{ type: 'inside', zoomOnMouseWheel: 'ctrl', moveOnMouseWheel: false }],
    series: series.map((s) => ({
      type: 'line', name: exName(s.exercise), symbolSize: 9, showSymbol: true,
      data: s.points.map((p) => [p.day, p.value, p.session]),
    })),
  };
}

/** The words of the relative chart's axis, by STEP. */
const STEP_WORD: Record<string, string> = { 1: t('evidence.step.above'),
  0: t('evidence.step.same'), '-1': t('evidence.step.below') };

/** A trend of comparisons only: no value, no unit, just above, at or below the average. */
function relativeOption(series: Model['trend'], t: Tokens): EChartsOption {
  const line = lineOption(series, t, '', 0);
  return {
    ...line,
    tooltip: {
      trigger: 'item',
      formatter: (p: { seriesName: string; value: [string, number] }) =>
        `${esc(p.seriesName)}, ${esc(dateText(p.value[0]))}: ${STEP_WORD[p.value[1]]} `
        + `(${localized(LABELS.indicative)})`,
    },
    yAxis: {
      type: 'value', min: -1, max: 1, interval: 1,
      axisLabel: { ...axisText(t), formatter: (v: number) => STEP_WORD[v] ?? '' },
      splitLine: { lineStyle: { color: t.grid, type: 'dashed' } },
    },
  };
}

function barOption(names: string[], values: number[], t: Tokens, color: string,
  horizontal = false): EChartsOption {
  const cat = { type: 'category', data: names, axisLabel: { ...axisText(t), hideOverlap: true },
    axisLine: { lineStyle: { color: t.grid } } };
  const val = { type: 'value', minInterval: 1, axisLabel: axisText(t),
    splitLine: { lineStyle: { color: t.grid, type: 'dashed' } } };
  return {
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    grid: horizontal ? { left: 8, right: 16, top: 10, bottom: 24, containLabel: true }
      : { ...grid, top: 16 },
    xAxis: horizontal ? val : cat,
    yAxis: horizontal ? { ...cat, inverse: true } : val,
    series: [{ type: 'bar', data: values, barMaxWidth: 32, itemStyle: { color } }],
  };
}

const OPTIONS: Record<FrameId, (m: Model, t: Tokens) => EChartsOption> = {
  trend: (m, t) => lineOption(m.trend, t, m.metric.unit, m.metric.digits),
  weekly: (m, t) => ({
    color: [t.palette[0], t.accent],
    tooltip: { trigger: 'axis' },
    legend: { textStyle: { color: t.ink }, top: 0 },
    grid,
    xAxis: { type: 'category', data: m.weeks.map((w) => dateText(w.week)),
      axisLabel: axisText(t), axisLine: { lineStyle: { color: t.grid } } },
    yAxis: { type: 'value', minInterval: 1, max: 7, axisLabel: axisText(t),
      splitLine: { lineStyle: { color: t.grid, type: 'dashed' } } },
    dataZoom: [{ type: 'inside', zoomOnMouseWheel: 'ctrl', moveOnMouseWheel: false }],
    series: [
      { type: 'bar', name: 'Dny s tréninkem', data: m.weeks.map((w) => w.days), barMaxWidth: 28 },
      { type: 'line', name: 'Týdenní cíl', data: m.weeks.map(() => m.goal), symbol: 'none',
        lineStyle: { type: 'dashed', width: 2 } },
    ],
  }),
  punches: (m, t) => barOption(m.punches.map((p) => punchName(p.id)),
    m.punches.map((p) => p.count), t, t.palette[1], true),
  grades: (m, t) => barOption(m.grades.map((g) => gradeName(g.id)), m.grades.map((g) => g.count),
    t, t.palette[2]),
  faults: (m, t) => barOption(m.faults.map((f) => faultName(f.id)), m.faults.map((f) => f.count),
    t, t.palette[3], true),
  biomech: (m, t) => (m.bioRelative ? relativeOption(m.bioTrend, t)
    : lineOption(m.bioTrend, t, m.bioMetric?.unit ?? '', m.bioMetric?.digits ?? 0,
      m.bioMetric && isHypothetical(m.bioMetric) ? hypotheticalText().cs : '')),
};

/** The training nearest in time to `t` (ms) among the plotted points. */
function nearest(series: Model['trend'], t: number): Drill | null {
  let best: Point | null = null;
  for (const p of series.flatMap((x) => x.points)) {
    if (!best || Math.abs(Date.parse(p.day) - t) < Math.abs(Date.parse(best.day) - t)) best = p;
  }
  return best && { kind: 'session', key: best.session };
}

/** The category a coordinate falls in, clamped to the axis. */
const band = (v: number, n: number): number => Math.min(n - 1, Math.max(0, Math.round(v)));

const CLICK: Record<FrameId, (m: Model, at: number[]) => Drill | null> = {
  trend: (m, at) => nearest(m.trend, at[0]),
  weekly: (m, at) => ({ kind: 'week', key: m.weeks[band(at[0], m.weeks.length)].week }),
  punches: (m, at) => ({ kind: 'punch', key: m.punches[band(at[1], m.punches.length)].id }),
  grades: (m, at) => ({ kind: 'grade', key: m.grades[band(at[0], m.grades.length)].id }),
  faults: (m, at) => ({ kind: 'fault', key: m.faults[band(at[1], m.faults.length)].id }),
  biomech: (m, at) => nearest(m.bioTrend, at[0]),
};

// ---- markup ------------------------------------------------------------------------------

function emptyCard(): string {
  return `<section class="${CARD}" data-testid="analyses-empty">
    <h2 class="text-xl font-bold text-gray-900 dark:text-white">Deník je zatím prázdný</h2>
    <p class="mt-2 text-base text-gray-600 dark:text-gray-300">Analýzy se počítají z tvých
      tréninků. Než nějaký zapíšeš, můžeš si je prohlédnout na ukázkových datech
      syntetického sportovce; do deníku se nic neuloží, dokud o to sám nepožádáš.</p>
    <div class="mt-4 flex flex-col gap-3 sm:flex-row">
      <button type="button" class="${BTN.primary}" data-action="demo-on"
        data-testid="demo-on">${icon('chart', 'mr-2 h-5 w-5')}Ukázat ukázková data</button>
      <a href="#/trenink" class="${BTN.secondary}" data-testid="empty-train">Začít trénink</a>
    </div>
  </section>`;
}

/** While the demo's trainings are computed, off the page's main thread. */
function computingCard(): string {
  return `<section class="${CARD} flex items-center gap-3" role="status" aria-live="polite"
    data-testid="demo-computing">
    <span aria-hidden="true" class="h-6 w-6 shrink-0 rounded-full border-4 border-gray-200
      border-t-primary-700 motion-safe:animate-spin dark:border-gray-600
      dark:border-t-primary-400"></span>
    <p class="text-base text-gray-700 dark:text-gray-300">${esc(t('analyses.demoComputing'))}</p>
  </section>`;
}

function demoBanner(): string {
  return `<div class="mb-4 flex flex-col gap-3 rounded-lg border border-primary-300 bg-primary-50
    p-4 text-gray-900 sm:flex-row sm:items-center dark:border-primary-800 dark:bg-gray-800
    dark:text-white" role="status" data-testid="demo-banner">
    <p class="flex-1 text-sm"><strong>Ukázková data.</strong> Tréninky syntetického sportovce
      (stejné, jaké pohání ukázku tréninku), nejsou v tvém deníku.</p>
    <button type="button" class="${BTN.secondary}" data-action="demo-save"
      data-testid="demo-save">Uložit ukázku do deníku</button>
    <button type="button" class="${BTN.secondary}" data-action="demo-off"
      data-testid="demo-off">Skrýt ukázku</button>
  </div>`;
}

function filters(s: AnalysisState, range: { from: string; to: string }): string {
  const field = 'flex flex-col';
  const control = `${INPUT} min-h-11`;
  return `<div class="${CARD} mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
    role="group" aria-label="Filtry analýz" data-testid="filters">
    <div class="${field}"><label for="an-ex" class="${LABEL}">Cvik</label>
      <select id="an-ex" name="ex" class="${control}" data-testid="filter-ex">
        <option value="">Všechny cviky</option>
        ${EXERCISES.map((ex) => `<option value="${ex}" ${s.ex === ex ? 'selected' : ''}>${esc(
          exName(ex))}</option>`).join('')}
      </select></div>
    <div class="${field}"><label for="an-from" class="${LABEL}">Od</label>
      <input id="an-from" name="from" type="date" class="${control}" value="${esc(range.from)}"
        max="9999-12-31" data-testid="filter-from" /></div>
    <div class="${field}"><label for="an-to" class="${LABEL}">Do</label>
      <input id="an-to" name="to" type="date" class="${control}" value="${esc(range.to)}"
        max="9999-12-31" data-testid="filter-to" /></div>
    <div class="flex items-end"><button type="button" class="${BTN.secondary} w-full"
      data-action="reset" data-testid="filter-reset">Zrušit filtry</button></div>
  </div>`;
}

/** A whole card that is one control: hover, pressed and focus states, a thumb-sized target. */
// Only the press scale animates: a colour transition would fade the theme switch, and the text
// would read low contrast while it does.
const TILE = `${CARD} glove block w-full text-left transition-transform hover:border-primary-400
  hover:bg-gray-50 focus:ring-4 focus:ring-primary-300 focus:outline-none active:scale-[0.99]
  motion-reduce:transition-none dark:hover:bg-gray-700 dark:focus:ring-primary-800`;

function kpis(m: Model): string {
  const work = m.rows.reduce((a, r) => a + (r.workMs ?? 0), 0);
  const g = goalInsight(m.weeks);
  const tile = (id: string, label: string, value: string, hint: string, action: string) => {
    const inner = `<span class="block text-sm text-gray-500 dark:text-gray-400">${esc(label)}</span>
      <span class="digits mt-1 block text-2xl font-bold text-gray-900 dark:text-white"
        data-value>${esc(value)}</span>
      <span class="mt-1 block text-sm text-gray-500 dark:text-gray-400">${esc(hint)}</span>`;
    // A tile that leads to another page is a link; one that acts here is a button.
    return action.startsWith('href=')
      ? `<a class="${TILE}" ${action} data-testid="${id}">${inner}</a>`
      : `<button type="button" class="${TILE}" ${action} data-testid="${id}">${inner}</button>`;
  };
  return `<div class="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
    ${tile('kpi-trainings', 'Tréninky', String(m.sessions.length), 'Klepni pro jejich seznam',
      'data-action="drill" data-kind="all" data-key="range"')}
    ${tile('kpi-days', 'Dny s tréninkem', String(new Set(m.sessions.map((s) => s.day)).size),
      'Kalendář dní v Historii', 'href="#/historie"')}
    ${tile('kpi-work', 'Odměřená práce', duration(work), 'Vývoj času práce po trénincích',
      'data-action="metric" data-metric="work"')}
    ${tile('kpi-goal', 'Týdny se splněným cílem', `${g.met} z ${counted('weekOf', g.weeks)}`,
      g.streak ? `${counted('week', g.streak)} v řadě` : 'Klepni pro tréninky těch týdnů',
      `data-action="drill" data-kind="goal" data-key="${m.goal}"`)}
  </div>`;
}

/** Inferred, not written: trends, plateaus, the most frequent fault and its fix, the goal. */
function insights(m: Model): string {
  const items: string[] = [];
  const pct = (x: number) => `${num(Math.abs(x) * 100)} %`;
  for (const t of trendInsights(m.rows).slice(0, 4)) {
    const what = `${exName(t.exercise)}: ${t.metric.label.toLowerCase()}`;
    const text = t.direction === 'flat'
      ? `${what} stojí na místě (změna pod ${pct(FLAT_PER_WEEK)} týdně za `
        + `${counted('training', t.points)}). `
        + 'Přidej sérii, zkrať pauzy nebo změň plán.'
      : `${what} ${t.direction === 'up' ? 'roste' : 'klesá'} o ${pct(t.perWeek)} týdně `
        + `(${counted('training', t.points)}).`;
    items.push(`<li><button type="button" class="${TILE}" data-action="focus-trend"
      data-ex="${t.exercise}" data-metric="${t.metric.id}" data-testid="insight-trend"
      data-direction="${t.direction}">${esc(text)}</button></li>`);
  }
  const top = m.faults.find((f) => Object.hasOwn(FAULT_GUIDES, f.id));
  if (top) {
    const ex = EXERCISES.find((e) => faultsOf(e).includes(top.id as never))!;
    items.push(`<li><a href="${esc(href('/navody', { ex }))}" class="${TILE}"
      data-testid="insight-fault" data-fault="${esc(top.id)}"><span class="block font-semibold
      text-gray-900 dark:text-white">Nejčastější chyba: ${esc(faultName(top.id))}
      (${num(top.count)}×)</span><span class="mt-1 block text-sm">Oprava: ${esc(
      FAULT_GUIDES[top.id as Fault].fix)} Návod: ${esc(exName(ex))}.</span></a></li>`);
  }
  const g = goalInsight(m.weeks);
  items.push(`<li><button type="button" class="${TILE}" data-action="drill" data-kind="goal"
    data-key="${m.goal}" data-testid="insight-goal">Týdenní cíl ${counted('day', m.goal)}:
    splněn v ${g.met} z ${counted('weekOf', g.weeks)}${g.streak ? `, ${counted('week',
    g.streak)} v řadě až do posledního` : ''}.</button></li>`);
  return `<section class="${CARD} mb-4" data-testid="insights" aria-labelledby="h-insights">
    <h2 id="h-insights" class="text-lg font-bold text-gray-900 dark:text-white">Zjištění</h2>
    <p class="text-sm text-gray-500 dark:text-gray-400">Vyvozeno z vybraných tréninků: trend
      potřebuje aspoň ${TREND_MIN_POINTS} tréninky cviku a počítá se metodou nejmenších
      čtverců. Klepni na zjištění pro podrobnosti.</p>
    <ul class="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-2 text-base text-gray-900
      dark:text-white">${items.join('')}</ul>
  </section>`;
}

function drillTitle(d: Drill, sessions: Session[]): string {
  switch (d.kind) {
    case 'all': return 'Všechny tréninky výběru';
    case 'goal': return `Týdny se splněným cílem ${counted('day', Number(d.key))}`;
    case 'session': return sessions[0] ? `Trénink ${longDate(parseDay(sessions[0].day))}`
      : 'Žádný takový trénink';
    case 'week': return `Týden od ${dateText(d.key)}`;
    case 'fault': return `Tréninky s chybou: ${faultName(d.key)}`;
    case 'punch': return `Tréninky s údery: ${punchName(d.key)}`;
    case 'grade': return `Tréninky se známkou ${gradeName(d.key)}`;
  }
}

/** The glossary entry a drill is about, when there is one. */
function drillTerm(d: Drill): string | null {
  if (d.kind === 'fault') return entryById(d.key)?.id ?? null;
  if (d.kind === 'punch') return termOf(d.key)?.id ?? null;
  if (d.kind === 'grade') return `grade-${d.key}`;
  return null;
}

function drillCard(m: Model, d: Drill): string {
  const pool = d.kind === 'week' || d.kind === 'goal' ? m.allRows : m.rows;
  const list = drillSessions(pool, d);
  const term = drillTerm(d);
  const items = list.map((s) => {
    const own = pool.filter((r) => r.session.id === s.id);
    const what = own.map((r) => `${exName(r.exercise)}${r.volume !== null
      ? ` ${num(r.volume)}` : ''}`).join(', ');
    const inner = `<span class="block font-semibold text-gray-900 dark:text-white">${esc(
      longDate(parseDay(s.day)))}, ${esc(timeOf(s.startedAt))}</span>
      <span class="block text-sm text-gray-500 dark:text-gray-400">${esc(SOURCE_TEXT[s.source]
        ?? s.source)} · ${esc(what)}</span>`;
    // A journal record opens in the history; a demo one (not in the journal) drills in here.
    const card = m.state.demo
      ? `<button type="button" class="${TILE}" data-action="drill" data-kind="session"
          data-key="${esc(s.id)}" data-testid="drill-open">${inner}</button>`
      : `<a href="${esc(href('/historie', { day: s.day, session: s.id }))}" class="${TILE}"
          data-testid="drill-open">${inner}</a>`;
    return `<li class="py-1" data-testid="drill-item" data-id="${esc(s.id)}">${card}</li>`;
  }).join('');
  return `<section class="${CARD} mb-4" data-testid="drill-card" data-drill="${esc(
    `${d.kind}:${d.key}`)}" aria-live="polite">
    <div class="flex flex-wrap items-start justify-between gap-2">
      <div><h2 class="text-xl font-bold text-gray-900 focus:outline-none dark:text-white"
        tabindex="-1" data-testid="drill-heading">${esc(drillTitle(d, list))}</h2>
        <p class="text-sm text-gray-500 dark:text-gray-400">${counted('training', list.length)}
          za tímto údajem${term ? ` · ${link(href('/slovnik', { term }), 'Ve slovníku',
          'data-testid="drill-term"')}` : ''}</p></div>
      <button type="button" class="${BTN.secondary}" data-action="drill-close"
        data-testid="drill-close">${icon('close', 'mr-2 h-5 w-5')}Zavřít</button>
    </div>
    <ul class="mt-2">${items}</ul>
    ${d.kind === 'session' && list[0] ? replaySlot(list[0]) : ''}
  </section>`;
}

/** A chart frame: title, hint, maximise, optional controls, the chart, its table. */
function frame(id: FrameId, title: string, hint: string, aria: string, body: {
  controls?: string; table: string; empty: string | null; wide?: boolean;
  about?: string }): string {
  const about = body.about ?? ABOUT[id];
  const chart = body.empty
    ? `<p class="py-8 text-center text-sm text-gray-500 dark:text-gray-400"
        data-testid="empty-${id}">${esc(body.empty)}</p>`
    : `<div class="h-64 w-full grow" data-chart="an-${id}" data-testid="chart-${id}" role="img"
        aria-label="${esc(aria)}"></div>`;
  return `<section class="${CARD} flex flex-col ${body.wide ? 'xl:col-span-2' : ''}"
    data-frame="${id}" aria-labelledby="h-${id}">
    <div class="mb-2 flex items-start justify-between gap-2">
      <div><h2 id="h-${id}" class="text-lg font-bold text-gray-900 dark:text-white">${esc(
        title)}</h2>
        <p class="text-sm text-gray-500 dark:text-gray-400">${esc(hint)}</p></div>
      ${body.empty ? '' : maxButton(id, title)}
    </div>
    ${body.controls ?? ''}
    ${chart}
    <details class="mt-2" data-testid="about-${id}">
      <summary class="flex min-h-11 cursor-pointer items-center text-sm font-medium
        text-gray-700 dark:text-gray-300">Co graf ukazuje a jak se měří</summary>
      <div class="space-y-2 text-sm text-gray-600 dark:text-gray-300">${about}</div></details>
    ${body.empty ? '' : `<details class="mt-2" data-testid="table-${id}">
      <summary class="flex min-h-11 cursor-pointer items-center text-sm font-medium
        text-gray-700 dark:text-gray-300">Tabulka s daty</summary>
      <div class="relative max-h-80 overflow-auto">${body.table}</div></details>`}
  </section>`;
}

function table(head: string[], rows: string[][]): string {
  return `<table class="w-full text-left text-sm text-gray-600 dark:text-gray-300">
    <thead class="bg-gray-50 text-gray-700 dark:bg-gray-700 dark:text-gray-300"><tr>${head
      .map((h) => `<th scope="col" class="px-3 py-2">${esc(h)}</th>`).join('')}</tr></thead>
    <tbody>${rows.map((r) => `<tr class="border-b border-gray-200 dark:border-gray-700">${r
      .map((c) => `<td class="px-3 py-1">${c}</td>`).join('')}</tr>`).join('')}</tbody>
  </table>`;
}

/** A button that drills into the records behind one table row. */
const drillButton = (kind: Drill['kind'], key: string, text: string): string =>
  `<button type="button" class="${BTN.ghost}" data-action="drill" data-kind="${kind}"
    data-key="${esc(key)}" data-testid="drill-${kind}">${esc(text)}</button>`;

/** The biomechanics table: each stored reading, or, where its number carries nothing
 *  (src/biomech/evidence.ts), only how it compares with the person's average and the training
 *  before it. */
function bioTable(bio: Metric, m: Model): string {
  const [day, exercise, open] = ['Den', 'Cvik', 'Trénink'];
  if (m.bioRelative) {
    return table([day, exercise, t('evidence.relative.average'), t('evidence.relative.previous'),
      ''], relativeRows(bio, m.bioRaw).map((p) => [esc(dateText(p.day)), esc(exName(p.exercise)),
      esc(localized(p.average)), esc(p.previous ? localized(p.previous) : '–'),
      drillButton('session', p.session, open)]));
  }
  return table([day, exercise, bio.label, ''], m.bioTrend.flatMap((s) => s.points.map((p) => [
    esc(dateText(p.day)), esc(exName(s.exercise)), esc(formatMetric(bio, p.value)),
    drillButton('session', p.session, open)])));
}

function trendTable(series: Model['trend'], unit: string, digits: number): string {
  return table(['Den', 'Cvik', `Hodnota${unit ? ` (${unit})` : ''}`, ''],
    series.flatMap((s) => s.points.map((p: Point) => [esc(dateText(p.day)),
      esc(exName(s.exercise)), num(p.value, digits),
      drillButton('session', p.session, 'Trénink')])));
}

function picker(name: string, id: string, label: string, options: Array<[string, string]>,
  chosen: string): string {
  return `<div class="mb-2"><label for="${id}" class="${LABEL}">${esc(label)}</label>
    <select id="${id}" name="${name}" class="${INPUT} min-h-11" data-testid="${name}-select">
      ${options.map(([v, t]) => `<option value="${esc(v)}" ${v === chosen ? 'selected'
        : ''}>${esc(t)}</option>`).join('')}
    </select></div>`;
}

const termHref = (term: string | undefined): string | null =>
  (term ? href('/slovnik', { term }) : null);

/** Where a fault is explained: its glossary entry and the guide of its exercise. */
function faultLinks(id: string): string {
  const ex = EXERCISES.find((e) => faultsOf(e).includes(id as never));
  return [
    maybeLink(termHref(entryById(id)?.id), 'Slovník', 'data-testid="fault-term"'),
    maybeLink(ex ? href('/navody', { ex }) : null, ex ? `Návod: ${exName(ex)}` : '',
      'data-testid="fault-guide"'),
  ].filter(Boolean).join(' · ');
}

function bestsCard(m: Model): string {
  const all = bests(m.rows);
  const groups = EXERCISES.filter((ex) => all.some((b) => b.exercise === ex)).map((ex) => {
    const items = all.filter((b) => b.exercise === ex).map((b) => {
      const u = b.metric.unit ? ` ${b.metric.unit}` : '';
      const change = b.change === null ? 'první záznam'
        : `${b.change > 0 ? '+' : b.change < 0 ? '−' : '±'}${num(Math.abs(b.change),
          b.metric.digits)}${u} oproti minulému`;
      return `<button type="button" class="${TILE} mt-2" data-action="drill" data-kind="session"
        data-key="${esc(b.best.row.session.id)}" data-testid="best" data-ex="${b.exercise}"
        data-metric="${b.metric.id}">
        <span class="block text-sm text-gray-500 dark:text-gray-400">${esc(b.metric.label)}</span>
        <span class="digits block text-lg font-semibold text-gray-900 dark:text-white">${num(
          b.best.value, b.metric.digits)}${esc(u)} · ${esc(dateText(b.best.row.day))}</span>
        <span class="block text-sm text-gray-500 dark:text-gray-400">naposledy ${num(b.last,
          b.metric.digits)}${esc(u)}, ${esc(change)}</span>
      </button>`;
    }).join('');
    return `<div data-testid="bests-${ex}"><h3 class="text-base font-semibold text-gray-900
      dark:text-white">${link(href('/navody', { ex }), exName(ex))}</h3>
      ${items}</div>`;
  }).join('');
  return `<section class="${CARD} mt-4" data-testid="bests">
    <h2 class="text-lg font-bold text-gray-900 dark:text-white">Osobní rekordy a posun</h2>
    <p class="text-sm text-gray-500 dark:text-gray-400">Nejlepší trénink každého cviku v
      každém měřítku (u pauz nejkratší) a jak dopadl poslední trénink oproti
      předchozímu.</p>
    <div class="mt-3 grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">${groups}</div>
  </section>`;
}

function page(s: AnalysisState, m: Model, range: { from: string; to: string }): string {
  const nothing = 'V tomto výběru nic není.';
  const metricOptions = ANALYSIS_METRICS.map((x): [string, string] => [x.id, x.label]);
  const unit = m.metric.unit;
  const bio = m.bioMetric;
  return `${s.demo ? demoBanner() : ''}
    ${filters(s, range)}
    ${kpis(m)}
    ${s.drill ? drillCard(m, s.drill) : ''}
    ${insights(m)}
    <div class="grid grid-cols-1 gap-4 xl:grid-cols-2">
      ${frame('trend', 'Vývoj po trénincích', 'Každý bod je trénink; klepni na něj.',
        `Vývoj měřítka ${m.metric.label} po trénincích, každý cvik zvlášť`, {
          wide: true,
          controls: picker('metric', 'an-metric', 'Měřítko', metricOptions, m.metric.id),
          table: trendTable(m.trend, unit, m.metric.digits),
          empty: m.trend.length ? null : nothing,
        })}
      ${frame('weekly', 'Týdenní zátěž a cíl', `Dny s tréninkem proti cíli ${counted('day',
        m.goal)}
        týdně; klepni na týden.`, 'Dny s tréninkem po týdnech proti týdennímu cíli', {
          table: table(['Týden', 'Dny', 'Tréninky', 'Práce', ''], m.weeks.map((w) => [
            esc(dateText(w.week)), String(w.days), String(w.trainings), esc(duration(w.workMs)),
            drillButton('week', w.week, w.met ? 'Cíl splněn' : 'Týden')])),
          empty: m.weeks.length ? null : nothing,
        })}
      ${frame('punches', 'Skladba úderů', 'Údery podle druhu; klepni na druh.',
        'Počet úderů podle druhu', {
          table: table(['Úder', 'Počet', ''], m.punches.map((p) => [
            maybeLink(termHref(termOf(p.id)?.id), punchName(p.id)),
            num(p.count), drillButton('punch', p.id, counted('training', p.sessions.length))])),
          empty: m.punches.some((p) => p.count > 0) ? null
            : 'Žádné údery: shadowboxing s kamerou je zapíše.',
        })}
      ${frame('grades', 'Známky techniky', 'Tréninky podle známky z hodnocených úderů.',
        'Počet tréninků podle známky techniky', {
          table: table(['Známka', 'Tréninky', ''], m.grades.map((g) => [
            link(href('/slovnik', { term: `grade-${g.id}` }), gradeName(g.id)),
            String(g.count), drillButton('grade', g.id, 'Tréninky')])),
          empty: m.grades.some((g) => g.count > 0) ? null
            : 'Žádný hodnocený úder v tomto výběru.',
        })}
      ${frame('faults', 'Chyby ve formě', 'Kolikrát aplikace chybu hlídala; klepni na chybu.',
        'Četnost chyb ve formě', {
          wide: true,
          table: table(['Chyba', 'Počet', 'Kde se o ní dočíst', ''], m.faults.map((f) => [
            esc(faultName(f.id)), num(f.count), faultLinks(f.id),
            drillButton('fault', f.id, counted('training', f.sessions.length))])),
          empty: m.faults.length ? null : 'Žádná chyba v tomto výběru.',
        })}
      ${frame('biomech', 'Biomechanika po trénincích', bio
        ? `Souhrn jádra biomechaniky na konci cviku; klepni na bod.${bio && isHypothetical(bio)
          ? ` ${hypotheticalText().cs}.` : ''}`
        : 'Měření jádra biomechaniky, která deník u tréninku drží.',
        `Vývoj biomechanického měření ${bio?.label ?? ''} po trénincích`, {
          wide: true,
          controls: bio ? picker('bio', 'an-bio', 'Měření', m.bio.map((x): [string, string] =>
            [x.id, `${x.label} (${x.name}${relativeOnly(x) ? `, ${t('evidence.relative.short')}`
              : x.unit ? `, ${x.unit}` : ''})`]), bio.id) : '',
          table: bio ? bioTable(bio, m) : '',
          empty: bio ? null : 'Tréninky v tomto výběru neobsahují biomechanická měření.',
          about: bioAbout(bio, m.bioRelative),
        })}
    </div>
    ${bestsCard(m)}`;
}

/**
 * The hook for the generic 3D skeleton component (feat/biomech-3d, `<boxer-skeleton>`): a
 * training's replay as the synthetic athlete's programme, one segment per block. Hidden until
 * that component lands and fills the slot; the data is the contract.
 */
function replaySlot(s: Session): string {
  return `<div hidden data-slot="skeleton-replay" data-testid="replay-slot"
    data-session="${esc(s.id)}" data-programme="${esc(JSON.stringify(replayOf(s)))}"></div>`;
}

const p = (text: string) => `<p>${text}</p>`;
/** What to do with what a chart shows. */
const next = (text: string) => `<p><strong>Co s tím:</strong> ${text}</p>`;
const list = (items: string[]) => `<ul class="list-inside list-disc space-y-1">${items
  .map((i) => `<li>${i}</li>`).join('')}</ul>`;

/** What each chart shows, how it is measured, its units and its limits. */
const ABOUT: Record<FrameId, string> = {
  trend: p('Každý bod je jeden trénink, každá čára jeden cvik. Měřítko vybereš nad grafem: '
    + '<strong>objem</strong> (opakování kliků, kruhy paží, údery), <strong>série a kola</strong>, '
    + '<strong>čas práce a výdrže</strong> v minutách, <strong>tempo</strong> (objem za minutu '
    + 'odměřené práce), <strong>techniku</strong> (průměrné skóre hodnocených úderů, 0–100 b) a '
    + '<strong>pauzy</strong> v minutách.')
    + p('Kliky se počítají, ne stopují: čas práce a tempo u nich chybí. Ctrl + kolečko graf '
    + 'přiblíží, klepnutí kamkoli do grafu otevře nejbližší trénink.')
    + next('Roste-li objem a technika klesá, zpomal a hlídej formu; stojí-li objem týdny na '
    + 'místě, přidej sérii nebo zkrať pauzy.'),
  weekly: p('Sloupec je počet dní v týdnu (pondělí až neděle), kdy jsi trénoval; přerušovaná '
    + 'čára je tvůj týdenní cíl z Nastavení. Týden se splněným cílem má aspoň tolik dní, kolik '
    + 'cíl žádá. Více tréninků v jednom dni se počítá jako jeden den.')
    + next('Nesplněné týdny po sobě znamenají, že cíl je nad tvé možnosti: sniž ho v '
    + `${link('#/nastaveni', 'Nastavení')}, nebo si vyber kratší plán v `
    + `${link('#/plany', 'Plánech')}.`),
  punches: p('Údery z shadowboxingu s kamerou, podle druhu, jak je rozpoznal analyzátor. '
    + 'Druhy a jejich spolehlivost popisuje slovník; boční háky a údery na tělo stojí na '
    + 'hloubce obrazu, nejslabší ose modelu pózy, a mohou se plést.')
    + next('Převažují-li přímé údery, zařaď háky a zvedáky; kombinace a jejich čísla vysvětluje '
    + `${link('#/slovnik', 'slovník')}.`),
  grades: p(`Trénink dostane známku z průměrného skóre svých hodnocených úderů: ${GRADES
    .map((g) => `${g.grade} od ${g.min} b`).join(', ')}. Skóre úderu skládá ${SCORE_PARTS
    .map((x) => `${x.name.toLowerCase()} (${Math.round(x.weight * 100)} %)`).join(', ')}.`)
    + p(`Úder se hodnotí jen při aspoň ${SCORE_MIN_FPS} snímcích za sekundu a odezvě do `
    + `${SCORE_MAX_LATENCY} ms; trénink bez hodnoceného úderu známku nemá.`)
    + next('Horší známky otevři klepnutím a v tréninku se podívej, která složka skóre chybí; '
    + 'nejčastěji návrat do gardy a rotace ramen.'),
  faults: p(`Kolikrát aplikace během cviku hlídala chybu ve formě (zná jich ${FAULTS.length}). `
    + 'Číslo je počet upozornění, ne počet špatných opakování: jedna dlouhá chyba se ozve '
    + 'jednou. Tabulka u každé chyby vede do slovníku a do návodu cviku, kde je oprava.')
    + next('Nejčastější chybu oprav jako první: přečti si opravu v návodu cviku a příští '
    + 'trénink se soustřeď jen na ni.'),
  biomech: '',
};

const ESTIMATE_TEXT = { false: 'měřeno z pózy', estimate: 'odhad modelu těla',
  crude: 'hrubý odhad' } as const;

/** The biomechanics chart's description, from the chosen row of the metric table. */
function bioAbout(m: Metric | null, relative = false): string {
  const common = p('Jádro biomechaniky počítá z bodů těla v prostoru; na konci cviku se do '
    + 'deníku uloží souhrn (u stran průměr levé a pravé). Graf ukazuje jen měření, která '
    + 'deník u tréninků opravdu drží.')
    + p(t('analyses.punchError', { ...PUNCH_ERROR, biasSpeed: PUNCH_BIAS.speed,
      biasForce: PUNCH_BIAS.force }))
    + next('Klesá-li rychlost nebo výkon ke konci období, zkrať série nebo přidej odpočinek; '
    + 'roste-li, technika drží.');
  if (m && relative) {
    // A number whose error carries nothing (src/biomech/evidence.ts) is shown as no number.
    const label = localized(LABELS.indicative);
    return p(`<strong>${esc(m.label)}</strong> (${esc(m.name)}): ${esc(label)}. `
      + esc(t('evidence.relative.about')))
      + `<p class="text-sm text-gray-600 dark:text-gray-300" data-testid="bio-relative">`
      + `${esc(label)}</p>` + common;
  }
  return m ? p(`<strong>${esc(m.label)}</strong> (${esc(m.name)}): jednotka ${esc(m.unit)}, `
    + `${ESTIMATE_TEXT[String(m.estimate) as keyof typeof ESTIMATE_TEXT]}.`) + common : common;
}

/** What the page is and who it is for. */
function intro(): string {
  return `<p class="mb-4 max-w-3xl text-base text-gray-600 dark:text-gray-300"
    data-testid="analyses-intro">Analýzy proměňují tvůj deník tréninků v přehled: jak roste objem
    a tempo každého cviku, jakou skladbu mají tvé údery, jaké známky má technika, které chyby se
    vracejí, jak plníš týdenní cíl a kde máš osobní rekordy. Vše se počítá jen v tomto
    prohlížeči z tréninků, které jsi uložil.</p>`;
}

/** How to use the page, what its numbers mean, its method, mistakes and links. */
function guide(): string {
  const section = (id: string, title: string, body: string) => `<details
    class="border-b border-gray-200 py-1 dark:border-gray-700" data-testid="guide-${id}">
    <summary class="flex min-h-11 cursor-pointer items-center font-medium text-gray-900
      dark:text-white">${esc(title)}</summary>
    <div class="space-y-2 pb-3 text-sm text-gray-600 dark:text-gray-300">${body}</div>
  </details>`;
  return `<section class="${CARD} mt-4" data-testid="analyses-guide" aria-labelledby="h-guide">
    <h2 id="h-guide" class="text-lg font-bold text-gray-900 dark:text-white">Jak číst
      analýzy</h2>
    ${section('use', 'Jak stránku používat', list([
      'Vyber cvik a období ve filtrech nahoře; adresa stránky si výběr pamatuje, takže ho '
        + 'můžeš uložit do záložek nebo poslat.',
      'U grafu vývoje zvol měřítko, u biomechaniky měření.',
      'Klepni do grafu nebo na tlačítko v tabulce: otevře se seznam tréninků, ze kterých číslo '
        + 'vzniklo, a z něj trénink v historii.',
      'Tlačítko se šipkami zvětší graf na celou obrazovku, Esc ho vrátí.',
      'Pod každým grafem je tabulka s daty a vysvětlení, jak se hodnota měří.',
    ]))}
    ${section('meaning', 'Co znamenají čísla a barvy', p('Barvy čar a sloupců rozlišují cviky '
      + 'nebo řady, nic nehodnotí; význam nese vždy popisek a tabulka. Dlaždice nahoře sčítají '
      + 'vybrané období: tréninky, dny s tréninkem, odměřenou práci a týdny se splněným cílem. '
      + 'Rekordy ukazují nejlepší trénink každého cviku a rozdíl posledního tréninku proti '
      + 'předchozímu.'))}
    ${section('method', 'Metoda a limity', p('Každé číslo vzniká z uložených záznamů tréninků '
      + '(cvik, série, odměřená práce a pauzy, opakování, rozpoznané údery, chyby a známky). '
      + 'Stránka nic neodhaduje navíc: co trénink nezapsal, v grafu chybí. Rozpoznání z kamery '
      + 'má své meze, které popisuje slovník u každé techniky a chyby.'))}
    ${section('next', 'Co se zjištěním dělat', list([
      'Jedna slabá stránka najednou: vyber nejčastější chybu a oprav ji podle návodu cviku.',
      'Týdenní cíl drž realistický; tři splněné týdny po sobě jsou víc než jeden přeplněný.',
      'Rekord neber jako cíl každého tréninku; sleduj, jestli se trend za měsíc zvedá.',
      'Uložená čísla jsou jen v tomto prohlížeči: zálohu stáhneš v Historii.',
    ]))}
    ${section('mistakes', 'Časté chyby', list([
      'Prázdný graf úderů: shadowboxing bez kamery údery nezapíše. Zapni kameru nebo ukázku.',
      'Chybí čas u kliků: kliky se počítají, ne stopují; čas práce a tempo u nich nejsou.',
      'Žádná známka: úder se hodnotí jen při dost plynulém obrazu; zlepši světlo a odstup.',
      'Málo dat v grafu: rozšiř období nebo zruš filtr cviku.',
    ]))}
    ${section('links', 'Související stránky', list([
      link('#/historie', 'Historie: kalendář a jednotlivé tréninky'),
      link('#/slovnik', 'Slovník: techniky, chyby, známky a hodnosti'),
      link('#/knihovna', 'Knihovna: cviky, plány a pojmy'),
      link('#/navody', 'Návody: jak cvičit a postavit kameru'),
      link('#/trenink', 'Trénink: kamera nebo ukázka syntetického sportovce'),
    ]))}
  </section>`;
}
