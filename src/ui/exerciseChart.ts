import { CIRCLING_SPEED } from '../analysis/armCircles';
import type { Coach } from '../analysis/coach';
import { evidenceOf, evidenceText, poseRate } from '../biomech/evidence';
import { metric } from '../biomech/metrics';
import { JACK_ARMS_DOWN, JACK_ARMS_UP } from '../analysis/jumpingJacks';
import { LUNGE_DOWN, LUNGE_UP } from '../analysis/lunges';
import { PLANK_LINE } from '../analysis/plank';
import { PUSHUP_DOWN, PUSHUP_LINE, PUSHUP_UP } from '../analysis/pushups';
import { SQUAT_DOWN, SQUAT_UP } from '../analysis/squats';
import type { Exercise } from '../vision/types';
import { ecInit, themeTokens, type Chart } from './charts';
import { esc } from './dom';
import { EXERCISE_NAME } from './labels';
import { maxButton } from './viz-frame';

/**
 * The live chart of the exercise in progress, under the counter: the signal the analyser counts
 * from, drawn as the camera (or the demo athlete) feeds it, with the thresholds it is judged
 * against. What each exercise plots is the table below; the type refuses an exercise without one.
 */

/** Radians per second as circles per minute. */
const perMinute = (speed: number) => Math.abs(speed) * 60 / (2 * Math.PI);

/** One line of the chart: what it reads from the coach, in which unit. */
export interface LiveLine {
  name: string;
  unit: '°' | 's' | '/min' | '/100';
  read: (c: Coach) => number | null;
  /** The metric the line shows (src/biomech/metrics.ts): its class and error label the chart,
   *  and the line stays empty where the camera is too slow for it or its error too large. */
  metric?: string;
}

export interface LiveSpec {
  /** What the chart shows, in a sentence, and how to read it. */
  text: string;
  lines: LiveLine[];
  /** Dashed horizontal lines: the thresholds of the first unit's axis. */
  thresholds: Array<{ name: string; value: number }>;
}

export const LIVE: Record<Exercise, LiveSpec> = {
  pushups: {
    text: 'Úhel v lokti a linie těla. Klik se počítá, když loket klesne pod spodní čáru a pak se '
      + 'propne nad čáru „nahoře“; linie těla má zůstat nad čárou „rovné tělo“.',
    lines: [
      { name: 'Loket', unit: '°', read: (c) => c.pushups.snapshot().elbowAngle },
      { name: 'Linie těla', unit: '°', read: (c) => c.pushups.snapshot().bodyLine },
    ],
    thresholds: [{ name: 'rovné tělo', value: PUSHUP_LINE }, { name: 'nahoře', value: PUSHUP_UP },
      { name: 'dole', value: PUSHUP_DOWN }],
  },
  armCircles: {
    text: 'Jak rychle se paže právě točí a průměrné tempo posledních kruhů, obojí v kruzích za '
      + 'minutu. Pod čárou jsou paže pro analyzátor skoro v klidu.',
    lines: [
      { name: 'Rychlost', unit: '/min', read: (c) => perMinute(c.armCircles.snapshot().speed),
        metric: 'circlingSpeed' },
      { name: 'Tempo', unit: '/min', read: (c) => c.armCircles.snapshot().rpm },
    ],
    thresholds: [{ name: 'krouží', value: Math.round(perMinute(CIRCLING_SPEED)) }],
  },
  shadowbox: {
    text: 'Tempo v úderech za minutu z posledních úderů a známka techniky posledního úderu (0 až '
      + '100). Když tempo roste a známka padá, zpomal.',
    lines: [
      { name: 'Tempo', unit: '/min', read: (c) => c.shadowbox.snapshot().ppm },
      { name: 'Technika', unit: '/100', read: (c) => c.shadowbox.snapshot().lastScore },
    ],
    thresholds: [],
  },
  squats: {
    text: 'Úhel v koleni. Dřep se počítá, když koleno klesne pod spodní čáru a pak se propne nad '
      + 'horní.',
    lines: [{ name: 'Koleno', unit: '°', read: (c) => c.squats.snapshot().kneeAngle }],
    thresholds: [{ name: 'stoj', value: SQUAT_UP }, { name: 'hloubka', value: SQUAT_DOWN }],
  },
  lunges: {
    text: 'Úhel v kolenou, levé a pravé. Výpad se počítá, když přední koleno klesne pod spodní '
      + 'čáru a pak se obě kolena propnou nad horní.',
    lines: [
      { name: 'Levé koleno', unit: '°', read: (c) => c.lunges.snapshot().kneeAngles.left },
      { name: 'Pravé koleno', unit: '°', read: (c) => c.lunges.snapshot().kneeAngles.right },
    ],
    thresholds: [{ name: 'stoj', value: LUNGE_UP }, { name: 'hloubka', value: LUNGE_DOWN }],
  },
  jumpingJacks: {
    text: 'Zdvih paží od visu (0° ruce dole, 180° nad hlavou) a tempo v panácích za minutu. '
      + 'Panák se počítá, když paže projdou nad horní čáru a zpět pod spodní, s nohama od sebe.',
    lines: [
      { name: 'Paže', unit: '°', read: (c) => c.jumpingJacks.snapshot().arms },
      { name: 'Tempo', unit: '/min', read: (c) => c.jumpingJacks.snapshot().perMinute },
    ],
    thresholds: [{ name: 'nahoře', value: JACK_ARMS_UP }, { name: 'dole', value: JACK_ARMS_DOWN }],
  },
  plank: {
    text: 'Linie rameno–bok–kotník ve stupních a sekundy výdrže. Čas roste, jen dokud je linie '
      + 'nad čárou; když klesne pod ni, čas stojí.',
    lines: [
      { name: 'Linie těla', unit: '°', read: (c) => c.plank.snapshot().bodyLine },
      { name: 'Výdrž', unit: 's', read: (c) => Math.floor(c.heldMs / 1000) },
    ],
    thresholds: [{ name: 'rovná linie', value: PLANK_LINE }],
  },
};

/** Whether a line is left empty at a pose rate: too slow for its metric, or no information. */
const hiddenAt = (l: LiveLine, fps: number) => {
  if (!l.metric) return false;
  const ev = evidenceOf(metric(l.metric), fps);
  return ev.slow || ev.uninformative;
};

/** What the chart's labelled lines may claim at a pose rate (src/biomech/evidence.ts). */
export function liveEvidence(spec: LiveSpec, fps = poseRate()): string {
  return spec.lines.map((l) => {
    const said = l.metric ? evidenceText(evidenceOf(metric(l.metric), fps)) : null;
    return said ? `${l.name}: ${said.cs}` : '';
  }).filter(Boolean).join(' · ');
}

/** How often the chart samples the stream (ms) and how much it keeps (s). */
export const LIVE_EVERY_MS = 200;
export const LIVE_WINDOW_S = 30;

/** The samples of the live chart: one ring per line, times in seconds. */
export class LiveSeries {
  readonly t: number[] = [];
  readonly values: Array<Array<number | null>>;
  private last = -Infinity;

  constructor(readonly spec: LiveSpec) {
    this.values = spec.lines.map(() => []);
  }

  /** Takes a sample from the coach at time t (ms), at most every LIVE_EVERY_MS. */
  push(c: Coach, t: number): boolean {
    if (t - this.last < LIVE_EVERY_MS) return false;
    this.last = t;
    this.t.push(t / 1000);
    const fps = poseRate();
    this.spec.lines.forEach((l, i) => this.values[i].push(hiddenAt(l, fps) ? null : l.read(c)));
    while (this.t.length && this.t[0] < t / 1000 - LIVE_WINDOW_S) {
      this.t.shift();
      for (const v of this.values) v.shift();
    }
    return true;
  }
}

/** The chart option of a series: one y axis per unit, thresholds on the first. */
export function liveOption(s: LiveSeries, tok = themeTokens()) {
  const units = [...new Set(s.spec.lines.map((l) => l.unit))];
  return {
    color: tok.palette,
    tooltip: { trigger: 'axis', valueFormatter: (v: number) => (v === null ? '—' : String(
      Math.round(v))) },
    legend: { textStyle: { color: tok.ink }, top: 0 },
    grid: { left: 36, right: units.length > 1 ? 36 : 64, top: 32, bottom: 24 },
    xAxis: { type: 'value', min: 'dataMin', max: 'dataMax', axisLabel: { color: tok.muted,
      hideOverlap: true, formatter: (v: number) => `${Math.round(v)} s` },
    splitLine: { show: false } },
    yAxis: units.map((u, i) => ({
      type: 'value', name: u, nameTextStyle: { color: tok.muted }, position: i ? 'right' : 'left',
      axisLabel: { color: tok.muted }, splitLine: { show: i === 0, lineStyle: { color: tok.grid,
        type: 'dashed' } },
    })),
    series: s.spec.lines.map((l, i) => ({
      type: 'line', name: l.name, showSymbol: false, yAxisIndex: units.indexOf(l.unit),
      data: s.t.map((t, k) => [t, s.values[i][k]]),
      ...(i === 0 ? { markLine: { symbol: 'none', silent: true, lineStyle: { type: 'dashed',
        color: tok.muted }, label: { color: tok.ink,
        formatter: '{b}', position: units.length > 1 ? 'insideEndTop' : 'end' },
      data: s.spec.thresholds.map((x) => ({ name: x.name, yAxis: x.value })) } } : {}),
    })),
  };
}

/**
 * Mounts the live chart into `host`: shown while an exercise is in progress, hidden otherwise.
 * update() is called with every frame; it samples, and redraws only when it took a sample.
 */
export function liveExerciseChart(host: HTMLElement) {
  let ex: Exercise | null = null;
  let series: LiveSeries | null = null;
  let chart: Chart | null = null;
  const close = () => {
    chart?.dispose();
    chart = null;
    series = null;
  };
  return {
    update(c: Coach | null, exercise: Exercise | null, t: number): void {
      if (exercise !== ex) {
        ex = exercise;
        close();
        const spec = exercise && LIVE[exercise];
        host.hidden = !spec;
        host.dataset.exercise = spec ? exercise! : '';
        if (!spec) return;
        host.innerHTML = `<div class="flex items-center justify-between gap-2">
            <p class="text-sm font-semibold text-gray-900 dark:text-white">Průběh:
              ${esc(EXERCISE_NAME[exercise!])}</p>
            ${maxButton('exercise-live', EXERCISE_NAME[exercise!],
              host.classList.contains('viz-max'))}</div>
          <p class="mb-2 text-sm text-gray-600 dark:text-gray-300">${esc(spec.text)}</p>
          <p class="mb-2 text-xs text-gray-600 dark:text-gray-400" data-ev-live
            data-testid="exercise-live-evidence">${esc(liveEvidence(spec))}</p>
          <div class="h-48 w-full" data-chart="exercise-live" role="img"
            aria-label="${esc(`Živý graf: ${spec.lines.map((l) => l.name).join(', ')}`)}"></div>`;
        series = new LiveSeries(spec);
      }
      if (!c || !series || !series.push(c, t)) return;
      chart ??= ecInit(host.querySelector<HTMLElement>('[data-chart]')!);
      host.dataset.samples = String(series.t.length);
      const note = host.querySelector<HTMLElement>('[data-ev-live]');
      const said = liveEvidence(series.spec);
      if (note && note.textContent !== said) note.textContent = said;
      chart?.live(liveOption(series));
    },
    dispose: close,
  };
}
