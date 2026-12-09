import { afterEach, describe, expect, it, vi } from 'vitest';
import { FAULTS } from '../../src/analysis/glossary';
import { GRADES } from '../../src/analysis/grading';
import { PUNCH_KINDS } from '../../src/analysis/techniques';
import { METRICS } from '../../src/biomech/metrics';
import { adoptKernel, kernelModule, scriptFailure } from '../../src/kernel/scripts';
import {
  analysisMetric, ANALYSIS_METRICS, bests, biomechMetrics, drillSessions, faultFrequency,
  FLAT_PER_WEEK, goalInsight, gradeDistribution, isSummary, MAX_WEEKS, parseState, punchMix,
  rangeOf, rowsOf, scoreOf, select, slope, stateParams, trend, trendInsights, TREND_MIN_DAYS,
  TREND_MIN_POINTS, validDrill, volumeOf, weeklyLoad, type AnalysisState, type Week,
} from '../../src/store/analyses';
import {
  DEMO_SEED, DEMO_WEEKS, demoJournal, replayOf, runTemplate, scaleBlock, seeded, TEMPLATE_MS,
  templates,
} from '../../src/store/demo';
import {
  demoJournalAsync, demoTemplates, forgetTemplates, parts, workerCount, type DemoWorker,
  type Spawn,
} from '../../src/store/demo-client';
import {
  answer, serve, type DemoReply, type DemoRequest, type WorkerScope,
} from '../../src/store/demo-worker';
import { validateSession } from '../../src/store/journal';
import type { Session } from '../../src/store/types';
import { EXERCISES, type Exercise } from '../../src/vision/types';
import { totalsOf } from '../../src/workout/totals';
import type { Block } from '../../src/workout/types';

function rec(id: string, day: string, blocks: Block[], hour = 8): Session {
  return {
    id, day, startedAt: `${day}T${String(hour).padStart(2, '0')}:00:00.000Z`, source: 'camera',
    blocks, totals: totalsOf(blocks), hash: 'x',
  };
}

const box = (over: Partial<Block> = {}): Block => ({
  exercise: 'shadowbox', sets: 1, workMs: 120000, restMs: 0, reps: null, ...over,
});

/** A fixed journal: four trainings over two weeks of November 2026. */
const JOURNAL: Session[] = [
  rec('s3', '2026-11-12', [
    box({ workMs: 100000, detail: { straight: 20, graded: 20, formPoints: 1000 },
      biomech: { punchSpeed: 4 } }),
    box({ workMs: 50000, detail: { hook: 5 }, biomech: { punchSpeed: 5 } }),
  ]),
  rec('s1', '2026-11-02', [
    box({ detail: { straight: 10, hook: 4, left: 7, graded: 10, formPoints: 900 },
      faults: { guardDown: 2 }, biomech: { punchSpeed: 3.5, retraction: 200 } }),
    { exercise: 'pushups', sets: 2, workMs: null, restMs: 45000, reps: 10,
      faults: { hipsSag: 1 } },
  ]),
  rec('s2', '2026-11-04', [
    { exercise: 'pushups', sets: 1, workMs: null, restMs: 0, reps: 15 },
    { exercise: 'armCircles', sets: 1, workMs: 60000, restMs: 60000, reps: null,
      detail: { forward: 20, backward: 10 }, faults: { bentArms: 1, mystery: 2 } },
  ]),
  rec('s4', '2026-11-12', [
    { exercise: 'armCircles', sets: 1, workMs: 30000, restMs: 0, reps: null },
  ], 18),
];

const state = (over: Partial<AnalysisState> = {}): AnalysisState => ({
  ex: null, from: null, to: null, metric: 'volume', bio: null, drill: null, demo: false, ...over,
});

describe('analyses: rows of the journal', () => {
  it('counts reps, else punches and circles, else nothing', () => {
    expect(volumeOf(JOURNAL[1].blocks[1])).toBe(10);
    expect(volumeOf(JOURNAL[1].blocks[0])).toBe(14);
    expect(volumeOf(JOURNAL[2].blocks[1])).toBe(30);
    expect(volumeOf(JOURNAL[3].blocks[0])).toBeNull();
  });

  it('gives one row per exercise per training, oldest first, blocks merged', () => {
    const rows = rowsOf(JOURNAL);
    expect(rows.map((r) => `${r.session.id}:${r.exercise}`)).toEqual([
      's1:pushups', 's1:shadowbox', 's2:armCircles', 's2:pushups', 's3:shadowbox',
      's4:armCircles',
    ].sort((a, b) => order(a) - order(b)));
    const s3 = rows.find((r) => r.session.id === 's3')!;
    expect(s3).toMatchObject({ volume: 25, sets: 2, workMs: 150000, restMs: 0 });
    expect(s3.detail).toEqual({ straight: 20, graded: 20, formPoints: 1000, hook: 5 });
    expect(s3.biomech).toEqual({ punchSpeed: 5 });
    const push = rows.find((r) => r.session.id === 's1' && r.exercise === 'pushups')!;
    expect(push.workMs).toBeNull();
    expect(push.faults).toEqual({ hipsSag: 1 });
    expect(rows.find((r) => r.session.id === 's4')!.volume).toBeNull();
  });

  it('scores the graded punches, and nothing without them', () => {
    const rows = rowsOf(JOURNAL);
    expect(scoreOf(rows.find((r) => r.session.id === 's1' && r.exercise === 'shadowbox')!))
      .toBe(90);
    expect(scoreOf(rows.find((r) => r.session.id === 's3')!)).toBe(50);
    expect(scoreOf(rows.find((r) => r.session.id === 's4')!)).toBeNull();
  });
});

/** The order rowsOf gives: by the record's start, then by EXERCISES. */
function order(key: string): number {
  const [id, ex] = key.split(':');
  const s = JOURNAL.find((x) => x.id === id)!;
  return Date.parse(s.startedAt) + EXERCISES.indexOf(ex as never);
}

describe('analyses: the measures', () => {
  const rows = rowsOf(JOURNAL);
  const s2c = rows.find((r) => r.session.id === 's2' && r.exercise === 'armCircles')!;
  const s1p = rows.find((r) => r.session.id === 's1' && r.exercise === 'pushups')!;
  const read = (id: string, r = s2c) => analysisMetric(id).read(r);

  it('reads every measure of the table, null where it means nothing', () => {
    expect(ANALYSIS_METRICS.map((m) => m.id)).toEqual(
      ['volume', 'sets', 'work', 'tempo', 'score', 'rest']);
    expect(read('volume')).toBe(30);
    expect(read('sets')).toBe(1);
    expect(read('work')).toBe(1);
    expect(read('tempo')).toBe(30);
    expect(read('score')).toBeNull();
    expect(read('rest')).toBeNull();
    expect(read('rest', s1p)).toBe(45);
    expect(read('work', s1p)).toBeNull();
    expect(read('tempo', s1p)).toBeNull();
  });

  it('falls back to the volume for an unknown measure', () => {
    expect(analysisMetric('nope').id).toBe('volume');
  });

  it('plots each exercise that has the measure, oldest first', () => {
    const t = trend(rows, analysisMetric('score').read);
    expect(t).toEqual([{ exercise: 'shadowbox', points: [
      { day: '2026-11-02', value: 90, session: 's1' },
      { day: '2026-11-12', value: 50, session: 's3' },
    ] }]);
  });

  it('keeps biomechanics summaries from the metric table, in its order', () => {
    const summary = METRICS.filter(isSummary).map((m) => m.id);
    expect(summary).toContain('punchSpeed');
    expect(summary).toContain('repPower');
    expect(summary).not.toContain('kineticEnergy');
    expect(summary.some((id) => id.startsWith('ke_'))).toBe(false);
    expect(summary).not.toContain('reps');
    expect(biomechMetrics(rows).map((m) => m.id)).toEqual(['punchSpeed', 'retraction']);
  });
});

describe('analyses: aggregates', () => {
  const rows = rowsOf(JOURNAL);

  it('mixes punches by every kind the analyser knows', () => {
    const mix = punchMix(rows);
    expect(mix.map((p) => p.id)).toEqual([...PUNCH_KINDS]);
    expect(mix.find((p) => p.id === 'straight')).toEqual({ id: 'straight', count: 30,
      sessions: ['s1', 's3'] });
    expect(mix.find((p) => p.id === 'overhand')!.count).toBe(0);
  });

  it('distributes graded trainings over the school grades', () => {
    const g = gradeDistribution(rows);
    expect(g.map((x) => x.id)).toEqual(GRADES.map((x) => String(x.grade)));
    expect(g.find((x) => x.id === '1')).toEqual({ id: '1', count: 1, sessions: ['s1'] });
    expect(g.find((x) => x.id === '4')).toEqual({ id: '4', count: 1, sessions: ['s3'] });
  });

  it('orders faults by frequency, unknown keys included', () => {
    const f = faultFrequency(rows);
    expect(f.map((x) => [x.id, x.count])).toEqual([
      ['guardDown', 2], ['mystery', 2], ['hipsSag', 1], ['bentArms', 1],
    ].sort((a, b) => (b[1] as number) - (a[1] as number)));
    expect(f.every((x) => FAULTS.some((k) => k.id === x.id) || x.id === 'mystery')).toBe(true);
  });

  it('loads Monday-aligned weeks against the goal, at most MAX_WEEKS of them', () => {
    const w = weeklyLoad(JOURNAL, 2, '2026-11-03', '2026-11-16', '2026-11-20');
    expect(w.map((x) => x.week)).toEqual(['2026-11-02', '2026-11-09', '2026-11-16']);
    expect(w[0]).toEqual({ week: '2026-11-02', days: 2, trainings: 2, workMs: 180000, met: true,
      open: false });
    expect(w[1]).toMatchObject({ days: 1, trainings: 2, met: false, open: false });
    expect(w[2]).toMatchObject({ days: 0, trainings: 0, workMs: 0, open: true });
    expect(weeklyLoad([], 3, '2020-01-01', '2026-11-16', '2026-11-16')).toHaveLength(MAX_WEEKS);
  });

  it('keeps the week of today open from its Monday through its Sunday', () => {
    const open = (today: string) =>
      weeklyLoad(JOURNAL, 2, '2026-11-09', '2026-11-09', today)[0].open;
    expect(open('2026-11-08')).toBe(false);
    expect(open('2026-11-09')).toBe(true);
    expect(open('2026-11-15')).toBe(true);
    expect(open('2026-11-16')).toBe(false);
  });

  it('finds personal bests and the latest change, the lowest rest being the best', () => {
    const b = bests(rows);
    const of = (ex: string, m: string) => b.find((x) => x.exercise === ex && x.metric.id === m)!;
    expect(of('shadowbox', 'volume')).toMatchObject({ last: 25, change: 11 });
    expect(of('shadowbox', 'volume').best.value).toBe(25);
    expect(of('shadowbox', 'score').best.row.session.id).toBe('s1');
    expect(b.some((x) => x.exercise === 'armCircles' && x.metric.id === 'rest')).toBe(false);
    expect(of('pushups', 'rest').best.value).toBe(45);
    const breaks = rowsOf([30000, 90000, 60000].map((restMs, i) => rec(`r${i}`,
      `2026-11-0${2 + i}`, [{ exercise: 'pushups', sets: 3, workMs: null, restMs, reps: 20 }])));
    const rest = bests(breaks).find((x) => x.metric.id === 'rest')!;
    expect(rest.best.value).toBe(15);
    expect(rest.best.row.session.id).toBe('r0');
    expect(of('armCircles', 'volume')).toMatchObject({ last: 30, change: null });
    expect(of('pushups', 'volume')).toMatchObject({ last: 15, change: 5 });
  });

  it('drills from an aggregate to the trainings behind it, newest first', () => {
    const ids = (kind: string, key: string) =>
      drillSessions(rows, { kind: kind as never, key }).map((s) => s.id);
    expect(ids('session', 's2')).toEqual(['s2']);
    expect(ids('week', '2026-11-09')).toEqual(['s4', 's3']);
    expect(ids('fault', 'guardDown')).toEqual(['s1']);
    expect(ids('punch', 'straight')).toEqual(['s3', 's1']);
    expect(ids('grade', '4')).toEqual(['s3']);
    expect(ids('grade', '3')).toEqual([]);
    expect(ids('all', 'range')).toEqual(['s4', 's3', 's2', 's1']);
    expect(ids('goal', '2')).toEqual(['s2', 's1']);
    expect(ids('goal', '1')).toEqual(['s4', 's3', 's2', 's1']);
  });

  it('accepts only a drill that can exist', () => {
    for (const [kind, key] of [['all', 'range'], ['goal', '1'], ['goal', '7'],
      ['week', '2026-11-02'], ['grade', '1'], ['grade', '5'], ['session', 's1'],
      ['fault', 'guardDown'], ['punch', 'hook']]) expect(validDrill(kind, key)).toBe(true);
    for (const [kind, key] of [['all', 'other'], ['goal', '0'], ['goal', '8'], ['goal', '2.5'],
      ['week', 'x'], ['week', '2026-11-03'], ['week', '2026-02-30'], ['grade', '9'],
      ['grade', '0'], ['fault', ''], ['nope', 'x']]) expect(validDrill(kind, key)).toBe(false);
  });
});

describe('analyses: inferred insights', () => {
  const pts = (values: number[]) => values.map((value, i) => ({
    day: `2026-11-${String(2 + 7 * i).padStart(2, '0')}`, value, session: `p${i}` }));

  it('fits a least-squares slope per day', () => {
    expect(slope(pts([10, 17, 24]))).toBeCloseTo(1);
    expect(slope([{ day: '2026-11-02', value: 3, session: 'a' }])).toBe(0);
  });

  it('reads rising, falling and flat trends from enough trainings only', () => {
    const rows = (values: number[], ex: Block['exercise'] = 'pushups') => rowsOf(values.map(
      (reps, i) => rec(`t${ex}${i}`, pts(values)[i].day, [{ exercise: ex, sets: 1,
        workMs: null, restMs: 0, reps }])));
    const [up] = trendInsights(rows([10, 12, 14, 16]));
    expect(up).toMatchObject({ exercise: 'pushups', direction: 'up', points: 4 });
    expect(up.metric.id).toBe('volume');
    expect(up.perWeek).toBeCloseTo(2 / 13);
    expect(trendInsights(rows([16, 14, 12]))[0].direction).toBe('down');
    expect(trendInsights(rows([20, 20, 20.1]))[0].direction).toBe('flat');
    expect(trendInsights(rows([0, 0, 0]))[0]).toMatchObject({ perWeek: 0, direction: 'flat' });
    expect(trendInsights(rows([10, 12]))).toEqual([]);
    const within = (days: string[]) => trendInsights(rowsOf(days.map((day, i) => rec(`w${i}`,
      day, [{ exercise: 'pushups', sets: 1, workMs: null, restMs: 0, reps: 10 + 5 * i }]))));
    expect(within(['2026-11-02', '2026-11-02', '2026-11-02'])).toEqual([]);
    expect(within(['2026-11-02', '2026-11-04', '2026-11-08'])).toEqual([]);
    expect(within(['2026-11-02', '2026-11-04', '2026-11-09'])[0].direction).toBe('up');
    expect(TREND_MIN_DAYS).toBe(7);
    expect(TREND_MIN_POINTS).toBe(3);
    expect(FLAT_PER_WEEK).toBeGreaterThan(0);
    const both = trendInsights([...rows([10, 20, 30]), ...rows([10, 11, 12], 'shadowbox')]);
    expect(both.map((t) => t.exercise)).toEqual(['pushups', 'shadowbox']);
  });

  it('counts the met weeks and the run of them up to the last', () => {
    const w = (met: boolean, open = false): Week =>
      ({ week: 'x', days: 0, trainings: 0, workMs: 0, met, open });
    expect(goalInsight([w(true), w(false), w(true), w(true)])).toEqual({ met: 3, weeks: 4,
      streak: 2 });
    expect(goalInsight([w(true), w(false)]).streak).toBe(0);
  });

  it('never counts the week still under way as missed, and counts it once it is met', () => {
    const w = (met: boolean, open = false): Week =>
      ({ week: 'x', days: 0, trainings: 0, workMs: 0, met, open });
    expect(goalInsight([w(true), w(true), w(false, true)])).toEqual({ met: 2, weeks: 2,
      streak: 2 });
    expect(goalInsight([w(true), w(true), w(true, true)])).toEqual({ met: 3, weeks: 3,
      streak: 3 });
    expect(goalInsight([w(false, true)])).toEqual({ met: 0, weeks: 0, streak: 0 });
  });
});

describe('analyses: generic over the catalogue', () => {
  it('gives every exercise of EXERCISES a row, a trend and its bests, with no edit here', () => {
    const blocks: Block[] = EXERCISES.map((exercise) => ({ exercise, sets: 1, workMs: 60000,
      restMs: 0, reps: 5 }));
    const rows = rowsOf([rec('g1', '2026-11-02', blocks), rec('g2', '2026-11-09', blocks)]);
    expect(rows.map((r) => r.exercise)).toEqual([...EXERCISES, ...EXERCISES]);
    expect(trend(rows, analysisMetric('volume').read).map((t) => t.exercise))
      .toEqual([...EXERCISES]);
    for (const ex of EXERCISES) {
      expect(bests(rows).filter((b) => b.exercise === ex).map((b) => b.metric.id))
        .toEqual(['volume', 'sets', 'work', 'tempo']);
    }
  });
});

describe('analyses: lunges, jumping jacks and the plank', () => {
  it('records them as the camera does: reps with their time, and the plank by its held time', () => {
    const good = (ex: string) => templates().find((x) => x.exercise === ex && !x.fault)!;
    for (const ex of ['lunges', 'jumpingJacks']) {
      const b = scaleBlock(good(ex), 1, 1, 2);
      expect(b.reps, ex).toBe(good(ex).summary.count * 2);
      expect(b.workMs, ex).toBe(good(ex).summary.durationMs * 2);
      const [row] = rowsOf([rec('r', '2026-11-02', [b])]);
      expect(analysisMetric('tempo').read(row), ex).toBeGreaterThan(0);
    }
    const hold = scaleBlock(good('plank'), 1, 1, 3);
    expect(hold.reps).toBeNull();
    expect(hold.detail).toEqual({ heldS: good('plank').summary.count * 3,
      bestS: good('plank').summary.detail.bestS });
    // A broken hold: the whole set lasted two minutes, the body was in line for one.
    const [row] = rowsOf([rec('p', '2026-11-02', [{ exercise: 'plank', sets: 2, workMs: 120000,
      restMs: 0, reps: null, detail: { heldS: 60, bestS: 35 }, faults: { plankSag: 2 } }])]);
    expect(row.volume).toBeNull();
    expect(analysisMetric('work').read(row)).toBe(1);
    expect(faultFrequency([row]).map((f) => f.id)).toEqual(['plankSag']);
  });
});

describe('analyses: state in the address', () => {
  it('reads a full address and writes it back', () => {
    const p = new URLSearchParams('ex=pushups&from=2026-11-01&to=2026-11-30&metric=tempo'
      + '&bio=punchSpeed&drill=fault:guardDown&demo=1');
    const s = parseState(p);
    expect(s).toEqual({ ex: 'pushups', from: '2026-11-01', to: '2026-11-30', metric: 'tempo',
      bio: 'punchSpeed', drill: { kind: 'fault', key: 'guardDown' }, demo: true });
    expect(stateParams(s)).toEqual({ ex: 'pushups', from: '2026-11-01', to: '2026-11-30',
      metric: 'tempo', bio: 'punchSpeed', drill: 'fault:guardDown', demo: '1' });
  });

  it('drops whatever is malformed', () => {
    const s = parseState(new URLSearchParams('ex=boxing&from=2026-02-30&to=x&metric=nope'
      + '&bio=nope&drill=nope:1'));
    expect(s).toEqual(state());
    expect(stateParams(s)).toEqual({ ex: null, from: null, to: null, metric: null, bio: null,
      drill: null, demo: null });
    expect(parseState(new URLSearchParams('drill=bad')).drill).toBeNull();
    for (const drill of ['grade:9', 'week:x', 'week:2026-11-03', 'goal:0', 'goal:8',
      'all:other']) {
      expect(parseState(new URLSearchParams({ drill })).drill).toBeNull();
    }
    expect(parseState(new URLSearchParams('drill=week:2026-11-02')).drill)
      .toEqual({ kind: 'week', key: '2026-11-02' });
  });

  it('defaults the range to the journal, and orders a reversed one', () => {
    const today = new Date(2026, 10, 20);
    expect(rangeOf(state(), JOURNAL, today)).toEqual({ from: '2026-11-02', to: '2026-11-20' });
    expect(rangeOf(state(), [], today)).toEqual({ from: '2026-10-24', to: '2026-11-20' });
    expect(rangeOf(state(), JOURNAL, new Date(2026, 10, 5)).to).toBe('2026-11-12');
    expect(rangeOf(state({ from: '2026-11-30', to: '2026-11-01' }), JOURNAL, today))
      .toEqual({ from: '2026-11-01', to: '2026-11-30' });
  });

  it('selects by range, then by exercise', () => {
    const today = new Date(2026, 10, 20);
    const s = select(state({ from: '2026-11-03', ex: 'armCircles' }), JOURNAL, today);
    expect(s.sessions.map((x) => x.id)).toEqual(['s2', 's4']);
    expect(s.rows.map((r) => r.exercise)).toEqual(['armCircles', 'armCircles']);
    expect(s.all.map((x) => x.id)).toEqual(['s3', 's2', 's4']);
  });
});

describe('demo journal: the synthetic athlete', () => {
  const today = new Date(2026, 11, 7);

  it('seeds a deterministic generator', () => {
    const a = seeded(1);
    const b = seeded(1);
    const xs = [a(), a(), a()];
    expect([b(), b(), b()]).toEqual(xs);
    expect(xs.every((x) => x >= 0 && x < 1)).toBe(true);
  });

  it('records a good-form run and a run per fault of every exercise', () => {
    const t = templates();
    expect(templates()).toBe(t);
    for (const ex of EXERCISES) expect(t.some((x) => x.exercise === ex && !x.fault)).toBe(true);
    expect(t.some((x) => x.fault === 'guardDown')).toBe(true);
    const box = t.find((x) => x.exercise === 'shadowbox' && !x.fault)!;
    expect(box.summary.count).toBeGreaterThan(0);
    expect(Object.keys(box.biomech)).toContain('punchSpeed');
    for (const x of t) {
      for (const id of Object.keys(x.biomech)) {
        expect(isSummary(METRICS.find((m) => m.id === id)!)).toBe(true);
      }
    }
    expect(runTemplate('pushups', 'pushups', null).summary.count).toBeGreaterThan(0);
  });

  it('scales a run: counted exercises by reps, timed ones by time, the score by form', () => {
    const t = templates();
    const push = scaleBlock(t.find((x) => x.exercise === 'pushups' && !x.fault)!, 2, 1, 2);
    expect(push.workMs).toBeNull();
    expect(push.reps).toBe(t.find((x) => x.exercise === 'pushups')!.summary.count * 4);
    expect(push.restMs).toBe(45000);
    expect(scaleBlock(t.find((x) => x.exercise === 'pushups')!, 1, 1, 3).restMs).toBe(90000);
    expect(scaleBlock(t.find((x) => x.exercise === 'pushups')!, 1, 1, 1).restMs).toBe(0);
    expect(scaleBlock(t.find((x) => x.exercise === 'armCircles')!, 1, 1, 2).restMs).toBe(60000);
    const box = t.find((x) => x.exercise === 'shadowbox' && !x.fault)!;
    const b = scaleBlock(box, 1, 2, 1);
    expect(b.reps).toBeNull();
    expect(b.workMs).toBe(box.summary.durationMs);
    expect(b.detail!.formPoints).toBe(b.detail!.graded * 100);
    // More sets is more of the same athlete: the tempo stays, only the totals grow.
    const tempo = (x: Block) => x.detail!.graded / x.workMs!;
    expect(tempo(scaleBlock(box, 1, 1, 3))).toBeCloseTo(tempo(scaleBlock(box, 1, 1, 1)), 5);
    expect(scaleBlock(box, 1, 1, 3).workMs).toBe(box.summary.durationMs * 3);
    const faulty = scaleBlock(t.find((x) => x.fault === 'hipsSag')!, 0.1, 1, 1);
    expect(faulty.faults!.hipsSag).toBeGreaterThanOrEqual(1);
  });

  it('is the same journal for the same day and seed, valid and labelled demo', () => {
    const j = demoJournal(today);
    expect(demoJournal(today)).toEqual(j);
    expect(demoJournal(today, DEMO_SEED + 1)).not.toEqual(j);
    expect(j.length).toBeGreaterThan(DEMO_WEEKS);
    for (const s of j) {
      expect(validateSession(s)).toEqual([]);
      expect(s.source).toBe('demo');
    }
    const days = j.map((s) => s.day);
    expect([...days].sort().reverse()).toEqual(days);
    expect(days[0] <= '2026-12-07').toBe(true);
    const rows = rowsOf(j);
    for (const ex of EXERCISES) expect(rows.some((r) => r.exercise === ex)).toBe(true);
    expect(faultFrequency(rows).length).toBeGreaterThan(0);
    expect(gradeDistribution(rows).some((g) => g.count > 0)).toBe(true);
    expect(biomechMetrics(rows).length).toBeGreaterThan(0);
  });

  it('gives every training at least one exercise', () => {
    // A seed whose generator skips every exercise of some day still trains one.
    for (let seed = 1; seed < 40; seed++) {
      for (const s of demoJournal(today, seed)) expect(s.blocks.length).toBeGreaterThan(0);
    }
  });
});

describe('replay hook for the 3D skeleton', () => {
  it('replays each block as the athlete: its worst fault with a motion, else the guide', () => {
    const s = rec('r', '2026-11-02', [
      { exercise: 'pushups', sets: 1, workMs: null, restMs: 0, reps: 5,
        faults: { mystery: 5, hipsSag: 3 } },
      box(),
    ]);
    expect(replayOf(s)).toEqual([
      { motion: 'pushupsSag', ms: TEMPLATE_MS },
      { motion: 'shadowbox', ms: TEMPLATE_MS },
    ]);
  });
});

describe('journal: biomechanics readings', () => {
  const base = rec('b', '2026-11-02', [box({ biomech: { punchFatigue: -12.5 } })]);
  it('accepts a negative reading and refuses NaN or text', () => {
    expect(validateSession(base)).toEqual([]);
    const nan = { ...base, blocks: [box({ biomech: { punchSpeed: Number.NaN } })] };
    expect(validateSession(nan)).toContain('block 0: bad biomech');
    const text = { ...base, blocks: [{ ...box(), biomech: { punchSpeed: 'fast' } }] };
    expect(validateSession(text)).toContain('block 0: bad biomech');
    const list = { ...base, blocks: [{ ...box(), biomech: [1] }] };
    expect(validateSession(list)).toContain('block 0: bad biomech');
  });
});

/** A worker in this process: replies as the real one would, after a turn of the event loop. */
function fakeWorker(reply: (req: DemoRequest) => DemoReply | 'crash'): DemoWorker & {
  asked: DemoRequest[]; terminated: boolean;
} {
  const w = {
    asked: [] as DemoRequest[],
    terminated: false,
    onmessage: null as DemoWorker['onmessage'],
    onerror: null as DemoWorker['onerror'],
    postMessage(req: DemoRequest) {
      w.asked.push(req);
      setTimeout(() => {
        const r = reply(req);
        if (r === 'crash') {
          w.onerror!({ message: 'boom', preventDefault() {} } as ErrorEvent);
        } else {
          w.onmessage!({ data: structuredClone(r) } as MessageEvent<DemoReply>);
        }
      }, 0);
    },
    terminate() {
      w.terminated = true;
    },
  };
  return w;
}

/** Workers answering from the templates the page itself ran (templates() runs them once). */
const canned = (req: DemoRequest): DemoReply =>
  ({ templates: templates().filter((t) => req.exercises.includes(t.exercise)) });

describe('the demo journal off the main thread (issue #117)', () => {
  const today = new Date(2026, 11, 7);

  afterEach(() => {
    forgetTemplates();
    vi.restoreAllMocks();
  });

  it('runs the templates the page would run, with the page\'s kernel', () => {
    const reply = answer({ exercises: ['plank'], kernel: kernelModule(), failure: null });
    expect(scriptFailure()).toBeNull();
    expect(reply).toEqual({ templates: templates().filter((t) => t.exercise === 'plank') });
    // Across the worker boundary nothing is lost.
    expect(structuredClone(reply)).toEqual(reply);
  });

  it('answers why when the kernel it was sent does not run, and keeps its own', () => {
    const empty = new WebAssembly.Module(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]));
    const before = kernelModule();
    const reply = answer({ exercises: ['plank'], kernel: empty, failure: null });
    expect(reply).toEqual({ error: expect.stringMatching(/no exercise scripts/) });
    expect(kernelModule()).toBe(before);
    adoptKernel(before, null);
    expect(kernelModule()).toBe(before);
  });

  it('answers every message its scope receives', async () => {
    const posted: DemoReply[] = [];
    const scope: WorkerScope = { onmessage: null, postMessage: (r) => void posted.push(r) };
    serve(scope);
    const req: DemoRequest = { exercises: [], kernel: kernelModule(), failure: null };
    scope.onmessage!({ data: req } as MessageEvent<DemoRequest>);
    expect(posted).toEqual([{ templates: [] }]);
    // The worker's entry serves its own global scope.
    const self: WorkerScope = { onmessage: null, postMessage: () => {} };
    vi.stubGlobal('self', self);
    await import('../../src/store/demo.worker');
    expect(self.onmessage).toBeTypeOf('function');
    vi.unstubAllGlobals();
  });

  it('splits the exercises between the workers, every one once, in order', () => {
    for (let n = 1; n <= EXERCISES.length + 1; n++) {
      const p = parts(EXERCISES, n);
      expect(p.length).toBeLessThanOrEqual(n);
      expect(p.every((x) => x.length > 0)).toBe(true);
      expect(p.flat()).toEqual(EXERCISES);
    }
    expect(workerCount(1)).toBe(1);
    expect(workerCount(3)).toBe(2);
    expect(workerCount(16)).toBe(4);
    expect(workerCount()).toBeGreaterThanOrEqual(1);
  });

  it('is the journal demoJournal() builds, its templates run in the workers', async () => {
    const workers: ReturnType<typeof fakeWorker>[] = [];
    const spawn: Spawn = () => {
      const w = fakeWorker(canned);
      workers.push(w);
      return w;
    };
    const journal = await demoJournalAsync(today, DEMO_SEED, spawn, 3);
    expect(journal).toEqual(demoJournal(today));
    expect(workers).toHaveLength(3);
    expect(workers.flatMap((w) => w.asked.flatMap((r) => r.exercises))).toEqual(EXERCISES);
    expect(workers.every((w) => w.terminated && w.asked[0].kernel === kernelModule())).toBe(true);
    // Once run, the templates serve every later journal of the page.
    expect(await demoJournalAsync(today, DEMO_SEED + 1, spawn, 3))
      .toEqual(demoJournal(today, DEMO_SEED + 1));
    expect(workers).toHaveLength(3);
  });

  it('runs a part on the page when its worker fails or cannot run it', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const failing = (ex: Exercise) => (req: DemoRequest) => (req.exercises.includes(ex)
      ? (ex === 'plank' ? 'crash' as const : { error: 'no kernel' }) : canned(req));
    for (const ex of ['plank', 'squats'] as const) {
      forgetTemplates();
      const got = await demoTemplates(() => fakeWorker(failing(ex)), EXERCISES.length);
      expect(got).toEqual(templates());
    }
    expect(warn).toHaveBeenCalledTimes(2);
    expect(String(warn.mock.calls[0][0])).toContain('boom');
    expect(String(warn.mock.calls[1][0])).toContain('no kernel');
  });
});
