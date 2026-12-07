import type { CoachEvent } from '../analysis/coach';
import { entryById, termOf } from '../analysis/glossary';
import { gradeOf, sessionScore } from '../analysis/grading';
import { SCORE_MAX_LATENCY, SCORE_MIN_FPS, type Signal } from '../analysis/quality';
import type { Stance } from '../analysis/techniques';
import { esc } from './dom';
import { PUNCH_TEXT } from './labels';
import { href } from './router';

/** The technique side of the app's labels: chips and badges that lead to the glossary. */

/** Detail keys the journal keeps for the grade, shown as the grade rather than as counts. */
const GRADE_KEYS = ['formPoints', 'graded'];

/** A Flowbite badge the size of a thumb; with a glossary entry it is a link to it. */
function chip(text: string, term: string | undefined, attrs: string, lime = false): string {
  const cls = `inline-flex min-h-11 min-w-11 items-center rounded-md px-3 text-sm font-medium ${lime
    ? 'bg-primary-100 text-primary-900 dark:bg-primary-400 dark:text-gray-900'
    : 'bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-200'}`;
  return term
    ? `<a href="${esc(href('/slovnik', { term }))}" class="${cls} underline decoration-dotted
        underline-offset-4" data-term="${esc(term)}" ${attrs}>${esc(text)}</a>`
    : `<span class="${cls}" ${attrs}>${esc(text)}</span>`;
}

/** The grade of a block's punches and its recognition details, each linked to the glossary. */
export function detailChips(detail: Record<string, number> | undefined): string {
  const score = sessionScore(detail);
  const g = score === null ? null : gradeOf(score);
  const grade = g ? chip(`Známka ${g.grade} · ${g.name} · ${score} b`, `grade-${g.grade}`,
    `data-testid="block-grade" data-score="${score}"`, true) : '';
  return grade + Object.entries(detail ?? {})
    .filter(([k, v]) => v > 0 && !GRADE_KEYS.includes(k))
    .map(([k, v]) => chip(`${PUNCH_TEXT[k] ?? k} ${v}`, termOf(k)?.id, 'data-testid="detail-chip"'))
    .join('');
}

/** What the shadowbox analyser recognised last, and whether the signal carries a score. */
export interface TechniqueState {
  stance: Stance | null;
  punch: string | null;
  move: string | null;
  score: number | null;
}

/** The live technique line of the training panel. */
export function techniquePanel(el: HTMLElement) {
  let s: TechniqueState;
  let signal: Signal['scoreable'];
  const paint = () => {
    const name = (id: string) => entryById(id)?.name ?? id;
    const parts = [
      s.stance && chip(name(s.stance), s.stance, 'data-testid="stance"'),
      s.punch && chip(name(s.punch), s.punch, 'data-testid="last-punch"'),
      s.move && chip(name(s.move), s.move, 'data-testid="last-move"'),
    ];
    if (s.punch && signal === false) {
      parts.push(chip(`Bez skóre: je potřeba aspoň ${SCORE_MIN_FPS} snímků za sekundu a odezva `
        + `do ${SCORE_MAX_LATENCY} ms`, 'score', 'data-testid="score-hidden"'));
    } else if (signal && s.score !== null) {
      parts.push(chip(`Technika ${s.score} b`, 'score',
        `data-testid="last-score" data-score="${s.score}"`, true));
    }
    el.innerHTML = parts.filter(Boolean).join('');
    el.hidden = !el.innerHTML;
  };
  const reset = () => {
    s = { stance: null, punch: null, move: null, score: null };
    signal = null;
    paint();
  };
  reset();
  return {
    reset,
    /** The signal changed: a score is shown only while it may be given. */
    signal(now: Signal['scoreable']): void {
      if (now === signal) return;
      signal = now;
      if (!now) s.score = null;
      paint();
    },
    note(e: CoachEvent): void {
      if (e.type === 'stance') s.stance = e.stance;
      else if (e.type === 'action' && e.technique) s.punch = e.technique;
      else if (e.type === 'technique') s.move = e.label;
      else if (e.type === 'grade') s.score = e.score;
      else return;
      paint();
    },
  };
}
