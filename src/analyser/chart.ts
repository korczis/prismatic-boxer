// The analyser laboratory's chart: the gauge's signal over the whole run, the parts of the
// programme behind it (a fault's part tinted), the thresholds as levels with their constant's
// name, every count and fault as a mark on the curve, and the moment shown as a cursor. A pure
// function of the run, so a test reads it without a browser.
import type { Tone } from '../biomech/exercise/marks';
import type { LabRun } from './run';

export interface LabChartTheme {
  ink: string;
  muted: string;
  grid: string;
  accent: string;
  /** The colour of a fault: the overlay's own "bad". */
  bad: string;
  /** The tone colours of the overlay, for the curve's points. */
  tone: Record<Tone, string>;
}

const seconds = (ms: number) => Math.round(ms) / 1000;

/** The value of the signal at time t: the last frame at or before it. */
function valueAt(run: LabRun, t: number): number | null {
  let v: number | null = null;
  for (const f of run.frames) {
    if (f.t > t) break;
    if (f.value !== null) v = f.value;
  }
  return v;
}

/** The ECharts option of a run, with the cursor at t (ms). */
export function labOption(run: LabRun, theme: LabChartTheme, t: number): Record<string, unknown> {
  const g = run.gauge;
  const axis = { lineStyle: { color: theme.grid } };
  const label = { color: theme.muted };
  const counts = run.events.filter((e) => e.kind === 'count');
  const faults = run.events.filter((e) => e.kind === 'fault');
  const point = (e: { t: number }) => [seconds(e.t), valueAt(run, e.t)];
  return {
    grid: { left: 44, right: 16, top: 28, bottom: 36 },
    tooltip: { trigger: 'axis', valueFormatter: (v: number) => (v === null || v === undefined
      ? '—' : `${Math.round(v * 10) / 10} ${g?.unit ?? ''}`) },
    legend: { top: 0, textStyle: label, data: [g?.title ?? '', 'Počítá', 'Chyba'] },
    xAxis: { type: 'value', min: 0, max: seconds(run.duration), name: 's', nameTextStyle: label,
      axisLine: axis, axisLabel: label, splitLine: { show: false } },
    yAxis: { type: 'value', min: g?.min, max: g?.max, axisLine: axis, axisLabel: label,
      splitLine: { lineStyle: { color: theme.grid } } },
    series: [
      {
        id: 'signal',
        name: g?.title ?? '',
        type: 'line',
        showSymbol: false,
        connectNulls: false,
        lineStyle: { color: theme.ink, width: 2 },
        itemStyle: { color: theme.ink },
        data: run.frames.map((f) => [seconds(f.t), f.value]),
        markArea: {
          silent: true,
          label: { color: theme.muted, position: 'insideTop' },
          data: run.parts.map((p) => [
            { name: p.label, xAxis: seconds(p.from),
              itemStyle: { color: p.fault ? theme.bad : theme.grid,
                opacity: p.fault ? 0.12 : 0.25 } },
            { xAxis: seconds(p.to) },
          ]),
        },
        markLine: {
          silent: true,
          symbol: 'none',
          label: { color: theme.muted, formatter: '{b}', position: 'insideEndTop' },
          data: [
            ...(g?.ticks ?? []).map((k) => ({ name: k.name, yAxis: k.at,
              lineStyle: { color: theme.muted, type: 'dashed' } })),
            { name: 'teď', xAxis: seconds(t), label: { show: false },
              lineStyle: { color: theme.accent, width: 2, type: 'solid' } },
          ],
        },
      },
      {
        id: 'counts',
        name: 'Počítá',
        type: 'scatter',
        symbolSize: 9,
        itemStyle: { color: theme.tone.ok },
        data: counts.map(point),
      },
      {
        id: 'faults',
        name: 'Chyba',
        type: 'scatter',
        symbol: 'diamond',
        symbolSize: 12,
        itemStyle: { color: theme.bad },
        data: faults.map(point),
      },
    ],
  };
}
