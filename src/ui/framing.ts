import type { Badge } from '../biomech/exercise/draw';
import { intlTag } from '../i18n/locale';
import { t } from '../i18n/t';
import { assessFraming, GROUPS, JOINT_GROUPS, REACH_SLACK, type Framing } from '../vision/framing';
import { FULL, type Fit } from '../vision/fit';
import { EXERCISES, type PoseFrame } from '../vision/types';
import { esc, icon } from './dom';
import { ADVICE_TEXT, EXERCISE_NAME, JOINT_TEXT } from './labels';

/** How often the overlay is redrawn at most (ms). */
export const FRAMING_PAINT_MS = 150;

const TONE = {
  ok: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300',
  warn: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-300',
  off: 'bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-300',
};

/** The arm reach of one judgement, as ellipses over the picture. */
const reachSvg = (f: Framing): string => f.reach.map((r) => `<ellipse
  cx="${(r.cx * 100).toFixed(1)}" cy="${(r.cy * 100).toFixed(1)}" rx="${(r.rx * 100).toFixed(1)}"
  ry="${(r.ry * 100).toFixed(1)}" fill="none" stroke-width="2" stroke-dasharray="6 5"
  vector-effect="non-scaling-stroke" data-testid="framing-reach" data-side="${r.side}"
  data-fits="${r.overflow <= REACH_SLACK}" class="${r.overflow <= REACH_SLACK
    ? 'stroke-green-400' : 'stroke-red-500'}"/>`).join('');

/**
 * What the picture suffices for, and the joints seen. `over` the picture a phone gets a short
 * form; below it there is room for everything.
 */
function detailsHtml(f: Framing, over: boolean): string {
  const chips = GROUPS.map((g) => {
    const n = f.seen[g];
    const confidence = f.confidence[g];
    const all = JOINT_GROUPS[g].length;
    const tone = n === all ? TONE.ok : n > 0 ? TONE.warn : TONE.off;
    const value = confidence === null ? t('diagnostics.noData')
      : `${Math.round(confidence * 100)} %`;
    return `<span class="rounded-md px-2 py-0.5 text-xs font-medium ${tone}" data-joint="${g}"
      data-seen="${n}" data-confidence="${confidence === null ? '' : confidence.toFixed(2)}"
      title="${esc(t('diagnostics.modelConfidence', { value }))}">
      ${esc(JOINT_TEXT[g])}${all > 1 ? ` ${n}/${all}` : ''}${confidence === null ? ''
        : ` · ${Math.round(confidence * 100)} %`}</span>`;
  }).join('');
  // A phone's picture is small: one line over it names what is missing, cut with an ellipsis.
  // One of a pair is enough from the side, so only a pair with neither seen is missing.
  const unseen = over ? GROUPS.filter((g) => f.seen[g] === 0)
    .map((g) => JOINT_TEXT[g].toLowerCase()).join(', ') : '';
  const fits = EXERCISES.filter((ex) => f.missing[ex].length === 0);
  const handMissing = [...new Set([
    ...f.missing.armCircles,
    ...f.missing.shadowbox,
  ])];
  const handReadiness = handMissing.length
    ? t('diagnostics.handsMissing', { joints: new Intl.ListFormat(intlTag(), {
      type: 'conjunction' }).format(handMissing.map((g) => JOINT_TEXT[g].toLowerCase())) })
    : t('diagnostics.handsReady');
  const names = fits.length === EXERCISES.length ? 'všechny cviky'
    : fits.map((ex) => EXERCISE_NAME[ex]).join(', ');
  return `<p class="w-fit max-w-full rounded-md bg-gray-900/70 px-2 py-0.5 text-xs text-white${
    over ? ' truncate sm:whitespace-normal' : ''}"
      data-testid="framing-fits" data-fits="${fits.join(' ')}">${fits.length
      ? `Stačí pro: ${esc(names)}`
      : 'Zatím nestačí pro žádný cvik'}</p>
    <p class="w-fit max-w-full rounded-md bg-gray-900/80 px-2 py-0.5 text-xs text-white"
      data-testid="framing-hand-readiness" data-ready="${handMissing.length === 0}">
      ${esc(handReadiness)}</p>
    ${unseen ? `<p class="w-fit max-w-full truncate rounded-md px-2 py-0.5 text-xs font-medium
      sm:hidden ${TONE.warn}" data-testid="framing-unseen">Nevidím: ${esc(unseen)}</p>` : ''}
    <div class="${over ? 'hidden sm:flex' : 'flex'} flex-wrap gap-1"
      data-testid="framing-joints">${chips}</div>`;
}

const SHELL = `<svg class="absolute inset-0 h-full w-full" preserveAspectRatio="none"
    aria-hidden="true"></svg>
  <div class="absolute inset-x-2 top-2 flex flex-wrap items-start gap-2">
    <span data-testid="framing-advice" role="status"></span>
  </div>`;
const DETAILS = '<div class="absolute inset-x-2 bottom-2 flex flex-col gap-1"></div>';

/**
 * The framing guide over the video: judges and repaints at most every
 * FRAMING_PAINT_MS, and hides itself while there is no picture or the person turned it off.
 * The advice is one status node, written only when the advice changes, so a screen reader hears
 * each advice once. With `below`, the details go there instead of over the picture.
 */
export function framingOverlay(host: HTMLElement, now: () => number = () => performance.now(),
  below?: HTMLElement) {
  let paintedAt = -Infinity;
  let badge: Badge | null = null;
  let shown: { advice: string; details: string } | null = null;
  // Measuring lays the page out, so only when the advice or the picture's size has changed.
  new ResizeObserver(() => {
    badge = null;
  }).observe(host);
  return {
    /** The advice's right and bottom edge in the picture (CSS px), measured when it changes. */
    get badge(): Badge | null {
      if (host.hidden || !shown) return null;
      if (!badge) {
        const box = host.getBoundingClientRect();
        const b = host.querySelector('[role="status"]')!.getBoundingClientRect();
        badge = { right: b.right - box.left, bottom: b.bottom - box.top };
      }
      return badge;
    },
    update(frame: PoseFrame | null, aspect: number, mirror: boolean, fit: Fit = FULL): void {
      const t = now();
      if (host.hidden || t - paintedAt < FRAMING_PAINT_MS) return;
      paintedAt = t;
      const f = assessFraming(frame, aspect, mirror);
      if (!shown) {
        host.innerHTML = below ? SHELL : SHELL + DETAILS;
        shown = { advice: '', details: '' };
      }
      // The part of the picture the box shows: the ellipses are cropped with the video.
      const svg = host.querySelector('svg')!;
      svg.setAttribute('viewBox', [50 - 50 / fit.x, 50 - 50 / fit.y, 100 / fit.x, 100 / fit.y]
        .map((v) => +v.toFixed(2)).join(' '));
      svg.innerHTML = reachSvg(f);
      if (f.advice !== shown.advice) {
        shown.advice = f.advice;
        badge = null;
        const good = f.advice === 'ok';
        const status = host.querySelector<HTMLElement>('[role="status"]')!;
        status.className = 'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm '
          + `font-semibold shadow-sm ${good ? TONE.ok : TONE.warn}`;
        status.dataset.advice = f.advice;
        status.innerHTML = icon(good ? 'check' : 'alert', 'h-4 w-4 shrink-0')
          + esc(ADVICE_TEXT[f.advice]);
      }
      const details = detailsHtml(f, !below);
      if (details !== shown.details) {
        shown.details = details;
        (below ?? host.lastElementChild!).innerHTML = details;
      }
    },
    /** Lets the next update paint at once, whatever the pace. */
    repaint(): void {
      paintedAt = -Infinity;
    },
    clear(): void {
      paintedAt = -Infinity;
      shown = null;
      host.innerHTML = '';
      if (below) below.innerHTML = '';
    },
  };
}
