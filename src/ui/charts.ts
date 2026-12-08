/**
 * The app's one ECharts layer: ecInit is the only caller of echarts.init. It refuses hidden
 * boxes, adds motion (off under reduced motion), ARIA from the box's aria-label, theme colours
 * from the page, and resizes with the box. Every chart is declared in REGISTRY.
 */
import { BarChart, HeatmapChart, LineChart, ScatterChart } from 'echarts/charts';
import {
  AriaComponent, CalendarComponent, DataZoomComponent, GridComponent, LegendComponent,
  MarkAreaComponent, MarkLineComponent, TooltipComponent, VisualMapComponent,
} from 'echarts/components';
import * as echarts from 'echarts/core';
import { CanvasRenderer } from 'echarts/renderers';

echarts.use([
  BarChart, HeatmapChart, LineChart, ScatterChart, AriaComponent, CalendarComponent,
  DataZoomComponent, GridComponent, LegendComponent, MarkAreaComponent, MarkLineComponent,
  TooltipComponent, VisualMapComponent, CanvasRenderer,
]);

export type EChartsOption = echarts.EChartsCoreOption;

/** Every chart of the app: where it lives, what it shows, where a click on a mark leads. */
export const REGISTRY = [
  {
    id: 'calendar',
    page: '/historie',
    kind: 'heatmap',
    hierarchy: 'week → day → session',
    drill: 'a day opens its trainings (#/historie?day=)',
    params: ['day'],
  },
  {
    id: 'weekly',
    page: '/historie',
    kind: 'bar',
    hierarchy: 'week → exercise',
    drill: 'a week opens its Monday (#/historie?day=)',
    params: ['day'],
  },
  {
    id: 'analyser-signal',
    page: '/analyzator',
    kind: 'line',
    hierarchy: 'time → programme part; thresholds as levels, counts and faults as marks',
    drill: 'a click seeks the run to that moment (#/analyzator?t=)',
    params: ['ex', 't'],
  },
  {
    id: 'bio-speed',
    page: '/trenink',
    kind: 'line',
    hierarchy: 'time → hand; punches as marks (force)',
    drill: 'none: a live stream; pause freezes it, Ctrl+wheel zooms, hover reads',
    params: ['charts'],
  },
  {
    id: 'bio-angle',
    page: '/trenink',
    kind: 'line',
    hierarchy: 'time → joint → side',
    drill: 'none: a live stream',
    params: ['charts'],
  },
  {
    id: 'bio-energy',
    page: '/trenink',
    kind: 'line',
    hierarchy: 'time → de Leva segment (stacked)',
    drill: 'none: a live stream',
    params: ['charts'],
  },
  {
    id: 'exercise-live',
    page: '/trenink',
    kind: 'line',
    hierarchy: 'time → signal of the exercise in progress (src/ui/exerciseChart.ts LIVE)',
    drill: 'none: a live stream; hover reads the values, the legend toggles a line',
    params: [],
  },
  {
    id: 'bio-phase',
    page: '/trenink',
    kind: 'scatter',
    hierarchy: 'elbow angle × angular velocity → side',
    drill: 'none: a live stream',
    params: ['charts'],
  },
  {
    id: 'lab-timeline',
    page: '/laborator',
    kind: 'line',
    hierarchy: 'time → wrist; hits as marks; the joint-colouring metric on a second axis',
    drill: 'a click seeks the 3D skeleton to that moment (#/laborator?t=)',
    params: ['t', 'technique', 'color-by'],
  },
  {
    id: 'ar-reaction',
    page: '/ar',
    kind: 'bar',
    hierarchy: 'pad → reaction time (hit) or miss, against the pad\'s time',
    drill: 'a bar opens its pad: punch, reaction, speed (?pad=)',
    params: ['pad'],
  },
  {
    id: 'ar-accuracy',
    page: '/ar',
    kind: 'bar',
    hierarchy: 'pad type → hit rate',
    drill: 'a bar opens the type\'s technique in the glossary (#/slovnik?term=)',
    params: ['pad'],
  },
  {
    id: 'an-trend',
    page: '/analyza',
    kind: 'line',
    hierarchy: 'exercise → training (the chosen journal measure)',
    drill: 'a point opens its training (#/analyza?drill=session:)',
    params: ['ex', 'from', 'to', 'metric', 'drill'],
  },
  {
    id: 'an-weekly',
    page: '/analyza',
    kind: 'bar',
    hierarchy: 'week → trained days against the weekly goal',
    drill: 'a week opens its trainings (#/analyza?drill=week:)',
    params: ['ex', 'from', 'to', 'drill'],
  },
  {
    id: 'an-punches',
    page: '/analyza',
    kind: 'bar',
    hierarchy: 'punch kind',
    drill: 'a kind opens the trainings with it (#/analyza?drill=punch:)',
    params: ['ex', 'from', 'to', 'drill'],
  },
  {
    id: 'an-grades',
    page: '/analyza',
    kind: 'bar',
    hierarchy: 'school grade',
    drill: 'a grade opens its trainings (#/analyza?drill=grade:)',
    params: ['ex', 'from', 'to', 'drill'],
  },
  {
    id: 'an-faults',
    page: '/analyza',
    kind: 'bar',
    hierarchy: 'fault, most frequent first',
    drill: 'a fault opens its trainings (#/analyza?drill=fault:)',
    params: ['ex', 'from', 'to', 'drill'],
  },
  {
    id: 'an-biomech',
    page: '/analyza',
    kind: 'line',
    hierarchy: 'exercise → training (a metric of src/biomech/metrics.ts)',
    drill: 'a point opens its training (#/analyza?drill=session:)',
    params: ['ex', 'from', 'to', 'bio', 'drill'],
  },
  {
    id: 'footwork',
    page: '/trenink',
    kind: 'scatter',
    hierarchy: 'time → group (steps, pivots) → move',
    drill: 'the chips under it open each move\'s guide (#/navody?t=)',
    params: [],
  },
  {
    id: 'entity-demo',
    page: '/k',
    kind: 'line',
    hierarchy: 'time → metric → side; threshold lines from the constants',
    drill: 'none: a live stream of the synthetic athlete; metric and side switch, pause, Esc',
    params: ['m', 'side', 'max'],
  },
  {
    id: 'entity-journal',
    page: '/k',
    kind: 'bar',
    hierarchy: 'training → value of the page\'s row',
    drill: 'a bar opens that training\'s page (#/k/session/<id>)',
    params: ['max'],
  },
] as const;

/** The validated 8-slot palette (dark, light). */
export const PALETTE = {
  dark: ['#3987e5', '#d95926', '#199e70', '#c98500', '#d55181', '#008300', '#9085e9', '#e66767'],
  light: ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300', '#6250d6', '#e34948'],
};

export function themeTokens() {
  const dark = document.documentElement.classList.contains('dark');
  return {
    dark,
    ink: dark ? '#e5e7e6' : '#1c1f1d',
    muted: dark ? '#9ca29e' : '#6b716d',
    grid: dark ? '#2f3431' : '#e5e7e6',
    surface: dark ? '#1c1f1d' : '#ffffff',
    accent: dark ? '#d9f63f' : '#728414',
    palette: dark ? PALETTE.dark : PALETTE.light,
  };
}

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export interface Chart {
  chart: echarts.ECharts;
  set(option: EChartsOption): void;
  /** A live update of the data only: merged, no animation, drawn on the next frame. */
  live(option: EChartsOption): void;
  dispose(): void;
}

/** The only door to echarts.init. Returns null for a hidden or zero-width box. */
export function ecInit(el: HTMLElement): Chart | null {
  if (!el.isConnected || el.getBoundingClientRect().width === 0) return null;
  const chart = echarts.init(el, undefined, { renderer: 'canvas' });
  const ro = new ResizeObserver(() => chart.resize());
  ro.observe(el);
  const label = el.getAttribute('aria-label') ?? '';
  return {
    chart,
    set(option) {
      const still = reduced();
      chart.setOption({
        animation: !still,
        animationDuration: 850,
        animationEasing: 'cubicOut',
        animationDelay: (i: number) => Math.min(i * 14, 420),
        animationDurationUpdate: 380,
        aria: { enabled: true, label: { description: label } },
        ...option,
      }, true);
    },
    live(option) {
      chart.setOption({ animation: false, ...option }, { lazyUpdate: true, silent: true });
    },
    dispose() {
      ro.disconnect();
      chart.dispose();
    },
  };
}
