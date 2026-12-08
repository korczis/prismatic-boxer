// The landing page's one ECharts door: every chart is created by ecInit and listed in CHARTS.
import { LineChart, ScatterChart } from 'echarts/charts';
import {
  AriaComponent, GridComponent, LegendComponent, MarkLineComponent, MarkPointComponent,
  TooltipComponent,
} from 'echarts/components';
import * as echarts from 'echarts/core';
import { CanvasRenderer } from 'echarts/renderers';
import { EXERCISE_FILES } from '../content';
import { scriptFailure } from '../kernel/scripts';
import { KERNEL_FAILED_HTML } from './live';
import { LAB_CHARTS, labOptions, runLab, type LabParams } from './lab';
import { needsScripts } from './motions';
import { STORY } from './story';
import {
  circleVitals, circlesOption, elbowOption, elbowVitals, type ChartTheme,
} from './vitals';

echarts.use([
  LineChart, ScatterChart, GridComponent, LegendComponent, TooltipComponent, MarkLineComponent,
  MarkPointComponent, AriaComponent, CanvasRenderer,
]);

/**
 * The registry: every chart the page has, the exercise it shows (a scripted one draws nothing true
 * without the kernel), what it shows, and why it has no parameters.
 */
export const CHARTS = [
  {
    id: 'elbow',
    exercise: 'pushups',
    build: (t: ChartTheme) => elbowOption(elbowVitals(), t),
    // Static on purpose: the hero simulator above is the parameterised view of the same data.
    params: 'static: the hero simulator drives the same analyser live',
  },
  {
    id: 'circles',
    exercise: 'armCircles',
    build: (t: ChartTheme) => circlesOption(circleVitals(), t),
    params: 'static: the hero simulator drives the same analyser live',
  },
] as const;

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Creates (or returns) the chart in `el`, with motion, aria and resizing. */
export function ecInit(el: HTMLElement): echarts.ECharts | null {
  if (el.clientWidth === 0) return null;
  const existing = echarts.getInstanceByDom(el);
  if (existing) return existing;
  const chart = echarts.init(el, undefined, { renderer: 'canvas' });
  new ResizeObserver(() => chart.resize()).observe(el);
  return chart;
}

function apply(chart: echarts.ECharts, el: HTMLElement, option: object): void {
  const still = reduced();
  chart.setOption({
    ...option,
    animation: !still,
    animationDuration: 850,
    animationEasing: 'cubicOut',
    animationDurationUpdate: 380,
    aria: { enabled: true, label: { description: el.getAttribute('aria-label') ?? '' } },
  }, true);
}

/** The mark-line values a chart holds, as read back from it (the browser test compares them). */
function markValues(option: unknown): number[] {
  const series = (option as { series?: Array<{ markLine?: { data?: Array<{ yAxis?: number }> } }> })
    .series ?? [];
  return series.flatMap((s) => (s.markLine?.data ?? []).map((d) => Number(d.yAxis)));
}

/** Without the exercise scripts their charts have nothing true to draw: their boxes say so. */
function sayKernelFailed(root: ParentNode, boxes: string): void {
  for (const el of root.querySelectorAll<HTMLElement>(boxes)) {
    echarts.getInstanceByDom(el)?.dispose();
    el.innerHTML = KERNEL_FAILED_HTML;
  }
}

/** Renders every registered chart whose box is on the page, in the given theme. */
export function renderCharts(root: ParentNode, theme: ChartTheme): number {
  let n = 0;
  for (const c of CHARTS) {
    if (c.exercise in EXERCISE_FILES && scriptFailure()) {
      sayKernelFailed(root, `[data-chart="${c.id}"]`);
      continue;
    }
    const option = c.build(theme);
    const el = root.querySelector<HTMLElement>(`[data-chart="${c.id}"]`);
    const chart = el && ecInit(el);
    if (!el || !chart) continue;
    apply(chart, el, option);
    el.dataset.rendered = theme.dark ? 'dark' : 'light';
    el.dataset.marks = markValues(chart.getOption()).join(',');
    n++;
  }
  return n;
}

/**
 * Renders the charts once they scroll near the viewport (a chart initialised while hidden has
 * zero width). Later layout changes reach each chart through its own ResizeObserver (ecInit).
 */
export function mountCharts(root: HTMLElement, theme: () => ChartTheme): () => void {
  const io = new IntersectionObserver((entries) => {
    if (!entries.some((e) => e.isIntersecting)) return;
    io.disconnect();
    setTimeout(() => renderCharts(root, theme()), 30);
  }, { rootMargin: '200px' });
  io.observe(root);
  return () => renderCharts(root, theme());
}

/**
 * Runs the laboratory with `p` and draws its four charts (those on the page). Each chart box
 * records what it drew, for the browser tests: the theme, the run's parameters and its counts.
 */
export function renderLab(root: ParentNode, theme: ChartTheme, p: LabParams): number {
  const result = runLab(p);
  if (scriptFailure() && needsScripts(p.motion)) {
    sayKernelFailed(root, '[data-lab-chart]');
    return 0;
  }
  const options = labOptions(result, STORY.lab.words, theme);
  let n = 0;
  for (const id of LAB_CHARTS) {
    const el = root.querySelector<HTMLElement>(`[data-lab-chart="${id}"]`);
    const chart = el && ecInit(el);
    if (!el || !chart) continue;
    apply(chart, el, options[id]);
    el.dataset.rendered = theme.dark ? 'dark' : 'light';
    el.dataset.params = `${p.motion},${p.speed},${p.noise}`;
    n++;
  }
  const actions = root.querySelector<HTMLElement>('[data-lab-chart="lab-actions"]');
  if (actions) actions.dataset.count = String(result.actions.length);
  const winding = root.querySelector<HTMLElement>('[data-lab-chart="lab-winding"]');
  if (winding) {
    const last = (xs: Array<[number, number]>) => xs.at(-1)?.[1] ?? 0;
    winding.dataset.turns = `${last(result.winding.sagittal)},${last(result.winding.frontal)}`;
  }
  return n;
}
