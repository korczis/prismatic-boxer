// The two cards under the live cards: the weekly load from a journal (the demo athlete's at
// build time, the visitor's own when this browser has one) and the threshold gauge of the
// training overlay, fed by the synthetic athlete through the real coach.
import { Coach } from '../analysis/coach';
import { gaugeX, TONE_CLASS } from '../biomech/exercise/draw';
import { OVERLAYS } from '../biomech/exercise/index';
import type { Mark } from '../biomech/exercise/marks';
import { pose, type Motion } from '../demo/synth';
import type { Week } from '../store/analyses';
import { plural } from '../ui/format';
import type { Exercise, PoseFrame } from '../vision/types';

export const INSIGHT = {
  demo: 'Ukázková data syntetického sportovce',
  own: 'Tvůj deník v tomto prohlížeči',
  replay: 'Ukázka: syntetický sportovec, skutečný analyzátor',
};

/** Bars of trained days per week against the goal, with the sentence that says the same. */
export function loadHtml(weeks: readonly Week[], goal: number, own: boolean): string {
  const trainings = weeks.reduce((n, w) => n + w.trainings, 0);
  const met = weeks.filter((w) => w.met).length;
  const bars = weeks.map((w) => `<span data-days="${w.days}" class="w-full rounded-t `
    + `${w.met ? 'bg-primary-500' : 'bg-gray-400 dark:bg-gray-600'}" `
    + `style="height: ${Math.max(4, (w.days / 7) * 100).toFixed(0)}%"></span>`).join('');
  return `<span class="mb-3 block text-sm font-semibold text-gray-700 dark:text-gray-300">`
    + `${own ? INSIGHT.own : INSIGHT.demo}</span>`
    + '<span class="relative mb-3 flex h-28 items-end gap-1" aria-hidden="true">'
    + `${bars}<span class="absolute inset-x-0 border-t-2 border-dashed border-gray-500" `
    + `style="bottom: ${((goal / 7) * 100).toFixed(0)}%"></span></span>`
    + '<span class="block text-sm text-gray-600 dark:text-gray-400">'
    + `${plural(trainings, 'trénink', 'tréninky', 'tréninků')} za `
    + `${plural(weeks.length, 'týden', 'týdny', 'týdnů')}; týdenní cíl (${goal}× týdně, `
    + `čárkovaně) splněný ${met}×.</span>`;
}

export type Gauge = Extract<Mark, { kind: 'gauge' }>;
const FPS = 30;

/** The gauge of an exercise at each moment of a replay: the marks the training overlay draws. */
export function gaugeReplay(ex: Exercise, motion: Motion): (t: number) => Gauge {
  const coach = new Coach(ex);
  coach.begin(0);
  let frame: PoseFrame = pose(motion, 0, 0)!;
  let fed = 0;
  return (t) => {
    for (; fed <= t; fed += 1000 / FPS) {
      frame = pose(motion, fed, fed)!;
      coach.update(frame, fed);
    }
    const of = (k: 'x' | 'y' | 'visibility') => frame.image.map((l) => l[k] ?? 0);
    return OVERLAYS[ex].marks({ pose: { x: of('x'), y: of('y'), vis: of('visibility') }, frame,
      coach, count: coach.counts(ex).count, ppm: 1, s: 1 })
      .find((m): m is Gauge => m.kind === 'gauge')!;
  };
}

const value = (v: number) => v.toLocaleString('cs-CZ', { maximumFractionDigits: 2 });

/** The gauge as HTML: its zones, a line at each threshold, the value, and the thresholds named. */
export function gaugeHtml(g: Gauge): string {
  const x = (v: number) => gaugeX(v, g.min, g.max, 0, 100);
  return '<span class="mb-2 flex flex-wrap justify-between gap-x-3 font-semibold text-gray-900 '
    + `dark:text-white"><span class="tabular-nums" data-testid="gauge-value">${g.title} `
    + `${g.value === null ? '–' : `${Math.round(g.value)} ${g.unit}`}</span>`
    + `<span data-testid="gauge-status">${g.status}</span></span>`
    + '<span class="relative mb-3 block h-6 overflow-hidden rounded bg-gray-200 dark:bg-gray-700" '
    + 'aria-hidden="true">'
    + g.zones.map((z) => `<span class="absolute inset-y-0 opacity-60 ${TONE_CLASS[z.tone]}" `
      + `style="left: ${x(z.from)}%; width: ${x(z.to) - x(z.from)}%"></span>`).join('')
    + g.ticks.map((t) => '<span class="absolute inset-y-0 w-px bg-gray-900 dark:bg-white" '
      + `style="left: ${x(t.at)}%"></span>`).join('')
    + (g.value === null ? '' : '<span class="absolute inset-y-0 -ml-1 w-2 rounded bg-gray-950 '
      + `dark:bg-white" style="left: ${x(g.value)}%"></span>`)
    + '</span><span class="block text-sm text-gray-600 [overflow-wrap:anywhere] '
    + `dark:text-gray-400">Prahy: ${g.ticks.map((t) => `${t.name} ${value(t.at)}`).join(', ')} `
    + `(${g.unit})</span>`;
}

/** How far into the replay a still gauge stands (ms). */
export const GAUGE_STILL_MS = 1500;
