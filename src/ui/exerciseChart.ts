import type { Coach } from '../analysis/coach';
import { JACK_ARMS_DOWN, JACK_ARMS_UP } from '../analysis/jumpingJacks';
import { LUNGE_DOWN, LUNGE_UP } from '../analysis/lunges';
import { PLANK_LINE } from '../analysis/plank';
import type { Exercise } from '../vision/types';
import { ecInit, themeTokens, type Chart } from './charts';
import { esc } from './dom';
import { EXERCISE_NAME } from './labels';

/**
 * The live chart of the exercise in progress, under the counter: the signal the analyser counts
 * from, drawn as the camera (or the demo athlete) feeds it, with the thresholds it is judged
 * against. Which exercises have one, and what it plots, is the table below: an exercise added
 * there gets its chart with no further edit.
 */

/** One line of the chart: what it reads from the coach, in which unit. */
export interface LiveLine {
  name: string;
  unit: '°' | 's' | '/min';
  read: (c: Coach) => number | null;
}

export interface LiveSpec {
  /** What the chart shows, in a sentence, and how to read it. */
  text: string;
  lines: LiveLine[];
  /** Dashed horizontal lines: the thresholds of the first unit's axis. */
  thresholds: Array<{ name: string; value: number }>;
}

export const LIVE: Partial<Record<Exercise, LiveSpec>> = {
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
      { name: 'Výdrž', unit: 's', read: (c) => Math.floor(c.plank.snapshot().heldMs / 1000) },
    ],
    thresholds: [{ name: 'rovná linie', value: PLANK_LINE }],
  },
};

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
    this.spec.lines.forEach((l, i) => this.values[i].push(l.read(c)));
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
    grid: { left: 36, right: units.length > 1 ? 36 : 10, top: 32, bottom: 24 },
    xAxis: { type: 'value', min: 'dataMin', max: 'dataMax', axisLabel: { color: tok.muted,
      formatter: (v: number) => `${Math.round(v)} s` }, splitLine: { show: false } },
    yAxis: units.map((u, i) => ({
      type: 'value', name: u, nameTextStyle: { color: tok.muted }, position: i ? 'right' : 'left',
      axisLabel: { color: tok.muted }, splitLine: { show: i === 0, lineStyle: { color: tok.grid,
        type: 'dashed' } },
    })),
    series: s.spec.lines.map((l, i) => ({
      type: 'line', name: l.name, showSymbol: false, yAxisIndex: units.indexOf(l.unit),
      data: s.t.map((t, k) => [t, s.values[i][k]]),
      ...(i === 0 ? { markLine: { symbol: 'none', silent: true, lineStyle: { type: 'dashed',
        color: tok.muted }, label: { color: tok.muted, formatter: '{b}' },
      data: s.spec.thresholds.map((x) => ({ name: x.name, yAxis: x.value })) } } : {}),
    })),
  };
}

/**
 * Mounts the live chart into `host`: shown for an exercise with a LIVE entry, hidden otherwise.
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
        const spec = exercise ? LIVE[exercise] : undefined;
        host.hidden = !spec;
        host.dataset.exercise = spec ? exercise! : '';
        if (!spec) return;
        host.innerHTML = `<p class="text-sm font-semibold text-gray-900 dark:text-white">Průběh:
          ${esc(EXERCISE_NAME[exercise!])}</p>
          <p class="mb-2 text-sm text-gray-600 dark:text-gray-300">${esc(spec.text)}</p>
          <div class="h-48 w-full" data-chart="exercise-live" role="img"
            aria-label="${esc(`Živý graf: ${spec.lines.map((l) => l.name).join(', ')}`)}"></div>`;
        series = new LiveSeries(spec);
      }
      if (!c || !series || !series.push(c, t)) return;
      chart ??= ecInit(host.querySelector<HTMLElement>('[data-chart]')!);
      host.dataset.samples = String(series.t.length);
      chart?.live(liveOption(series));
    },
    dispose: close,
  };
}
