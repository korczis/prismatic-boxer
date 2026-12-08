import type { CoachEvent } from '../analysis/coach';
import { FOOTWORK_KINDS, TECHNIQUES, type FootworkKind } from '../analysis/techniques';
import { GROUP_TITLE } from '../guides/techniques';
import { ecInit, themeTokens, type Chart } from './charts';
import { esc } from './dom';
import { href } from './router';
import { maxButton } from './viz-frame';

/**
 * The live step and pivot timeline of the training view: every footwork move and pivot the feet
 * made in the last TIMELINE_SPAN, one row and colour per group (steps, pivots), with now at the
 * right edge: the marks drift left as time passes and drop off. The chips under it are the same
 * moves as links to their guides; nothing shows while there is no move in the span, so a desk
 * camera that never sees the feet shows nothing.
 */

/** How far back the timeline reaches (ms). */
export const TIMELINE_SPAN = 30_000;
/** How many of the latest moves are listed as chips under the chart. */
export const TIMELINE_CHIPS = 6;
/** How often the marks drift (ms). */
export const TIMELINE_TICK = 1000;

export interface TimedMove {
  t: number;
  move: FootworkKind;
}

/** The moves still inside the span at `now`. */
export const inSpan = (moves: readonly TimedMove[], now: number): TimedMove[] =>
  moves.filter((m) => now - m.t <= TIMELINE_SPAN);

const ROWS = ['footwork', 'pivot'] as const;
const rowOf = (move: FootworkKind) => ROWS.indexOf(
  TECHNIQUES.find((t) => t.footwork === move)!.group as (typeof ROWS)[number]);
const nameOf = (move: FootworkKind) => TECHNIQUES.find((t) => t.footwork === move)!.name;

/** The chart's marks: seconds before `now` across, the move's group up. */
export const marks = (moves: readonly TimedMove[], now: number, colours: readonly string[]) =>
  moves.map((m) => ({ name: nameOf(m.move), value: [(m.t - now) / 1000, rowOf(m.move)],
    itemStyle: { color: colours[rowOf(m.move)] } }));

export function footworkTimeline(el: HTMLElement) {
  let moves: TimedMove[] = [];
  let now = 0;
  let drawn = 0;
  let chart: Chart | null = null;
  const paint = () => {
    drawn = now;
    el.hidden = moves.length === 0;
    if (el.hidden) return;
    if (!el.firstElementChild) {
      el.innerHTML = `<div class="flex items-center justify-between gap-2">
          <p class="text-sm font-semibold text-gray-900 dark:text-white">Kroky a otočky za
            posledních ${TIMELINE_SPAN / 1000} s</p>
          ${maxButton('footwork', 'Kroky a otočky', el.classList.contains('viz-max'))}</div>
        <div data-chart="footwork" data-testid="footwork-chart" class="h-28 w-full"
          role="img"></div>
        <ul data-bind="footwork-chips" class="mt-2 flex flex-wrap gap-2"></ul>`;
    }
    const box = el.querySelector<HTMLElement>('[data-chart="footwork"]')!;
    box.setAttribute('aria-label', `Kroky a otočky: ${moves.length}, naposledy ${nameOf(
      moves[moves.length - 1].move)}`);
    chart ??= ecInit(box);
    const k = themeTokens();
    chart?.set({
      grid: { left: 64, right: 12, top: 6, bottom: 22 },
      tooltip: { trigger: 'item', formatter: '{b}' },
      xAxis: { type: 'value', min: -TIMELINE_SPAN / 1000, max: 0, splitNumber: 6,
        axisLabel: { color: k.muted, formatter: '{value} s' },
        splitLine: { lineStyle: { color: k.grid } } },
      yAxis: { type: 'category', data: ROWS.map((g) => GROUP_TITLE[g]),
        axisLabel: { color: k.ink }, axisLine: { lineStyle: { color: k.grid } } },
      series: [{
        type: 'scatter', symbolSize: 14,
        data: marks(moves, now, k.palette),
      }],
    });
    el.querySelector<HTMLElement>('[data-bind="footwork-chips"]')!.innerHTML = moves
      .slice(-TIMELINE_CHIPS).reverse().map((m) => `<li><a href="${esc(href('/navody',
        { t: m.move }))}" data-testid="footwork-chip" data-move="${m.move}"
        class="inline-flex min-h-11 items-center rounded-md bg-gray-100 px-3 text-sm
        font-medium text-gray-800 underline decoration-dotted underline-offset-4
        dark:bg-gray-700 dark:text-gray-200">${esc(nameOf(m.move))}</a></li>`).join('');
  };
  return {
    /** The time of the frame about to be read: the right edge of the chart. */
    tick(t: number): void {
      now = t;
      if (!moves.length || now - drawn < TIMELINE_TICK) return;
      const kept = inSpan(moves, now);
      const dropped = kept.length < moves.length;
      moves = kept;
      if (dropped) paint();
      drawn = now;
      chart?.live({ series: [{ data: marks(moves, now, themeTokens().palette) }] });
    },
    note(e: CoachEvent): void {
      if (e.type !== 'technique' || !FOOTWORK_KINDS.includes(e.label as FootworkKind)) return;
      moves = inSpan([...moves, { t: now, move: e.label as FootworkKind }], now);
      paint();
    },
    reset(): void {
      moves = [];
      chart?.dispose();
      chart = null;
      el.innerHTML = '';
      paint();
    },
    dispose(): void {
      chart?.dispose();
      chart = null;
    },
  };
}
