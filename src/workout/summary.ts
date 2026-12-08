import { present } from '../analysis/body';
import { rowsOf, type Row } from '../store/analyses';
import type { Session } from '../store/types';
import type { Exercise, PoseFrame } from '../vision/types';
import type { RunState } from './runner';
import type { Block, Phase } from './types';

/**
 * The summary after a set (roadmap R11): the one most important fix, the trend against the last
 * session of the same exercise, and the next target. Everything is worked out from the set just
 * done and the journal as it is; nothing new is stored, and no exercise is named here, so a new
 * one gets its summary the day the coach counts it.
 *
 * - Seen: the camera watched the set from its start, at least half of its frames showed the
 *   person at a signal good enough to score (src/analysis/quality.ts), and it counted every rep
 *   the set holds. Anything less is low confidence: no trend, and the set is not clean.
 * - Clean: seen, something was counted, and the analyser reported no fault.
 * - The most important fix: the fault the set showed most often; a tie goes to the one the last
 *   session showed more often, then to the one seen first.
 * - The trend: faults per TREND_REPS reps, or per minute of work for an exercise without reps.
 *   The journal keeps a session's totals, not its sets, so a count per set cannot be compared
 *   with the last session; a rate can, whatever the sets were.
 * - The target: the last clean set plus TARGET_STEP. An earlier session gives one only when it
 *   was a single set, for the same reason.
 *
 * The demo athlete's sets are compared with the demo athlete's records only, a person's with
 * their own, so a demo never becomes anybody's target.
 */

/** The reps a fault rate is given per. */
export const TREND_REPS = 10;
/** How much the next target adds to the last clean set. */
export const TARGET_STEP = 1;
/** The share of a set's frames that must be good for the set to count as seen. */
export const SEEN_SHARE = 0.5;

/** A set that is over, as the camera and the runner recorded it. */
export interface SetResult {
  exercise: Exercise;
  /** Done by the demo athlete, not by a person. */
  demo: boolean;
  /** Reps, circles, punches or seconds, whatever the exercise counts. */
  count: number;
  /** The reps of an exercise counted in reps, null for one that is only timed. */
  reps: number | null;
  /** Measured work (ms), null when it was not timed. */
  workMs: number | null;
  faults: Record<string, number>;
  /** Whether a camera (or the demo) delivered any frame during the set. */
  watched: boolean;
  /** Whether the camera saw enough of the set to judge it; see the module's comment. */
  seen: boolean;
}

/** The one thing to do about the set: a fault to fix, a camera to set up, or nothing to fix. */
export type Fix =
  | { kind: 'fault'; fault: string; times: number }
  | { kind: 'camera' }
  | { kind: 'none' };

export type Trend =
  | { kind: 'change'; per: 'reps' | 'minute'; now: number; before: number; diff: number }
  /** No earlier session, this set not seen well enough, or the last session not comparable. */
  | { kind: 'none'; why: 'first' | 'low' | 'last-unseen' };

export interface Target {
  count: number;
  /** The clean set it comes from, and the day of its record; null for this training. */
  from: number;
  day: string | null;
}

export interface SetSummary {
  set: SetResult;
  fix: Fix;
  trend: Trend;
  /** Null while no clean set is known. */
  target: Target | null;
  /** The last session of the exercise, null when there is none. */
  last: Row | null;
}

const sum = (counts: Record<string, number>) => Object.values(counts).reduce((a, b) => a + b, 0);
const round1 = (x: number) => Math.round(x * 10) / 10;

/** What the camera saw of a set while it ran. */
export class SetTally {
  actions = 0;
  readonly faults: Record<string, number> = {};
  private all = { frames: 0, good: 0 };
  /** The frames up to the last action or fault. */
  private active = { frames: 0, good: 0 };

  /** `partial`: the set was already running when this page began to watch (a reload). */
  constructor(private readonly partial = false) {}

  frame(f: PoseFrame | null, scoreable: boolean): void {
    this.all.frames++;
    if (scoreable && present(f)) this.all.good++;
  }

  note(e: { type: string; fault?: string }): void {
    if (e.type === 'action') this.actions++;
    else if (e.type === 'fault') this.faults[e.fault!] = (this.faults[e.fault!] ?? 0) + 1;
    else return;
    this.active = { ...this.all };
  }

  get watched(): boolean {
    return this.all.frames > 0;
  }

  /** `active` leaves out the idle time after the last action, which closes an automatic set. */
  seen(active = false): boolean {
    const { frames, good } = active ? this.active : this.all;
    return !this.partial && frames > 0 && good / frames >= SEEN_SHARE;
  }
}

/** The set a work phase belongs to: both directions of arm circles make one. */
export const setId = (p: Phase): string => `${p.exercise}:${p.set}`;

/** The last complete set of a run and the work it took; null before the first one ends. */
export function lastSet(st: RunState): { phase: Phase; reps: number; workMs: number } | null {
  const spans = new Map(st.log.map((l) => [l.index, l.elapsedMs]));
  const complete = (p: Phase) => (p.durationS === null ? st.confirmed.includes(p.index)
    : (spans.get(p.index) ?? 0) >= p.durationS * 1000);
  const work = st.phases.filter((p) => p.kind === 'work');
  for (const phase of work.filter((p) => spans.has(p.index)).reverse()) {
    const parts = work.filter((p) => setId(p) === setId(phase));
    if (!parts.every(complete)) continue;
    return {
      phase,
      reps: parts.reduce((n, p) => n + (st.reps[p.index] ?? 0), 0),
      workMs: parts.reduce((n, p) => n + spans.get(p.index)!, 0),
    };
  }
  return null;
}

/** The result of a run's set; `block` is the run's block of the exercise so far. */
export function runSet(
  done: { phase: Phase; reps: number; workMs: number },
  block: Block,
  tally: SetTally,
  demo: boolean,
): SetResult {
  const reps = block.reps === null ? null : done.reps;
  return {
    exercise: done.phase.exercise,
    demo,
    count: reps ?? tally.actions,
    reps,
    workMs: block.workMs === null ? null : done.workMs,
    faults: { ...tally.faults },
    watched: tally.watched,
    // A rep added or taken back by hand is a rep the camera did not judge.
    seen: tally.seen() && (reps === null || reps === tally.actions),
  };
}

/** The result of a set the automatic mode closed and saved as a record of its own. */
export function autoSet(s: Session, count: number, tally: SetTally): SetResult {
  const [b] = s.blocks;
  return {
    exercise: b.exercise,
    demo: s.source === 'demo',
    count,
    reps: b.reps,
    workMs: b.workMs,
    faults: { ...b.faults },
    watched: tally.watched,
    seen: tally.seen(true),
  };
}

export const isClean = (s: SetResult): boolean => s.seen && s.count > 0 && sum(s.faults) === 0;

/** Faults per TREND_REPS reps or per minute of work, to one decimal; null with nothing done. */
export function faultRate(
  x: { reps: number | null; workMs: number | null; faults: Record<string, number> },
): number | null {
  const done = x.reps === null ? (x.workMs ?? 0) / 60000 : x.reps / TREND_REPS;
  return done > 0 ? round1(sum(x.faults) / done) : null;
}

/** The reps of a journal row, null for an exercise that is only timed. */
const repsOf = (r: Row): number | null =>
  (r.session.blocks.some((b) => b.exercise === r.exercise && b.reps !== null) ? r.volume : null);

/**
 * Whether a record shows that a camera judged it: it kept a recognition detail or a fault, and
 * where it says how many reps the camera counted, those are all of them.
 */
export function rowSeen(r: Row): boolean {
  if (sum(r.detail) + sum(r.faults) === 0) return false;
  return r.detail.reps === undefined || r.detail.reps === repsOf(r);
}

/** The exercise's earlier sessions of the same kind (a person's or the demo's), newest first. */
export function earlier(
  sessions: readonly Session[], exercise: Exercise, demo: boolean, since: number,
): Row[] {
  return rowsOf(sessions.filter((s) => (s.source === 'demo') === demo
    && Date.parse(s.startedAt) < since)).filter((r) => r.exercise === exercise).reverse();
}

function fixOf(set: SetResult, last: Row | null): Fix {
  const [worst] = Object.entries(set.faults).filter(([, n]) => n > 0)
    .sort(([a, n], [b, m]) => m - n || (last?.faults[b] ?? 0) - (last?.faults[a] ?? 0));
  if (worst) return { kind: 'fault', fault: worst[0], times: worst[1] };
  return { kind: isClean(set) ? 'none' : 'camera' };
}

function trendOf(set: SetResult, last: Row | null): Trend {
  if (!last) return { kind: 'none', why: 'first' };
  const now = faultRate(set);
  if (!set.seen || now === null) return { kind: 'none', why: 'low' };
  const before = faultRate({ ...last, reps: repsOf(last) });
  if (!rowSeen(last) || before === null) return { kind: 'none', why: 'last-unseen' };
  const per = set.reps === null ? 'minute' : 'reps';
  return { kind: 'change', per, now, before, diff: round1(now - before) };
}

/** A record's set, when the record is one clean set (rest is kept only between two sets). */
const cleanRow = (r: Row): boolean => r.sets === 1 && r.restMs === 0 && (r.volume ?? 0) > 0
  && sum(r.faults) === 0 && rowSeen(r);

function targetOf(sets: readonly SetResult[], rows: readonly Row[]): Target | null {
  const here = sets.filter(isClean).at(-1);
  if (here) return { count: here.count + TARGET_STEP, from: here.count, day: null };
  const row = rows.find(cleanRow);
  return row ? { count: row.volume! + TARGET_STEP, from: row.volume!, day: row.day } : null;
}

/**
 * The summary of the last of `sets`, the sets of this training in order. `since` is when the
 * training began (epoch ms): the journal's records from before it are the earlier sessions.
 */
export function summarise(
  sets: readonly SetResult[], sessions: readonly Session[], since: number,
): SetSummary {
  const set = sets[sets.length - 1];
  const rows = earlier(sessions, set.exercise, set.demo, since);
  const last = rows[0] ?? null;
  const own = sets.filter((s) => s.exercise === set.exercise && s.demo === set.demo);
  return {
    set, last, fix: fixOf(set, last), trend: trendOf(set, last), target: targetOf(own, rows),
  };
}
