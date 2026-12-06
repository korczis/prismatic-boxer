// ECharts figures rendered server-side to SVG. The option builders are pure: they take series
// the generator measured by running the app's own analysers and engine over the demo athlete,
// and thresholds read from the exported constants.
import * as echarts from 'echarts';
import { BRAND, r, roundSvg } from './svg.mjs';

const HAND = { left: BRAND.series[0], right: BRAND.series[1] };

/** Renders an option to a standalone SVG string. */
export function renderSvg(option, width, height) {
  const chart = echarts.init(null, null, { renderer: 'svg', ssr: true, width, height });
  chart.setOption({ animation: false, backgroundColor: BRAND.bg, ...option });
  const svg = chart.renderToSVGString();
  chart.dispose();
  return roundSvg(svg);
}

const text = (extra = {}) =>
  ({ color: BRAND.muted, fontFamily: BRAND.font, fontSize: 12, ...extra });
const seconds = () => text({ formatter: '{value} s' });
const title = (t, sub, top = 14) => ({
  text: t,
  subtext: sub,
  left: 24,
  top,
  textStyle: { color: BRAND.ink, fontFamily: BRAND.font, fontSize: 17, fontWeight: 700 },
  subtextStyle: text({ fontSize: 12 }),
});
const axis = (name, extra = {}) => ({
  name,
  nameTextStyle: text(),
  axisLabel: text(),
  axisLine: { lineStyle: { color: BRAND.border } },
  splitLine: { lineStyle: { color: BRAND.border, type: 'dashed', opacity: 0.6 } },
  ...extra,
});
const threshold = (name, value, colour) => ({
  name: `${name} ${value}°`,
  yAxis: value,
  lineStyle: { color: colour, type: 'dashed', width: 1.2 },
  label: { formatter: `${name} ${value}°`, color: colour, fontFamily: BRAND.mono, fontSize: 11 },
});
const legend = (data, top = 18) => ({
  data,
  right: 24,
  top,
  textStyle: text({ color: BRAND.ink }),
  itemWidth: 18,
  itemHeight: 8,
});

/**
 * Push-ups: elbow angle of a clean set with the rep thresholds, and the body line of a clean set
 * against a sagging one with the line limit.
 */
export function pushupsOption(d) {
  return {
    title: title('Push-ups: what the elbow and the hips say',
      `${d.reps.length} reps counted at the lockout after a full-depth descent · `
      + 'the body line flags sagging hips'),
    legend: legend(['Elbow angle', 'Body line (clean)', 'Body line (sagging)'], 64),
    grid: [
      { left: 64, right: 150, top: 104, height: 150 },
      { left: 64, right: 150, top: 300, height: 90 },
    ],
    xAxis: [
      axis('', { type: 'value', gridIndex: 0, min: 0, max: d.duration, axisLabel: seconds() }),
      axis('time', {
        type: 'value', gridIndex: 1, min: 0, max: d.duration, axisLabel: seconds(),
      }),
    ],
    yAxis: [
      axis('elbow °', { type: 'value', gridIndex: 0, min: 0, max: 180, interval: 45 }),
      axis('line °', { type: 'value', gridIndex: 1, min: 140, max: 180, interval: 20 }),
    ],
    series: [
      {
        name: 'Elbow angle',
        type: 'line',
        showSymbol: false,
        smooth: false,
        data: d.elbow,
        lineStyle: { color: BRAND.lime, width: 2.5 },
        itemStyle: { color: BRAND.lime },
        areaStyle: { color: BRAND.lime, opacity: 0.06 },
        markLine: {
          symbol: 'none',
          data: [
            threshold('PUSHUP_UP', d.up, BRAND.series[2]),
            threshold('PUSHUP_SHALLOW', d.shallow, BRAND.series[3]),
            threshold('PUSHUP_DOWN', d.down, BRAND.series[7]),
          ],
        },
        markPoint: {
          symbol: 'pin',
          symbolSize: 34,
          itemStyle: { color: BRAND.lime },
          label: { color: BRAND.bg, fontFamily: BRAND.font, fontWeight: 700, fontSize: 11 },
          data: d.reps.map((p, i) => ({ coord: [p.t, p.value], value: i + 1 })),
        },
      },
      {
        name: 'Body line (clean)',
        type: 'line',
        xAxisIndex: 1,
        yAxisIndex: 1,
        showSymbol: false,
        data: d.line,
        lineStyle: { color: BRAND.series[2], width: 2 },
        itemStyle: { color: BRAND.series[2] },
      },
      {
        name: 'Body line (sagging)',
        type: 'line',
        xAxisIndex: 1,
        yAxisIndex: 1,
        showSymbol: false,
        data: d.sag,
        lineStyle: { color: BRAND.series[7], width: 2 },
        itemStyle: { color: BRAND.series[7] },
        markLine: {
          symbol: 'none',
          data: [threshold('PUSHUP_LINE', d.lineLimit, BRAND.series[3])],
        },
      },
    ],
  };
}

/** Arm circles: the unwrapped angle of the arms around the shoulder, forward then backward. */
export function circlesOption(d) {
  const bands = d.phases.map((p) => [
    {
      name: p.direction,
      xAxis: p.from,
      itemStyle: { color: p.direction === 'forward' ? BRAND.lime : BRAND.series[0], opacity: 0.07 },
      label: { color: BRAND.muted, fontFamily: BRAND.mono, fontSize: 11 },
    },
    { xAxis: p.to },
  ]);
  return {
    title: title('Arm circles: one full turn of the arm is one circle',
      'The wrist\'s angle around the shoulder in the body\'s sagittal plane, unwrapped · '
      + 'the sign gives the direction'),
    grid: { left: 72, right: 40, top: 96, bottom: 50 },
    xAxis: axis('time', { type: 'value', min: 0, max: d.duration, axisLabel: seconds() }),
    yAxis: axis('turns', { type: 'value', axisLabel: text({ formatter: '{value}' }) }),
    series: [{
      name: 'Turns',
      type: 'line',
      showSymbol: false,
      data: d.turns,
      lineStyle: { color: BRAND.lime, width: 2.5 },
      markArea: { silent: true, data: bands },
      markPoint: {
        symbol: 'circle',
        symbolSize: 9,
        label: { show: false },
        itemStyle: { color: BRAND.ink, borderColor: BRAND.bg, borderWidth: 2 },
        data: d.circles.map((c) => ({ coord: [c.t, c.turns] })),
      },
    }],
  };
}

/** Shadowboxing: reach of each hand over one combination, punches labelled by kind. */
export function shadowboxOption(d) {
  const punches = (hand) => d.punches.filter((p) => p.hand === hand).map((p) => ({
    coord: [p.t, p.reach],
    value: p.kind,
  }));
  const hand = (name, key) => ({
    name,
    type: 'line',
    showSymbol: false,
    data: d.reach[key],
    lineStyle: { color: HAND[key], width: 2.2 },
    itemStyle: { color: HAND[key] },
    markPoint: {
      symbol: 'roundRect',
      symbolSize: [64, 20],
      symbolOffset: [0, -16],
      itemStyle: { color: HAND[key] },
      label: { color: BRAND.bg, fontFamily: BRAND.font, fontWeight: 700, fontSize: 11 },
      data: punches(key),
    },
  });
  const left = hand('Left hand', 'left');
  left.markLine = {
    symbol: 'none',
    data: [
      {
        yAxis: d.extended,
        lineStyle: { color: BRAND.lime, type: 'dashed' },
        label: {
          formatter: `EXTENDED ${d.extended}`, color: BRAND.lime, fontFamily: BRAND.mono,
          fontSize: 11,
        },
      },
      {
        yAxis: d.retracted,
        lineStyle: { color: BRAND.series[3], type: 'dashed' },
        label: {
          formatter: `RETRACTED ${d.retracted}`, color: BRAND.series[3],
          fontFamily: BRAND.mono, fontSize: 11,
        },
      },
    ],
  };
  return {
    title: title('Shadowboxing: jab, cross, hook, uppercut',
      'Reach = wrist-to-shoulder distance as a share of arm length · straights judged at full '
      + 'extension, hooks and uppercuts by the sweep of a bent arm'),
    legend: legend(['Left hand', 'Right hand'], 64),
    grid: { left: 72, right: 150, top: 110, bottom: 50 },
    xAxis: axis('time', { type: 'value', min: 0, max: d.duration, axisLabel: seconds() }),
    yAxis: axis('reach', { type: 'value', min: 0, max: 1.2, interval: 0.2 }),
    series: [left, hand('Right hand', 'right')],
  };
}

/** The control routine as a stacked bar: measured work and rest per exercise, reps labelled. */
export function accountingOption(d) {
  const names = d.blocks.map((b) => b.name);
  const label = (b) => (b.reps !== null ? `${b.reps} reps · work untimed` : `${b.sets} sets`);
  return {
    title: title('The control routine, accounted by the engine',
      `${r(d.totals.workMs / 1000)} s measured work · ${r(d.totals.restMs / 1000)} s rest · `
      + `${d.totals.reps} reps · ${d.totals.sets} sets · one journal record`),
    legend: legend(['Work', 'Rest'], 18),
    grid: { left: 140, right: 140, top: 86, bottom: 44 },
    xAxis: axis('seconds', { type: 'value' }),
    yAxis: axis('', {
      type: 'category', data: names, inverse: true,
      axisLabel: text({ color: BRAND.ink, fontSize: 13 }),
    }),
    series: [
      {
        name: 'Work',
        type: 'bar',
        stack: 'time',
        barWidth: 26,
        itemStyle: { color: BRAND.lime, borderRadius: [4, 0, 0, 4] },
        label: {
          show: true, color: BRAND.bg, fontFamily: BRAND.font, fontWeight: 700,
          formatter: (p) => (p.value ? `${p.value} s` : ''),
        },
        data: d.blocks.map((b) => r((b.workMs ?? 0) / 1000)),
      },
      {
        name: 'Rest',
        type: 'bar',
        stack: 'time',
        itemStyle: { color: BRAND.series[0], borderRadius: [0, 4, 4, 0] },
        label: {
          show: true,
          position: 'right',
          color: BRAND.muted,
          fontFamily: BRAND.font,
          formatter: (p) => `${p.value} s rest · ${label(d.blocks[p.dataIndex])}`,
        },
        data: d.blocks.map((b) => r(b.restMs / 1000)),
      },
    ],
  };
}

/** A titled time chart of ready-made series, in the figures' shared style. */
export const figure = (d) => ({
  title: title(d.title, d.sub),
  legend: legend(d.series.filter((s) => s.type === 'line').map((s) => s.name), 64),
  grid: { left: 72, right: 60, top: 110, bottom: 50 },
  xAxis: axis('time', { type: 'value', max: 'dataMax', axisLabel: seconds() }),
  yAxis: axis(d.y, { type: 'value' }),
  series: d.series,
});

/** The kernel: a jab's reach, clean, with camera jitter, and through the One Euro filter. */
export function kernelOption(d) {
  const series = (name, data, colour, width, dashed = false) => ({
    name,
    type: 'line',
    showSymbol: false,
    data,
    lineStyle: { color: colour, width, type: dashed ? 'dashed' : 'solid' },
    itemStyle: { color: colour },
  });
  const smooth = series('Smoothed by the kernel', d.smooth, BRAND.lime, 3);
  smooth.markLine = {
    symbol: 'none',
    data: [{
      yAxis: d.extended,
      lineStyle: { color: BRAND.series[3], type: 'dashed' },
      label: {
        formatter: `EXTENDED ${d.extended}`, color: BRAND.series[3], fontFamily: BRAND.mono,
        fontSize: 11,
      },
    }],
  };
  return {
    title: title('The kernel: steadier, not slower',
      `A jab's reach with camera-like jitter · still pose jitter cut ${d.factor}× · `
      + `peak reach clean ${d.peaks.clean}, smoothed ${d.peaks.smooth}`),
    legend: legend(['Clean pose', 'With jitter', 'Smoothed by the kernel'], 64),
    grid: { left: 72, right: 150, top: 110, bottom: 50 },
    xAxis: axis('time', { type: 'value', min: 0, max: d.duration, axisLabel: seconds() }),
    yAxis: axis('reach', { type: 'value', min: 0.2, max: 1.2, interval: 0.2 }),
    series: [
      series('Clean pose', d.clean, BRAND.ink, 1.5, true),
      series('With jitter', d.raw, BRAND.series[7], 1.2),
      smooth,
    ],
  };
}
