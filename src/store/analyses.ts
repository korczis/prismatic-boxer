import { FAULTS } from '../analysis/glossary';
import { GRADES, gradeOf } from '../analysis/grading';
import { PUNCH_KINDS } from '../analysis/techniques';
import { METRICS, type Metric } from '../biomech/metrics';
import { addDays, dayOf, isDay, parseDay, weekStart } from '../ui/format';
import { EXERCISES, type Exercise } from '../vision/types';
import type { Block } from '../workout/types';
import type { Session } from './types';

/**
 * The analyses of the journal: pure functions from records to the aggregates the analyses page
 * draws. Exercises come from EXERCISES, punches from PUNCH_KINDS, faults from the glossary's
 * FAULTS, grades from GRADES and biomechanics from the metric table, so a new exercise, fault or
 * metric shows up here the day it is added.
 */

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/** Detail keys that count a performed action (the other keys are hands, roles, grades). */
export const COUNTED_KEYS: readonly string[] = [...PUNCH_KINDS, 'forward', 'backward'];

/** What a block counts: its reps, else its punches or circles; null when it counts nothing. */
export function volumeOf(b: Block): number | null {
  if (b.reps !== null) return b.reps;
  const keys = COUNTED_KEYS.filter((k) => b.detail?.[k] !== undefined);
  return keys.length ? sum(keys.map((k) => b.detail![k])) : null;
}

/** One exercise of one training: the blocks of that exercise in the record, merged. */
export interface Row {
  session: Session;
  day: string;
  exercise: Exercise;
  /** Reps, circles or punches; null when the exercise counts nothing (a timed hold). */
  volume: number | null;
  sets: number;
  /** Measured work (ms); null when none of the blocks was timed. */
  workMs: number | null;
  restMs: number;
  detail: Record<string, number>;
  faults: Record<string, number>;
  biomech: Record<string, number>;
}

const addInto = (to: Record<string, number>, from: Record<string, number> | undefined) => {
  for (const [k, v] of Object.entries(from ?? {})) to[k] = (to[k] ?? 0) + v;
};

/** Rows of the records, oldest first; a record with two blocks of one exercise gives one row. */
export function rowsOf(sessions: readonly Session[]): Row[] {
  const out: Row[] = [];
  const ordered = [...sessions].sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  for (const s of ordered) {
    for (const ex of EXERCISES) {
      const blocks = s.blocks.filter((b) => b.exercise === ex);
      if (!blocks.length) continue;
      const volumes = blocks.map(volumeOf).filter((v): v is number => v !== null);
      const timed = blocks.filter((b) => b.workMs !== null);
      const detail: Record<string, number> = {};
      const faults: Record<string, number> = {};
      const biomech: Record<string, number> = {};
      for (const b of blocks) {
        addInto(detail, b.detail);
        addInto(faults, b.faults);
        // A reading is a summary, not a count: the last block's stands.
        Object.assign(biomech, b.biomech);
      }
      out.push({
        session: s,
        day: s.day,
        exercise: ex,
        volume: volumes.length ? sum(volumes) : null,
        sets: sum(blocks.map((b) => b.sets)),
        workMs: timed.length ? sum(timed.map((b) => b.workMs!)) : null,
        restMs: sum(blocks.map((b) => b.restMs)),
        detail,
        faults,
        biomech,
      });
    }
  }
  return out;
}

/** The mean technique score of a row's graded punches, or null. */
export function scoreOf(r: Row): number | null {
  const n = r.detail.graded ?? 0;
  return n > 0 ? Math.round((r.detail.formPoints ?? 0) / n) : null;
}

/** A measure of a row the trend chart plots; `better` says which way a record goes. */
export interface AnalysisMetric {
  id: string;
  label: string;
  unit: string;
  digits: number;
  better: 'higher' | 'lower';
  read(r: Row): number | null;
}

/** The one table of journal measures: the filter, the trend, the bests and the docs read it. */
export const ANALYSIS_METRICS: readonly AnalysisMetric[] = [
  { id: 'volume', label: 'Objem (opakování, kruhy, údery)', unit: '', digits: 0,
    better: 'higher', read: (r) => r.volume },
  { id: 'sets', label: 'Série a kola', unit: '', digits: 0, better: 'higher',
    read: (r) => r.sets },
  { id: 'work', label: 'Čas práce a výdrže', unit: 'min', digits: 1, better: 'higher',
    // A hold's time is the seconds held in line, not the whole set.
    read: (r) => (r.detail.heldS !== undefined ? r.detail.heldS / 60
      : r.workMs === null ? null : r.workMs / 60000) },
  { id: 'tempo', label: 'Tempo', unit: '/min', digits: 0, better: 'higher',
    read: (r) => (r.volume !== null && r.workMs ? r.volume / (r.workMs / 60000) : null) },
  { id: 'score', label: 'Technika (body)', unit: 'b', digits: 0, better: 'higher',
    read: scoreOf },
  // Rest per break between sets: a single set has no break, so it sets no record of rest.
  { id: 'rest', label: 'Pauza mezi sériemi', unit: 's', digits: 0, better: 'lower',
    read: (r) => (r.sets > 1 ? r.restMs / (r.sets - 1) / 1000 : null) },
];

export const analysisMetric = (id: string): AnalysisMetric =>
  ANALYSIS_METRICS.find((m) => m.id === id) ?? ANALYSIS_METRICS[0];

/** A point of a trend: the day, the value and the record it came from. */
export interface Point {
  day: string;
  value: number;
  session: string;
}

/** Per exercise, the metric's value in every training that has it, oldest first. */
export function trend(rows: readonly Row[], read: (r: Row) => number | null):
  Array<{ exercise: Exercise; points: Point[] }> {
  return EXERCISES.map((exercise) => ({
    exercise,
    points: rows.filter((r) => r.exercise === exercise).flatMap((r) => {
      const v = read(r);
      return v === null ? [] : [{ day: r.day, value: v, session: r.session.id }];
    }),
  })).filter((s) => s.points.length > 0);
}

/**
 * A biomechanics reading the journal can keep for a training: a punch, rep or energy metric
 * with a unit, summarised at the end of the exercise, not a live stream (the segments' energy
 * chart, the sparkline). Counts the kernel keeps beside the analysers' own are left out.
 */
export const isSummary = (m: Metric): boolean => m.source === 'kernel'
  && ['punch', 'rep', 'energy'].includes(m.group) && m.unit !== '' && m.chart !== 'energy'
  && m.anchor !== 'spark';

/** The metric table's rows the rows hold readings of, in the table's order. */
export function biomechMetrics(rows: readonly Row[]): Metric[] {
  return METRICS.filter((m) => rows.some((r) => r.biomech[m.id] !== undefined));
}

/** How the rows of an aggregate are counted, and the records behind each bar. */
export interface Tally {
  id: string;
  count: number;
  sessions: string[];
}

function tally(ids: readonly string[], rows: readonly Row[],
  count: (r: Row, id: string) => number): Tally[] {
  return ids.map((id) => {
    const hit = rows.filter((r) => count(r, id) > 0);
    return {
      id,
      count: sum(hit.map((r) => count(r, id))),
      sessions: [...new Set(hit.map((r) => r.session.id))],
    };
  });
}

/** Punches by kind (PUNCH_KINDS), with the records each came from. */
export const punchMix = (rows: readonly Row[]): Tally[] =>
  tally(PUNCH_KINDS, rows, (r, k) => r.detail[k] ?? 0);

/** Graded trainings by school grade (GRADES, 1 best). */
export const gradeDistribution = (rows: readonly Row[]): Tally[] =>
  tally(GRADES.map((g) => String(g.grade)), rows, (r, g) => {
    const s = scoreOf(r);
    return s !== null && String(gradeOf(s).grade) === g ? 1 : 0;
  });

/** Faults the rows recorded, most frequent first: the glossary's faults, then unknown keys. */
export function faultFrequency(rows: readonly Row[]): Tally[] {
  const known = FAULTS.map((f) => f.id as string);
  const extra = [...new Set(rows.flatMap((r) => Object.keys(r.faults)))]
    .filter((k) => !known.includes(k)).sort();
  return tally([...known, ...extra], rows, (r, k) => r.faults[k] ?? 0)
    .filter((t) => t.count > 0)
    .sort((a, b) => b.count - a.count);
}

/** One week of the load chart: trained days against the goal, and the work done. */
export interface Week {
  /** Monday, YYYY-MM-DD. */
  week: string;
  days: number;
  trainings: number;
  workMs: number;
  met: boolean;
  /** The week holds `today` and has not ended: it is not yet missed. */
  open: boolean;
}

/** The longest stretch the load chart draws, in weeks. */
export const MAX_WEEKS = 104;

/** Monday-aligned weeks from `from` to `to`, each with its trained days and work. */
export function weeklyLoad(sessions: readonly Session[], goal: number, from: string,
  to: string, today: string): Week[] {
  const first = weekStart(parseDay(from));
  const last = weekStart(parseDay(to));
  const n = Math.min(MAX_WEEKS, Math.round((last.getTime() - first.getTime()) / 6048e5) + 1);
  const start = addDays(last, -7 * (n - 1));
  return Array.from({ length: n }, (_, i) => {
    const week = dayOf(addDays(start, 7 * i));
    const end = dayOf(addDays(start, 7 * i + 6));
    const list = sessions.filter((s) => s.day >= week && s.day <= end);
    const days = new Set(list.map((s) => s.day)).size;
    return {
      week,
      days,
      trainings: list.length,
      workMs: sum(list.map((s) => s.totals.workMs)),
      met: days >= goal,
      open: today >= week && today <= end,
    };
  });
}

/** An exercise's best training by a metric, and how its last training compares to the one
 *  before it. */
export interface Best {
  exercise: Exercise;
  metric: AnalysisMetric;
  best: { value: number; row: Row };
  last: number;
  /** last minus the previous training's value; null with one training. */
  change: number | null;
}

/** Personal bests and the latest progression, per exercise and journal measure. */
export function bests(rows: readonly Row[]): Best[] {
  const out: Best[] = [];
  for (const ex of EXERCISES) {
    const own = rows.filter((r) => r.exercise === ex);
    for (const metric of ANALYSIS_METRICS) {
      const vals = own.flatMap((row) => {
        const value = metric.read(row);
        return value === null ? [] : [{ value, row }];
      });
      if (!vals.length) continue;
      const pick = metric.better === 'higher'
        ? (a: number, b: number) => b > a : (a: number, b: number) => b < a;
      const best = vals.reduce((a, b) => (pick(a.value, b.value) ? b : a));
      const last = vals[vals.length - 1].value;
      const change = vals.length > 1 ? last - vals[vals.length - 2].value : null;
      out.push({ exercise: ex, metric, best, last, change });
    }
  }
  return out;
}

/** What a drill-down opens: the records behind one mark of one chart. */
export const DRILL_KINDS = ['all', 'goal', 'session', 'week', 'fault', 'punch', 'grade'] as const;
export type DrillKind = (typeof DRILL_KINDS)[number];
export interface Drill {
  kind: DrillKind;
  key: string;
}

/** The records behind a drill, newest first. */
export function drillSessions(rows: readonly Row[], d: Drill): Session[] {
  const met = d.kind === 'goal' ? metWeeks(rows, Number(d.key)) : new Set<string>();
  const hit = (r: Row): boolean => {
    switch (d.kind) {
      case 'all': return true;
      case 'goal': return met.has(dayOf(weekStart(parseDay(r.day))));
      case 'session': return r.session.id === d.key;
      case 'week': return r.day >= d.key && r.day <= dayOf(addDays(parseDay(d.key), 6));
      case 'fault': return (r.faults[d.key] ?? 0) > 0;
      case 'punch': return (r.detail[d.key] ?? 0) > 0;
      case 'grade': {
        const s = scoreOf(r);
        return s !== null && String(gradeOf(s).grade) === d.key;
      }
    }
  };
  const seen = new Map<string, Session>();
  for (const r of rows) if (hit(r)) seen.set(r.session.id, r.session);
  return [...seen.values()].sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

/** Mondays of the weeks whose rows reach `goal` trained days. */
function metWeeks(rows: readonly Row[], goal: number): Set<string> {
  const days = new Map<string, Set<string>>();
  for (const r of rows) {
    const w = dayOf(weekStart(parseDay(r.day)));
    days.set(w, (days.get(w) ?? new Set()).add(r.day));
  }
  return new Set([...days].filter(([, d]) => d.size >= goal).map(([w]) => w));
}

/** A trend needs at least this many trainings of an exercise to be read. */
export const TREND_MIN_POINTS = 3;
/** ... and the trainings must span at least this many days: three in one week say nothing. */
export const TREND_MIN_DAYS = 7;
/** Below this change per week, relative to the mean, a measure is on a plateau. */
export const FLAT_PER_WEEK = 0.03;
/** The journal measures the insights read a trend of. */
export const INSIGHT_METRICS = ['volume', 'score'] as const;

/** Least-squares slope of the points, in value per day. */
export function slope(points: readonly Point[]): number {
  const xs = points.map((p) => Date.parse(p.day) / 864e5);
  const mx = sum(xs) / xs.length;
  const my = sum(points.map((p) => p.value)) / points.length;
  const sxx = sum(xs.map((x) => (x - mx) ** 2));
  return sxx === 0 ? 0 : sum(xs.map((x, i) => (x - mx) * (points[i].value - my))) / sxx;
}

/** What the trend of one measure of one exercise says: rising, falling or a plateau. */
export interface TrendInsight {
  exercise: Exercise;
  metric: AnalysisMetric;
  points: number;
  /** Change per week relative to the mean (0.1 = 10 % a week). */
  perWeek: number;
  direction: 'up' | 'down' | 'flat';
}

/** The trends the rows let the page infer, strongest change first. */
export function trendInsights(rows: readonly Row[]): TrendInsight[] {
  const out: TrendInsight[] = [];
  for (const id of INSIGHT_METRICS) {
    const metric = analysisMetric(id);
    for (const t of trend(rows, metric.read)) {
      const span = (Date.parse(t.points[t.points.length - 1].day) - Date.parse(t.points[0].day))
        / 864e5;
      if (t.points.length < TREND_MIN_POINTS || span < TREND_MIN_DAYS) continue;
      const mean = sum(t.points.map((p) => p.value)) / t.points.length;
      const perWeek = mean === 0 ? 0 : (slope(t.points) * 7) / mean;
      const direction = Math.abs(perWeek) < FLAT_PER_WEEK ? 'flat' : perWeek > 0 ? 'up' : 'down';
      out.push({ exercise: t.exercise, metric, points: t.points.length, perWeek, direction });
    }
  }
  return out.sort((a, b) => Math.abs(b.perWeek) - Math.abs(a.perWeek));
}

/**
 * How the weekly goal went: weeks met, of how many, and the run of met weeks up to the last.
 * This week counts once it is met or over, never as missed while days of it are left.
 */
export function goalInsight(weeks: readonly Week[]): { met: number; weeks: number;
  streak: number } {
  const judged = weeks.filter((w) => w.met || !w.open);
  let streak = 0;
  for (let i = judged.length - 1; i >= 0 && judged[i].met; i--) streak++;
  return { met: judged.filter((w) => w.met).length, weeks: judged.length, streak };
}

/** The page's state, all of it in the address: filters, the chosen measures, the drill. */
export interface AnalysisState {
  ex: Exercise | null;
  from: string | null;
  to: string | null;
  metric: string;
  bio: string | null;
  drill: Drill | null;
  demo: boolean;
}

/** Whether a drill from an address names something that can exist: a week is a Monday, a
 *  grade one of GRADES, a goal 1 to 7 days. */
export function validDrill(kind: string, key: string): boolean {
  switch (kind) {
    case 'all': return key === 'range';
    case 'goal': return /^[1-7]$/.test(key);
    case 'week': return isDay(key) && parseDay(key).getDay() === 1;
    case 'grade': return GRADES.some((g) => String(g.grade) === key);
    case 'session': case 'fault': case 'punch': return key.length > 0;
    default: return false;
  }
}

/** The state an address carries; anything malformed is dropped, not rendered as a blank. */
export function parseState(p: URLSearchParams): AnalysisState {
  const ex = p.get('ex');
  const from = p.get('from');
  const to = p.get('to');
  const metric = p.get('metric') ?? '';
  const drill = /^([a-z]+):(.+)$/.exec(p.get('drill') ?? '');
  return {
    ex: EXERCISES.includes(ex as Exercise) ? ex as Exercise : null,
    from: isDay(from) ? from : null,
    to: isDay(to) ? to : null,
    metric: ANALYSIS_METRICS.some((m) => m.id === metric) ? metric : 'volume',
    bio: METRICS.some((m) => m.id === p.get('bio')) ? p.get('bio') : null,
    drill: drill && validDrill(drill[1], drill[2])
      ? { kind: drill[1] as DrillKind, key: drill[2] } : null,
    demo: p.get('demo') === '1',
  };
}

/** The address keys of a state (null removes a key). */
export function stateParams(s: AnalysisState): Record<string, string | null> {
  return {
    ex: s.ex,
    from: s.from,
    to: s.to,
    metric: s.metric === 'volume' ? null : s.metric,
    bio: s.bio,
    drill: s.drill ? `${s.drill.kind}:${s.drill.key}` : null,
    demo: s.demo ? '1' : null,
  };
}

/** The date range a state shows: its own, else the journal's first day to today. */
export function rangeOf(s: AnalysisState, sessions: readonly Session[], today: Date):
  { from: string; to: string } {
  const days = sessions.map((x) => x.day).sort();
  const t = dayOf(today);
  const to = s.to ?? (days.length && days[days.length - 1] > t ? days[days.length - 1] : t);
  const from = s.from ?? (days[0] ?? dayOf(addDays(today, -27)));
  return from <= to ? { from, to } : { from: to, to: from };
}

/** The records and rows a state selects: the date range, then the exercise. */
export function select(s: AnalysisState, sessions: readonly Session[], today: Date) {
  const range = rangeOf(s, sessions, today);
  const inRange = sessions.filter((x) => x.day >= range.from && x.day <= range.to);
  const rows = rowsOf(inRange).filter((r) => !s.ex || r.exercise === s.ex);
  const ids = new Set(rows.map((r) => r.session.id));
  // The weekly goal is about training days, whatever was trained: it reads `all`.
  return { range, sessions: inRange.filter((x) => ids.has(x.id)), rows, all: inRange };
}
