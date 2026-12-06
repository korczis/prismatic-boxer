// The landing page's one ECharts door: every chart is created by ecInit and listed in CHARTS.
import { LineChart } from 'echarts/charts';
import {
  AriaComponent, GridComponent, MarkLineComponent, MarkPointComponent, TooltipComponent,
} from 'echarts/components';
import * as echarts from 'echarts/core';
import { CanvasRenderer } from 'echarts/renderers';
import {
  circleVitals, circlesOption, elbowOption, elbowVitals, type ChartTheme,
} from './vitals';

echarts.use([
  LineChart, GridComponent, TooltipComponent, MarkLineComponent, MarkPointComponent,
  AriaComponent, CanvasRenderer,
]);

/** The registry: every chart the page has, what it shows, and why it has no parameters. */
export const CHARTS = [
  {
    id: 'elbow',
    build: (t: ChartTheme) => elbowOption(elbowVitals(), t),
    // Static on purpose: the hero simulator above is the parameterised view of the same data.
    params: 'static: the hero simulator drives the same analyser live',
  },
  {
    id: 'circles',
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

/** Renders every registered chart whose box is on the page, in the given theme. */
export function renderCharts(root: ParentNode, theme: ChartTheme): number {
  let n = 0;
  for (const c of CHARTS) {
    const el = root.querySelector<HTMLElement>(`[data-chart="${c.id}"]`);
    const chart = el && ecInit(el);
    if (!el || !chart) continue;
    apply(chart, el, c.build(theme));
    el.dataset.rendered = theme.dark ? 'dark' : 'light';
    el.dataset.marks = markValues(chart.getOption()).join(',');
    n++;
  }
  return n;
}

/**
 * Renders the charts once they scroll near the viewport (a chart initialised while hidden has
 * zero width), with a settle pass that resizes after layout.
 */
export function mountCharts(root: HTMLElement, theme: () => ChartTheme): () => void {
  const io = new IntersectionObserver((entries) => {
    if (!entries.some((e) => e.isIntersecting)) return;
    io.disconnect();
    setTimeout(() => {
      renderCharts(root, theme());
      setTimeout(() => {
        for (const c of CHARTS) {
          const el = root.querySelector<HTMLElement>(`[data-chart="${c.id}"]`);
          if (el) echarts.getInstanceByDom(el)?.resize();
        }
      }, 300);
    }, 30);
  }, { rootMargin: '200px' });
  io.observe(root);
  return () => renderCharts(root, theme());
}
