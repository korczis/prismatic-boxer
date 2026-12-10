import {
  dayLength, isCleared, movesInUse, POSTPARTUM_PATH, PROGRAMME, recognised, setCleared, statusOf,
  localized, type Block, type Day, type Programme, type Status,
} from '../postpartum/programme';
import { BTN, CARD, CARD_LINK, esc, icon, onAction, pageHeader } from './dom';
import { explainer, type PageExplanation } from './explain';
import { counted } from './labels';
import { href, type Route } from './router';
import { t } from '../i18n/t';

/**
 * The Po porodu page (plan I051): the programme of content/postpartum/programme.json, behind a one-time
 * confirmation that a doctor or physiotherapist cleared the person. Every text is the data's; this
 * module only lays it out and runs a day's timer. A day is timed block by block; a block whose
 * exercise BoxER recognises links to the camera training that counts it.
 */

const P: Programme = PROGRAMME;
const TEXT = 'text-base text-gray-700 dark:text-gray-300';
const H2 = 'mb-3 text-xl font-bold text-gray-900 dark:text-white';
const LINK = 'font-medium text-primary-800 underline underline-offset-2 hover:no-underline '
  + 'dark:text-primary-400';

const TONE: Record<Status, string> = {
  timed: 'bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-200',
  counted: 'bg-primary-100 text-primary-900 dark:bg-primary-400 dark:text-gray-900',
  coming: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-300',
};

const badge = (s: Status) => `<span class="rounded-md px-2.5 py-0.5 text-xs font-medium
  ${TONE[s]}" data-testid="move-status" data-status="${s}">${esc(localized(P.status[s]))}</span>`;

const minutes = (s: number) => Math.round(s / 60);
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/** The shortest and the longest day, in whole minutes ("8–12"). */
export function minuteRange(p: Programme = P): string {
  const m = p.days.map((d) => minutes(dayLength(d)));
  const [lo, hi] = [Math.min(...m), Math.max(...m)];
  return lo === hi ? `${lo}` : `${lo}–${hi}`;
}

/** The page explained, from the data's texts and the programme's own numbers. */
export function postpartumExplanation(p: Programme = P): PageExplanation {
  const e = p.explain;
  return {
    id: 'postpartum',
    intro: localized(e.intro).replace('{days}', counted('day', p.days.length))
      .replace('{minutes}', minuteRange(p)),
    howTo: e.howTo.map((x) => localized(x)),
    elements: e.elements.map((x) => ({ term: localized(x.term), meaning: localized(x.meaning) })),
    method: localized(e.method),
    limits: e.limits.map((x) => localized(x)),
    mistakes: e.mistakes.map((x) => ({ mistake: localized(x.mistake), fix: localized(x.fix) })),
    links: [
      { label: localized(p.ui.guides), href: '#/navody' },
      { label: localized(p.ui.appearance), href: '#/nastaveni' },
    ],
    example: { text: localized(e.example.text), label: localized(e.example.label),
      href: href(POSTPARTUM_PATH, { day: p.days[0].id }) },
  };
}

/** The confirmation, before it is given: the text, one checkbox, and a button it unlocks. */
function safetyHtml(cleared: boolean): string {
  const s = P.safety;
  if (cleared) {
    return `<section class="${CARD}" data-testid="postpartum-cleared"
      aria-label="${esc(localized(s.title))}">
      <p class="${TEXT}">${esc(localized(s.confirmed))}</p>
      <p class="mt-1 text-sm text-gray-600 dark:text-gray-400">${esc(localized(s.stored))}</p>
      <button type="button" class="${BTN.ghost} mt-3 min-h-11" data-action="withdraw"
        data-testid="postpartum-withdraw">${esc(localized(s.withdraw))}</button></section>`;
  }
  return `<section class="${CARD} border-primary-400 dark:border-primary-400"
    data-testid="postpartum-safety" aria-labelledby="safety-title">
    <h2 id="safety-title" class="${H2}">${esc(localized(s.title))}</h2>
    <p class="${TEXT}">${esc(localized(s.text))}</p>
    <label class="mt-4 flex min-h-12 items-center gap-3"><input type="checkbox"
      data-testid="postpartum-confirm" class="h-6 w-6 shrink-0 rounded" />
      <span class="text-base text-gray-900 dark:text-white">${esc(localized(s.confirm))}</span></label>
    <button type="button" class="${BTN.primary} mt-3 w-full sm:w-auto" data-action="clear"
      data-testid="postpartum-clear" disabled>${esc(localized(s.button))}</button>
    <p class="mt-3 text-sm text-gray-600 dark:text-gray-400">${esc(localized(s.stored))}</p>
  </section>`;
}

/** The rules, each with its public source where one exists. */
function rulesHtml(): string {
  const source = new Map(P.sources.map((s) => [s.id, s]));
  return `<ul class="list-disc space-y-2 ps-5 ${TEXT}" data-testid="postpartum-rules">${P.rules
    .map((r) => {
      const s = r.source ? source.get(r.source) : undefined;
      return `<li>${esc(localized(r.text))}${s ? ` <a href="${esc(s.url)}" target="_blank"
        rel="noopener" class="${LINK}" data-testid="postpartum-source"
        title="${esc(localized(s.label))}">${esc(localized(P.ui.source))}<span class="sr-only">:
        ${esc(localized(s.label))} (${esc(localized(P.ui.newTab))})</span></a>` : ''}</li>`;
    }).join('')}</ul>`;
}

/** What the app can and cannot do here, and what is left out on purpose. */
function honestyHtml(known: Set<string>): string {
  const h = P.honesty;
  const counting = movesInUse(P, known).filter((m) => m.status === 'counted')
    .map((m) => localized(m.move.name));
  return `<div class="grid grid-cols-1 gap-4 lg:grid-cols-2">
    <section class="${CARD}" aria-labelledby="honesty-title" data-testid="postpartum-honesty">
      <h2 id="honesty-title" class="${H2}">${esc(localized(h.title))}</h2>
      <ul class="list-disc space-y-2 ps-5 ${TEXT}">
        <li>${esc(localized(h.timed))}</li>
        ${counting.length ? `<li data-testid="postpartum-counting">${esc(localized(h.counted))}
          ${esc(counting.join(', '))}.</li>` : ''}
        <li>${esc(localized(h.coming))}</li>
        <li>${esc(localized(h.results))}</li>
      </ul>
      <h3 class="mt-4 mb-2 font-semibold text-gray-900 dark:text-white">${esc(localized(P.ui.rules))}</h3>
      ${rulesHtml()}
    </section>
    <section class="${CARD}" aria-labelledby="left-title" data-testid="postpartum-left-out">
      <h2 id="left-title" class="${H2}">${esc(localized(P.leftOut.title))}</h2>
      <ul class="flex flex-wrap gap-2">${P.leftOut.moves.map((m) => `<li class="rounded-md
        bg-gray-100 px-2.5 py-1 text-sm text-gray-800 dark:bg-gray-700 dark:text-gray-200"
        >${esc(localized(m))}</li>`).join('')}</ul>
      <p class="mt-3 ${TEXT}">${esc(localized(P.leftOut.why))}</p>
    </section>
  </div>`;
}

/** The days as cards: each one link to its day; with a style (`?style=`, the landing's style
 *  links), only the days that train it, and a way back to all of them. */
function daysHtml(known: Set<string>, style: string | null = null): string {
  const shown = (d: Day) => !style || d.blocks.some((b) => P.moves[b.move].style === style);
  const only = style ? `<p class="mb-3 flex flex-wrap items-center gap-x-2 ${TEXT}"
    data-testid="postpartum-style" data-style="${esc(style)}">${esc(t('postpartum.ui.onlyStyle',
    { style: localized(P.styles[style]) }))}<a href="#${POSTPARTUM_PATH}" class="${LINK}
    inline-flex min-h-11 items-center" data-testid="postpartum-style-clear">${esc(localized(
    P.ui.allDays))}</a></p>` : '';
  return `<section aria-labelledby="days-title"><h2 id="days-title" class="${H2}">${esc(localized(
    P.ui.days))}</h2>${only}<ul class="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3"
    data-testid="postpartum-days">${P.days.filter(shown).map((d) => {
      const i = P.days.indexOf(d);
      const styles = [...new Set(d.blocks.map((b) => localized(P.styles[P.moves[b.move].style])))];
      const coming = d.blocks.filter((b) => statusOf(P.moves[b.move], b.move, known) === 'coming')
        .length;
      return `<li><a href="${esc(href(POSTPARTUM_PATH, { day: d.id }))}" data-card
        data-testid="postpartum-day" data-day="${esc(d.id)}" class="${CARD_LINK} block h-full
        min-h-11"><span class="block text-sm text-gray-600 dark:text-gray-400">${esc(localized(
        P.ui.day))} ${i + 1} ·
        ${minutes(dayLength(d))} min</span><span class="mt-1 block text-lg font-semibold
        text-gray-900 dark:text-white">${esc(localized(d.title))}</span><span class="mt-1 block
        ${TEXT}">${esc(localized(d.focus))}</span><span class="mt-2 block text-sm text-gray-600
        dark:text-gray-400">${esc(styles.join(' · '))}${coming ? ` · ${esc(localized(P.status.coming))}:
        ${coming}` : ''}</span></a></li>`;
    }).join('')}</ul></section>`;
}

/** One block of a day: the move, its time, its status, its guide and where it is counted. */
function blockHtml(b: Block, i: number, known: Set<string>): string {
  const m = P.moves[b.move];
  const status = statusOf(m, b.move, known);
  const links = [
    ...status === 'counted' ? [`<a href="${esc(href('/trenink', { mode: 'single',
      ex: b.move }))}" class="${BTN.secondary} min-h-11" data-testid="block-camera">${icon(
      'camera', 'mr-2 h-5 w-5')}${esc(localized(P.player.camera))}</a>`] : [],
    ...m.guide ? [`<a href="${esc(href('/navody', { ex: m.guide }))}" class="${BTN.ghost} min-h-11"
      data-testid="block-guide">${esc(localized(P.player.guide))}</a>`] : [],
  ].join('');
  return `<li class="${CARD}" data-testid="postpartum-block" data-move="${esc(b.move)}"
    data-index="${i}">
    <div class="flex flex-wrap items-center gap-2"><h3 class="text-lg font-semibold
      text-gray-900 dark:text-white">${esc(localized(m.name))}</h3>${badge(status)}<span class="digits
      text-sm text-gray-600 dark:text-gray-400">${clock(b.seconds)}</span><span class="text-sm
      text-gray-600 dark:text-gray-400">${esc(localized(P.styles[m.style]))}</span></div>
    <ol class="mt-2 list-decimal space-y-1 ps-5 ${TEXT}">${m.steps.map((s) =>
      `<li>${esc(localized(s))}</li>`).join('')}</ol>
    ${m.note ? `<p class="mt-2 rounded-lg bg-gray-50 p-3 text-sm text-gray-700 dark:bg-gray-900
      dark:text-gray-300" role="note" data-testid="block-note">${esc(localized(m.note))}</p>` : ''}
    ${links ? `<div class="mt-3 flex flex-wrap gap-2">${links}</div>` : ''}
  </li>`;
}

/** A day opened: its player (only once cleared) and its blocks with their guides. */
function dayHtml(d: Day, cleared: boolean, known: Set<string>): string {
  const i = P.days.indexOf(d);
  return `<section aria-labelledby="day-title" data-testid="postpartum-day-detail"
    data-day="${esc(d.id)}">
    <a href="#${POSTPARTUM_PATH}" class="${LINK} inline-flex min-h-11 items-center"
      data-testid="postpartum-back">${esc(localized(P.ui.allDays))}</a>
    <h2 id="day-title" class="${H2}">${esc(localized(P.ui.day))} ${i + 1}: ${esc(localized(d.title))}</h2>
    <p class="mb-3 ${TEXT}">${esc(localized(d.focus))} ${minutes(dayLength(d))} min.</p>
    <div class="${CARD} mb-4" data-testid="postpartum-player">${cleared
      ? `<p class="text-base text-gray-900 dark:text-white" data-bind="now" role="status"
          aria-live="polite" data-testid="player-status"></p>
        <p class="digits text-3xl font-bold text-gray-900 dark:text-white" data-bind="clock"></p>
        <div class="mt-3 flex flex-wrap gap-2" data-bind="controls"></div>
        <p class="mt-2 text-sm text-gray-600 dark:text-gray-400">${esc(localized(P.player.notSaved))}</p>`
      : `<p class="${TEXT}" data-testid="postpartum-locked">${esc(localized(P.player.locked))}</p>`}</div>
    <ol class="flex flex-col gap-4">${d.blocks.map((b, k) => blockHtml(b, k, known)).join('')}</ol>
  </section>`;
}

/** The timer of a day: block by block, paused and resumed, skipped, stopped. */
export class DayTimer {
  index = 0;
  left: number;
  running = false;
  done = false;

  constructor(readonly day: Day) {
    this.left = day.blocks[0].seconds;
  }

  /** One second passed. */
  tick(): void {
    if (!this.running || this.done) return;
    this.left -= 1;
    if (this.left <= 0) this.next();
  }

  next(): void {
    if (this.index + 1 >= this.day.blocks.length) {
      this.done = true;
      this.running = false;
      this.left = 0;
      return;
    }
    this.index += 1;
    this.left = this.day.blocks[this.index].seconds;
  }
}

/** What the player is doing; its buttons change only when this does, never on a tick. */
export type PlayerPhase = 'idle' | 'running' | 'paused' | 'done';

export function playerPhase(t: DayTimer | null): PlayerPhase {
  if (!t) return 'idle';
  if (t.done) return 'done';
  return t.running ? 'running' : 'paused';
}

/** Writes `text` only when it differs, so a live region speaks a change, never a repeat. */
const setText = (el: HTMLElement, text: string) => {
  if (el.textContent !== text) el.textContent = text;
};

/**
 * Paints the player. A tick changes only the clock's text; the block's name (the live region)
 * when the block changes; the buttons only when the phase does, so a focused or pressed button
 * survives the second hand. A rebuilt set keeps the focus in the player, on its first button.
 */
function paintPlayer(root: HTMLElement, t: DayTimer | null, d: Day): void {
  const now = root.querySelector<HTMLElement>('[data-bind="now"]');
  if (!now) return;
  const clockEl = root.querySelector<HTMLElement>('[data-bind="clock"]')!;
  const controls = root.querySelector<HTMLElement>('[data-bind="controls"]')!;
  const button = (action: string, label: string, primary = false) => `<button type="button"
    class="${primary ? BTN.primary : BTN.secondary}" data-action="${action}"
    data-testid="player-${action}">${esc(label)}</button>`;
  const phase = playerPhase(t);
  if (!t) {
    setText(now, localized(P.moves[d.blocks[0].move].name));
    setText(clockEl, clock(dayLength(d)));
  } else if (t.done) {
    setText(now, localized(P.player.done));
    setText(clockEl, clock(0));
  } else {
    const name = localized(P.moves[d.blocks[t.index].move].name);
    setText(now, `${t.index + 1}/${d.blocks.length}: ${name}`);
    setText(clockEl, `${clock(t.left)} ${localized(P.player.left)}`);
  }
  if (controls.dataset.phase !== phase) {
    const focused = controls.contains(document.activeElement);
    controls.dataset.phase = phase;
    controls.innerHTML = phase === 'idle' || phase === 'done'
      ? button('start', localized(P.player.start), true)
      : (phase === 'running' ? button('pause', localized(P.player.pause), true)
        : button('resume', localized(P.player.resume), true))
        + button('next', localized(P.player.next)) + button('stop', localized(P.player.stop));
    if (focused) controls.querySelector<HTMLButtonElement>('button')?.focus();
  }
  root.querySelectorAll<HTMLElement>('[data-testid="postpartum-block"]').forEach((el) => {
    const on = !!t && !t.done && Number(el.dataset.index) === t.index;
    el.classList.toggle('ring-4', on);
    el.classList.toggle('ring-primary-400', on);
    if (on) el.setAttribute('aria-current', 'step');
    else el.removeAttribute('aria-current');
  });
}

export function renderPostpartum(root: HTMLElement, route: Route): () => void {
  const known = recognised();
  const day = P.days.find((d) => d.id === route.params.get('day')) ?? null;
  const asked = route.params.get('style');
  const style = asked && asked in P.styles ? asked : null;
  let timer: DayTimer | null = null;
  let beat: ReturnType<typeof setInterval> | null = null;
  const stopBeat = () => {
    if (beat) clearInterval(beat);
    beat = null;
  };

  const draw = () => {
    stopBeat();
    timer = null;
    const cleared = isCleared();
    root.innerHTML = `${pageHeader(localized(P.title), [[localized(P.title), `#${POSTPARTUM_PATH}`]])}
      <div class="flex flex-col gap-4" data-testid="postpartum" data-cleared="${cleared}">
        <p class="max-w-3xl text-lg text-gray-700 dark:text-gray-300">${esc(localized(P.lead))}</p>
        ${day ? '' : explainer(postpartumExplanation())}
        ${safetyHtml(cleared)}
        ${day ? dayHtml(day, cleared, known) : `${honestyHtml(known)}${daysHtml(known, style)}`}
      </div>`;
    const box = root.querySelector<HTMLInputElement>('[data-testid="postpartum-confirm"]');
    box?.addEventListener('change', () => {
      root.querySelector<HTMLButtonElement>('[data-testid="postpartum-clear"]')!.disabled =
        !box.checked;
    });
    if (day) paintPlayer(root, null, day);
  };

  const run = () => {
    stopBeat();
    beat = setInterval(() => {
      timer!.tick();
      if (timer!.done) stopBeat();
      paintPlayer(root, timer, day!);
    }, 1000);
  };

  draw();
  const off = onAction(root, {
    clear: () => {
      setCleared(true);
      draw();
    },
    withdraw: () => {
      setCleared(false);
      draw();
    },
    start: () => {
      timer = new DayTimer(day!);
      timer.running = true;
      paintPlayer(root, timer, day!);
      run();
    },
    pause: () => {
      timer!.running = false;
      stopBeat();
      paintPlayer(root, timer, day!);
    },
    resume: () => {
      timer!.running = true;
      paintPlayer(root, timer, day!);
      run();
    },
    next: () => {
      timer!.next();
      if (timer!.done) stopBeat();
      paintPlayer(root, timer, day!);
    },
    stop: () => {
      stopBeat();
      timer = null;
      paintPlayer(root, null, day!);
    },
  });
  return () => {
    stopBeat();
    off();
  };
}
