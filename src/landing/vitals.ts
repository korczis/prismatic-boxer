import { ArmCircleAnalyzer, sagittal } from '../analysis/armCircles';
import { wrapPi } from '../analysis/geometry';
import {
  PUSHUP_DOWN, PUSHUP_SHALLOW, PUSHUP_UP, PushupAnalyzer,
} from '../analysis/pushups';
import { pose, type Motion } from '../demo/synth';
import { STORY } from './story';
import { themeById } from '../theme/themes';

/** [seconds, value] points; events as [seconds, value, label]. */
export type Point = [number, number];

export interface ElbowVitals {
  series: Point[];
  reps: Point[];
}

export interface CircleVitals {
  /** Unwrapped arm angle in turns: rising forward, falling backward. */
  series: Point[];
  circles: Array<{ at: Point; direction: 'forward' | 'backward' }>;
}

function frames(plan: Array<{ motion: Motion; ms: number }>, fps: number) {
  const out: Array<{ t: number; f: ReturnType<typeof pose> }> = [];
  let start = 0;
  for (const seg of plan) {
    for (let local = 0; local < seg.ms; local += 1000 / fps) {
      out.push({ t: start + local, f: pose(seg.motion, local, start + local) });
    }
    start += seg.ms;
  }
  return out;
}

const round = (x: number, k = 100) => Math.round(x * k) / k;

/** Elbow angle of push-ups through the real analyser, with its reps. */
export function elbowVitals(ms = 20000, fps = 30): ElbowVitals {
  const a = new PushupAnalyzer();
  const series: Point[] = [];
  const reps: Point[] = [];
  for (const { t, f } of frames([{ motion: 'pushups', ms }], fps)) {
    const events = a.update(f);
    const angle = a.snapshot().elbowAngle!;
    series.push([round(t / 1000), round(angle, 10)]);
    for (const e of events) if (e.type === 'rep') reps.push([round(t / 1000), round(angle, 10)]);
  }
  return { series, reps };
}

/** The arms' angle in the sagittal plane, unwrapped, forward then backward. */
export function circleVitals(msEach = 5200, fps = 30): CircleVitals {
  const a = new ArmCircleAnalyzer();
  const series: Point[] = [];
  const circles: CircleVitals['circles'] = [];
  let turns = 0;
  let prev: number | null = null;
  const plan = [
    { motion: 'circlesForward' as const, ms: msEach },
    { motion: 'circlesBackward' as const, ms: msEach },
  ];
  for (const { t, f } of frames(plan, fps)) {
    const theta = sagittal(f!)!.theta;
    if (prev !== null) turns += wrapPi(theta - prev) / (2 * Math.PI);
    prev = theta;
    const at: Point = [round(t / 1000), round(turns)];
    series.push(at);
    for (const e of a.update(f)) {
      if (e.type === 'circle') circles.push({ at, direction: e.direction });
    }
  }
  return { series, circles };
}

/** The theme a chart is drawn in: dark or not, and which theme of the registry. */
export interface ChartTheme {
  dark: boolean;
  /** A theme of src/theme/themes.ts; without one, the dark or the light theme. */
  theme?: string;
}

/** The theme's ECharts tokens (src/theme/themes.ts): ink, axes, the accent line, palette slots
 *  1-3. */
export function tokens(t: ChartTheme) {
  const c = (themeById(t.theme ?? '') ?? themeById(t.dark ? 'dark' : 'light')!).chart;
  return {
    ink: c.ink, muted: c.muted, grid: c.grid, line: c.accent,
    a: c.palette[0], b: c.palette[1], c: c.palette[2],
  };
}

/** The name a chart box records for the theme it drew. */
export const renderedAs = (t: ChartTheme): string => t.theme ?? (t.dark ? 'dark' : 'light');

const axisStyle = (k: ReturnType<typeof tokens>) => ({
  axisLine: { lineStyle: { color: k.grid } },
  axisLabel: { color: k.muted },
  splitLine: { lineStyle: { color: k.grid, type: 'dashed' as const } },
  nameTextStyle: { color: k.muted },
});

/** ECharts option: elbow angle with the analyser's thresholds as mark lines. */
export function elbowOption(v: ElbowVitals, theme: ChartTheme) {
  const k = tokens(theme);
  const s = STORY.vitals.elbow;
  // Labels alternate ends so the close thresholds (up and shallow) never overlap.
  const mark = (value: number, name: string, color: string, end: boolean) => ({
    yAxis: value,
    name,
    lineStyle: { color, type: 'dashed' as const, width: 1.5 },
    label: {
      formatter: `${name} {c}°`,
      color,
      position: end ? 'insideEndTop' as const : 'insideStartTop' as const,
    },
  });
  return {
    backgroundColor: 'transparent',
    textStyle: { color: k.ink },
    grid: { left: 44, right: 16, top: 24, bottom: 36 },
    tooltip: { trigger: 'axis' as const },
    xAxis: { type: 'value' as const, name: STORY.vitals.axisTime, ...axisStyle(k) },
    yAxis: {
      type: 'value' as const, name: STORY.vitals.axisAngle, min: 0, max: 180, ...axisStyle(k),
    },
    series: [
      {
        name: s.series,
        type: 'line' as const,
        showSymbol: false,
        data: v.series,
        lineStyle: { color: k.line, width: 2 },
        itemStyle: { color: k.line },
        markLine: {
          symbol: 'none',
          silent: true,
          data: [
            mark(PUSHUP_UP, s.up, k.c, true),
            mark(PUSHUP_SHALLOW, s.shallow, k.b, false),
            mark(PUSHUP_DOWN, s.down, k.a, true),
          ],
        },
        markPoint: {
          symbol: 'pin',
          symbolSize: 34,
          itemStyle: { color: k.a },
          label: { color: '#fff', fontSize: 10 },
          data: v.reps.map((p, i) => ({ coord: p, value: i + 1, name: s.rep })),
        },
      },
    ],
  };
}

/** ECharts option: unwrapped arm angle in turns, circles marked by direction. */
export function circlesOption(v: CircleVitals, theme: ChartTheme) {
  const k = tokens(theme);
  const s = STORY.vitals.circles;
  const point = (c: CircleVitals['circles'][number]) => ({
    coord: c.at,
    value: c.direction === 'forward' ? '↻' : '↺',
    name: c.direction === 'forward' ? s.forward : s.backward,
    itemStyle: { color: c.direction === 'forward' ? k.c : k.b },
  });
  return {
    backgroundColor: 'transparent',
    textStyle: { color: k.ink },
    grid: { left: 44, right: 16, top: 24, bottom: 36 },
    tooltip: { trigger: 'axis' as const },
    xAxis: { type: 'value' as const, name: STORY.vitals.axisTime, ...axisStyle(k) },
    yAxis: { type: 'value' as const, name: STORY.vitals.turns, ...axisStyle(k) },
    series: [
      {
        name: s.series,
        type: 'line' as const,
        showSymbol: false,
        data: v.series,
        lineStyle: { color: k.line, width: 2 },
        itemStyle: { color: k.line },
        markPoint: { symbol: 'circle', symbolSize: 18, data: v.circles.map(point) },
      },
    ],
  };
}
