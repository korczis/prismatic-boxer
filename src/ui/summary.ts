import type { CoachEvent, Fault } from '../analysis/coach';
import type { Session } from '../store/types';
import type { PoseFrame } from '../vision/types';
import type { Runner } from '../workout/runner';
import {
  autoSet, lastSet, runSet, setId, SetTally, summarise, TREND_REPS,
  type SetResult, type SetSummary,
} from '../workout/summary';
import type { Phase } from '../workout/types';
import { journal } from './adapters';
import { esc, icon } from './dom';
import { parseDay, shortDate } from './format';
import { COUNT_WORDS, countOf, counted, EXERCISE_NAME, FAULT_TEXT } from './labels';

/** How long (ms) a summary stays when the next set follows without a break. */
export const SUMMARY_MS = 8000;

const NUM = new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: 1 });
const onDay = (day: string) => shortDate(parseDay(day));

/** The one fix, in a few words. */
export function fixText({ fix, set }: SetSummary): string {
  if (fix.kind === 'fault') {
    return `${FAULT_TEXT[fix.fault as Fault] ?? fix.fault} (${fix.times}×)`;
  }
  if (fix.kind === 'none') return 'Bez chyby, drž techniku';
  return set.watched ? 'Kamera sérii neviděla celou: zkontroluj záběr'
    : 'Bez kamery techniku neposoudím';
}

/** How the faults changed against the last session, or why that is not said. */
export function trendText({ trend, set }: SetSummary): string {
  if (trend.kind === 'none') {
    return {
      first: 'První trénink tohoto cviku, není s čím srovnat',
      low: 'Bez srovnání: na to kamera musí sérii dobře vidět',
      'last-unseen': 'Bez srovnání: minule techniku neviděla kamera',
    }[trend.why];
  }
  const per = trend.per === 'minute' ? 'za minutu'
    : `na ${TREND_REPS} ${COUNT_WORDS[set.exercise][2]}`;
  const change = trend.diff === 0 ? 'stejně'
    : `o ${NUM.format(Math.abs(trend.diff))} ${trend.diff < 0 ? 'méně' : 'více'}`;
  return `Chyby ${per}: ${NUM.format(trend.now)}, minule ${NUM.format(trend.before)} (${change})`;
}

/** The next target and the clean set it comes from. */
export function targetText({ target, set }: SetSummary): string {
  if (!target) return 'Cíl dostaneš po první čisté sérii před kamerou';
  return `${countOf(set.exercise, target.count)} (poslední čistá série ${target.from}, ${
    target.day ? onDay(target.day) : 'dnes'})`;
}

/** What the last session of the exercise was, as the journal has it. */
export function lastText({ last, set }: SetSummary): string {
  if (!last) return '';
  return [`Minule ${onDay(last.day)}`, last.volume ? countOf(set.exercise, last.volume) : '',
    counted('set', last.sets)].filter(Boolean).join(' · ');
}

const row = (id: string, label: string, text: string, data: string, strong = false) => `
  <div class="flex gap-3 py-1.5 sm:block"><dt class="w-16 shrink-0 text-sm text-gray-500 sm:w-auto
    dark:text-gray-400">${label}</dt>
    <dd class="${strong ? 'text-base font-semibold sm:text-xl' : 'text-sm font-medium sm:text-base'}
      text-gray-900 dark:text-white" data-testid="summary-${id}" ${data}>${esc(text)}</dd></div>`;

/** The summary card: exactly one fix, one trend (or why there is none) and one target. */
export function summaryCard(s: SetSummary): string {
  const { fix, trend, target, set } = s;
  const last = lastText(s);
  const title = set.count > 0 ? countOf(set.exercise, set.count) : '';
  return `<div class="flex items-center gap-2">
      <p class="flex-1 text-sm font-semibold text-primary-800 dark:text-primary-400"
        data-testid="summary-title">Po sérii: ${esc([EXERCISE_NAME[set.exercise], title]
          .filter(Boolean).join(' · '))}${set.demo ? ' · Ukázka' : ''}</p>
      <button type="button" class="glove inline-flex items-center justify-center rounded-lg
        text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-700"
        data-testid="summary-close" aria-label="Zavřít souhrn série"
        >${icon('close', 'h-6 w-6')}</button></div>
    <dl class="divide-y divide-gray-200 dark:divide-gray-700">
      ${row('fix', 'Co opravit', fixText(s), `data-kind="${fix.kind}"
        data-fault="${fix.kind === 'fault' ? esc(fix.fault) : ''}"`, true)}
      ${row('trend', 'Proti minulu', trendText(s), `data-kind="${trend.kind === 'none'
        ? trend.why : trend.kind}" data-diff="${trend.kind === 'change' ? trend.diff : ''}"`)}
      ${row('target', 'Příště', targetText(s), `data-count="${target?.count ?? ''}"`)}
    </dl>${last ? `<p class="hidden text-sm text-gray-500 sm:block dark:text-gray-400"
      data-testid="summary-last">${esc(last)}</p>` : ''}`;
}

/**
 * The summary over the picture of the training view: it appears when a set ends and leaves when
 * the next one is under way, so it takes no room from the controls. The training view tells
 * it what the camera saw (`phase` is the run's work phase; the automatic mode has none).
 */
export function setSummary(el: HTMLElement) {
  const opened = Date.now();
  /** The sets of this training, by the run's set or the automatic record. */
  const sets = new Map<string, SetResult>();
  const tallies = new Map<string, SetTally>();
  const AUTO = 'auto';
  /** The set that was already over when this page took up the run; undefined before that. */
  let before: string | null | undefined;
  let shown = '';
  let painted = '';
  let shownAt = 0;

  const tally = (key: string): SetTally => {
    if (!tallies.has(key)) tallies.set(key, new SetTally());
    return tallies.get(key)!;
  };
  const hide = () => {
    el.hidden = true;
  };
  function show(key: string, set: SetResult, since: number): void {
    const now = JSON.stringify([key, set]);
    if (now === painted) return;
    painted = now;
    sets.set(key, set);
    const upTo = [...sets.values()];
    el.innerHTML = summaryCard(summarise(upTo, journal.list(), since));
    if (key === shown) return;
    shown = key;
    shownAt = performance.now();
    el.hidden = false;
    el.scrollTop = 0;
    // A phone scrolled down to its buttons has the picture off the screen: bring the card into
    // view, but never pull back somebody who reads below the picture and its panel.
    const stage = el.parentElement!.parentElement!;
    if (stage.getBoundingClientRect().bottom > 0) el.scrollIntoView({ block: 'nearest' });
  }
  el.addEventListener('click', (ev) => {
    if ((ev.target as Element).closest('[data-testid="summary-close"]')) hide();
  });

  return {
    frame(f: PoseFrame | null, scoreable: boolean, phase?: Phase): void {
      tally(phase ? setId(phase) : AUTO).frame(f, scoreable);
    },
    note(e: CoachEvent, phase?: Phase): void {
      if (!phase && e.type === 'start') {
        tallies.delete(AUTO);
        hide();
      }
      tally(phase ? setId(phase) : AUTO).note(e);
    },
    /** Looks whether a set of the run has just ended; called whenever the run is painted. */
    run(runner: Runner, demo: boolean): void {
      const st = runner.state;
      const done = lastSet(st);
      const key = done && setId(done.phase);
      const working = !runner.done && runner.current().phase.kind === 'work';
      if (before === undefined) {
        before = key;
        // A reload in the middle of a set: the camera's first half of it is gone.
        if (working) tallies.set(setId(runner.current().phase), new SetTally(true));
      }
      if (working && performance.now() - shownAt > SUMMARY_MS) hide();
      if (!done || !key || key === before) return;
      const block = runner.blocks().find((b) => b.exercise === done.phase.exercise)!;
      const set = runSet(done, block, tally(key), demo);
      // A set confirmed with nothing in it has nothing to sum up.
      if (set.reps === 0 && !Object.keys(set.faults).length) return;
      show(key, set, st.startedAt);
    },
    /** A set the automatic mode closed and saved. */
    auto(s: Session, count: number): void {
      show(s.id, autoSet(s, count, tally(AUTO)), opened);
    },
    /** The person took an automatic record back: it sets no target. */
    forget(id: string): void {
      sets.delete(id);
      if (shown === id) hide();
    },
  };
}
