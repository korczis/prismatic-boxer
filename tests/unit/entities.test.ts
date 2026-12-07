import { afterEach, describe, expect, it } from 'vitest';
import { FAULTS, GLOSSARY } from '../../src/analysis/glossary';
import { GRADES, RANKS } from '../../src/analysis/grading';
import { TECHNIQUES, type Technique } from '../../src/analysis/techniques';
import { METRICS, type Metric } from '../../src/biomech/metrics';
import { DemoStream, demoSeries } from '../../src/entities/demo';
import {
  constantNames, exerciseOfMotion, faultMetric, isConstant, namedPieces, quotedPieces,
} from '../../src/entities/derive';
import {
  blockPoints, exerciseCount, faultCount, gradedRunning, series, techniqueCount, trainingGrade,
  trainingScore,
} from '../../src/entities/journal';
import { unitOf } from '../../src/entities/kinds/body';
import { planDayId } from '../../src/entities/kinds/plans';
import { glossaryRef, techniqueKindOf } from '../../src/entities/kinds/refs';
import {
  buildWorld, facets, keyOf, kinds, neighbours, search, type World,
} from '../../src/entities/registry';
import { entityHref, entityPath, kindHref, parseEntityPath } from '../../src/entities/route';
import type { Context } from '../../src/entities/types';
import { SOURCES } from '../../src/guides/catalogue';
import { SEGMENTS } from '../../src/kernel/biomech';
import type { Session } from '../../src/store/types';
import {
  block, chartHtml, chartText, hubHtml, indexHtml, pageHtml, piece, type PageState,
} from '../../src/ui/entity-html';
import { find, kindNames, library, SHELF } from '../../src/ui/library';
import { JOINT_GROUPS } from '../../src/vision/framing';
import { EXERCISES } from '../../src/vision/types';
import { planRoutineId, PLANS, type Plan } from '../../src/workout/plans';

/** Two trainings: a graded shadowboxing one that followed a plan day, and push-ups. */
const SESSIONS: Session[] = [
  {
    id: 's-1', startedAt: '2026-12-01T08:30:00.000Z', day: '2026-12-01', source: 'routine',
    routineId: planRoutineId(PLANS[0], 0), hash: 'x',
    blocks: [
      { exercise: 'shadowbox', sets: 2, workMs: 120000, restMs: 30000, reps: null,
        detail: { straight: 20, hook: 5, slip: 2, '1-2': 3, left: 12, right: 13, graded: 25,
          formPoints: 25 * 80 }, faults: { guardDown: 2, bentPunch: 1 } },
      { exercise: 'pushups', sets: 2, workMs: null, restMs: 30000, reps: 10,
        detail: { reps: 10, partials: 1 }, faults: { hipsSag: 1 } },
      { exercise: 'armCircles', sets: 1, workMs: 60000, restMs: 0, reps: null,
        detail: { forward: 20, backward: 18 } },
    ],
    totals: { workMs: 180000, restMs: 60000, reps: 10, sets: 5, workIncomplete: true },
  },
  {
    id: 's-2', startedAt: '2026-12-03T18:00:00.000Z', day: '2026-12-03', source: 'manual',
    hash: 'y',
    blocks: [{ exercise: 'pushups', sets: 1, workMs: null, restMs: 0, reps: 12 }],
    totals: { workMs: 0, restMs: 0, reps: 12, sets: 1, workIncomplete: true },
  },
];
const CTX: Context = { sessions: SESSIONS };
const STATE: PageState = { open: null, at: 0.5, metric: null, side: 0, max: null };

let world: World;
const w = () => (world ??= buildWorld(CTX));
const has = (kind: string, id: string) => w().get({ kind, id }) !== undefined;

describe('every row of every table has a page', () => {
  it('exercises, techniques, faults, metrics, segments, joints and constants', () => {
    for (const ex of EXERCISES) expect(has('exercise', ex), ex).toBe(true);
    for (const t of TECHNIQUES) expect(has(techniqueKindOf(t), t.id), t.id).toBe(true);
    for (const f of FAULTS) expect(has('fault', f.id), f.id).toBe(true);
    for (const m of METRICS) expect(has('metric', m.id), m.id).toBe(true);
    for (const s of SEGMENTS) expect(has('segment', s.name), s.name).toBe(true);
    for (const j of Object.keys(JOINT_GROUPS)) expect(has('joint', j), j).toBe(true);
    const numeric = Object.keys(SOURCES).filter(isConstant);
    expect(constantNames()).toEqual(numeric);
    for (const c of numeric) expect(has('constant', c), c).toBe(true);
  });

  it('glossary entries, grades, ranks, plans, plan days and trainings', () => {
    for (const e of GLOSSARY) {
      const r = glossaryRef(e.id)!;
      expect(has(r.kind, r.id), e.id).toBe(true);
    }
    for (const g of GRADES) expect(has('grade', `grade-${g.grade}`)).toBe(true);
    for (const r of RANKS) expect(has('rank', `rank-${r.id}`)).toBe(true);
    for (const p of PLANS) {
      expect(has('plan', p.id)).toBe(true);
      p.days.forEach((_, d) => expect(has('planDay', planDayId(p, d))).toBe(true));
    }
    for (const s of SESSIONS) expect(has('session', s.id)).toBe(true);
    expect(glossaryRef('nothing')).toBeNull();
  });

  it('every page has a title, a summary, a facet, a section and renders with one h1', () => {
    for (const k of w().kinds) {
      for (const e of w().rows(k.id)) {
        expect(e.title && e.summary && e.facet, keyOf(e)).toBeTruthy();
        const html = pageHtml(w(), e, STATE);
        expect(html.match(/<h1/g), keyOf(e)).toHaveLength(1);
        expect(html).toContain('data-testid="entity-related"');
        expect(html).toContain('data-testid="entity-backlinks"');
        expect(html).not.toContain('undefined');
        expect(html).not.toContain('NaN');
      }
    }
  });

  it('every kind explains itself: intro, how to use, method, mistakes', () => {
    for (const k of kinds()) {
      expect(k.intro.length, k.id).toBeGreaterThan(60);
      expect(k.howTo.length, k.id).toBeGreaterThanOrEqual(3);
      expect(k.method.length, k.id).toBeGreaterThan(60);
      expect(k.mistakes.length, k.id).toBeGreaterThanOrEqual(1);
    }
  });
});

describe('the relation graph', () => {
  it('resolves every relation, and every relation walks back', () => {
    expect(w().broken).toEqual([]);
    expect(w().edges.length).toBeGreaterThan(500);
    for (const e of w().edges) {
      expect(w().back(e).some((b) => keyOf(b.from) === keyOf(e.from)), keyOf(e)).toBe(true);
      expect(w().out(e.from).some((r) => keyOf(r) === keyOf(e))).toBe(true);
    }
  });

  it('reports a relation to a row that does not exist', () => {
    const odd = { ...SESSIONS[1], id: 's-odd', blocks: [{ ...SESSIONS[1].blocks[0],
      faults: { probeFault: 1 } }] };
    expect(buildWorld({ sessions: [odd] }).broken.map((b) => keyOf(b)))
      .toEqual(['fault/probeFault']);
  });

  it('leaves no page an island', () => {
    const lonely = w().kinds.flatMap((k) => w().rows(k.id))
      .filter((e) => w().out(e).length + w().back(e).length === 0).map(keyOf);
    expect(lonely).toEqual([]);
  });

  it('derives the relations the brief names', () => {
    const out = (kind: string, id: string) => w().out({ kind, id }).map(keyOf);
    // A fault: its exercise, the metric that measures it, its thresholds, its trainings.
    expect(out('fault', 'shallow')).toEqual(expect.arrayContaining(['exercise/pushups',
      'metric/elbowAngle', 'constant/PUSHUP_SHALLOW', 'joint/elbows']));
    expect(w().back({ kind: 'fault', id: 'guardDown' }).map((b) => keyOf(b.from)))
      .toContain('session/s-1');
    // A technique: its exercise (the real coach decides), faults by shared threshold, metrics.
    expect(out('technique', 'jab')).toEqual(expect.arrayContaining(['exercise/shadowbox',
      'fault/bentPunch', 'constant/EXTENDED', 'metric/wristSpeed']));
    expect(out('combo', '1-2')).toEqual(expect.arrayContaining(['technique/jab',
      'technique/cross']));
    // A metric: the exercises it means something in, its joints.
    expect(out('metric', 'repPower')).toEqual(['exercise/pushups', 'joint/shoulders',
      'joint/wrists']);
    expect(out('session', 's-1')).toEqual(expect.arrayContaining([
      `planDay/${planDayId(PLANS[0], 0)}`, 'fault/hipsSag', 'technique/jab', 'defence/slip',
      'combo/1-2', 'grade/grade-2']));
    expect(faultMetric('guardDown')).toBeNull();
    expect(faultMetric('nothing')).toBeNull();
  });

  it('pages a kind with neighbours, facets and a search', () => {
    const ex = w().rows('exercise');
    expect(neighbours(w(), ex[0])!.prev.id).toBe(ex[ex.length - 1].id);
    expect(neighbours(w(), { kind: 'exercise', id: 'nothing' })).toBeNull();
    expect(facets(w(), 'technique').map(([f]) => f)).toEqual(['Spolehlivé', 'Experimentální']);
    expect(search(w(), 'fault', 'kliky', null).map((e) => e.id)).toContain('shallow');
    expect(search(w(), 'technique', '', 'Experimentální').map((e) => e.id))
      .toEqual(['bodyUppercut']);
    expect(search(w(), 'technique', 'nesmysl', null)).toEqual([]);
  });
});

describe('a new row appears everywhere with no other edit', () => {
  const pushed: Array<() => void> = [];
  const push = <T>(table: readonly T[], row: T) => {
    (table as T[]).push(row);
    pushed.push(() => (table as T[]).pop());
  };
  afterEach(() => pushed.splice(0).forEach((undo) => undo()));

  it('a technique, a footwork move, a metric, a plan and a training', () => {
    const base = TECHNIQUES[0];
    push<Technique>(TECHNIQUES, { ...base, id: 'probe-punch', name: 'Zkušební úder' });
    push<Technique>(TECHNIQUES, { ...base, id: 'probe-step', group: 'footwork' as never,
      name: 'Zkušební krok', numbers: undefined });
    push<Metric>(METRICS, { ...METRICS[0], id: 'probeSpeed', label: 'zkouška' });
    push<Plan>(PLANS, { ...PLANS[0], id: 'probe-plan', name: 'Zkušební plán' });
    const probe = { ...SESSIONS[1], id: 's-probe' };
    const fresh = buildWorld({ sessions: [...SESSIONS, probe] });
    for (const [kind, id] of [['technique', 'probe-punch'], ['technique', 'probe-step'],
      ['metric', 'probeSpeed'], ['plan', 'probe-plan'], ['planDay', 'probe-plan-1'],
      ['session', 's-probe']]) {
      expect(fresh.get({ kind, id }), `${kind}/${id}`).toBeDefined();
    }
    expect(fresh.broken).toEqual([]);
    expect(fresh.out({ kind: 'technique', id: 'probe-punch' }).map(keyOf))
      .toContain('exercise/shadowbox');
  });
});

describe('routes', () => {
  it('address every row and read the address back', () => {
    expect(entityPath({ kind: 'combo', id: '1-2' })).toBe('/k/combo/1-2');
    expect(entityHref({ kind: 'term', id: 'a b' }, { open: 'x' })).toBe('#/k/term/a%20b?open=x');
    expect(kindHref('fault', { f: 'Kliky' })).toBe('#/k/fault?f=Kliky');
    expect(parseEntityPath('/k')).toEqual({});
    expect(parseEntityPath('/k/fault')).toEqual({ kind: 'fault' });
    expect(parseEntityPath('/k/term/a%20b')).toEqual({ kind: 'term', id: 'a b' });
    expect(parseEntityPath('/k/term/%E0%A4%A')).toEqual({ kind: 'term', id: '%E0%A4%A' });
    expect(parseEntityPath('/knihovna')).toBeNull();
  });
});

describe('derivations', () => {
  it('reads constants in texts and units from the code', () => {
    expect(namedPieces('nic', ['NOT_A_CONSTANT'])).toEqual(['nic']);
    const named = namedPieces('nad EXTENDED a dál', ['EXTENDED']);
    expect(named[0]).toBe('nad ');
    expect(named[2]).toBe(' a dál');
    expect(quotedPieces('loket {PUSHUP_DOWN}.')[1]).toMatchObject({ constant: 'PUSHUP_DOWN' });
    expect(unitOf('PUSHUP_DOWN')).toBe('°');
    expect(unitOf('GUARD_GRACE')).toBe('ms');
    expect(unitOf('BENT_TOLERANCE')).toBe('°');
    expect(unitOf('RANK_RECENT')).toBe('');
    expect(exerciseOfMotion('idle')).toBeNull();
    expect(exerciseOfMotion('idle')).toBeNull();
  });

  it('streams a metric of the synthetic athlete through the kernel twin', () => {
    const angles = demoSeries('pushups', false, 'elbowAngle', 0, 3).map(([, v]) => v);
    const seen = angles.filter((v): v is number => v !== null);
    expect(seen.length).toBeGreaterThan(30);
    expect(Math.max(...seen) - Math.min(...seen)).toBeGreaterThan(30);
    const absent = new DemoStream('absent', false);
    expect(absent.step()).toBe(false);
    expect(absent.value('wristSpeed', 1)).toBe(0);
    expect(absent.value('punchSpeed', 0)).toBeNull();
  });

  it('reads the journal: faults, techniques, counts, score, grade, ranks, blocks', () => {
    const [s] = SESSIONS;
    expect(faultCount(s, 'guardDown')).toBe(2);
    expect(techniqueCount(s, 'jab')).toBe(20);
    expect(exerciseCount(s, 'shadowbox')).toBe(25);
    expect(exerciseCount(s, 'armCircles')).toBe(38);
    expect(exerciseCount(s, 'pushups')).toBe(10);
    expect(trainingScore(s)).toBe(80);
    expect(trainingGrade(s)).toBe(2);
    expect(trainingGrade(SESSIONS[1])).toBeNull();
    expect(gradedRunning(SESSIONS).map((p) => p.value)).toEqual([25, 25]);
    expect(blockPoints(s, (b) => b.exercise).map((p) => p.value)).toEqual([2, 10, 1]);
    expect(series(SESSIONS, () => 0)).toEqual([]);
  });

  it('feeds every journal chart of every page from the journal', () => {
    for (const k of w().kinds) {
      for (const e of w().rows(k.id)) {
        for (const c of e.charts) {
          if (c.type === 'journal') {
            for (const p of c.points(SESSIONS)) expect(Number.isFinite(p.value)).toBe(true);
          } else {
            expect(c.metrics.length, keyOf(e)).toBeGreaterThan(0);
            expect(c.metrics.every((m) => METRICS.some((x) => x.id === m))).toBe(true);
          }
        }
      }
    }
    const plan = w().get({ kind: 'plan', id: PLANS[0].id })!;
    const journal = plan.charts.find((c) => c.type === 'journal')!;
    expect(journal.type === 'journal' && journal.points(SESSIONS).length).toBe(1);
  });
});

describe('the HTML of the pages', () => {
  const page = (kind: string, id: string, s: Partial<PageState> = {}) =>
    pageHtml(w(), w().get({ kind, id })!, { ...STATE, ...s });

  it('renders blocks, pieces, charts and their states', () => {
    expect(piece('a<b')).toBe('a&lt;b');
    expect(piece({ constant: 'SWING', value: '0,25 m' })).toContain('0,25 m');
    expect(block({ t: 'list', ordered: true, items: [['x']] })).toContain('<ol');
    expect(block({ t: 'note', tone: 'info', parts: ['x'] })).toContain('role="note"');
    expect(block({ t: 'links', links: [{ label: 'a', href: '#/' }] })).toContain('href="#/"');
    const jab = w().get({ kind: 'technique', id: 'jab' })!;
    const demo = jab.charts.find((c) => c.type === 'demo')!;
    expect(chartText(demo, null)).toContain(demo.motion);
    expect(chartHtml(demo, 0, { ...STATE, metric: 'elbowAngle', side: 1, max: 'chart-0' }))
      .toContain('data-max="true"');
    expect(page('technique', 'jab', { max: 'figure', open: ['limits'] }))
      .toContain('data-testid="entity-figure" data-max="true"');
    expect(page('constant', 'SWING')).toContain('#L');
    expect(page('session', 's-2')).toContain('Ruční zápis');
  });

  it('renders the hub and every index', () => {
    expect(hubHtml(w()).match(/data-testid="kind-card"/g)).toHaveLength(w().kinds.length);
    for (const k of w().kinds) expect(indexHtml(w(), k, '', null)).toContain(k.intro);
    expect(indexHtml(w(), w().kind('technique')!, 'hak', 'Spolehlivé'))
      .toContain('aria-current="true"');
  });
});

describe('the library', () => {
  it('holds every public page once and leads to it', () => {
    const pages = w().kinds.filter((k) => !k.personal)
      .reduce((n, k) => n + w().rows(k.id).length, 0);
    const items = library();
    expect(items).toHaveLength(pages);
    expect(new Set(items.map((i) => i.href)).size).toBe(items.length);
    expect(items.every((i) => i.href.startsWith('#/k/'))).toBe(true);
    expect(Object.keys(kindNames())).not.toContain('session');
    expect(SHELF).toBeGreaterThan(0);
  });

  it('finds by every word, without accents, within a kind', () => {
    expect(find('HAK', 'technique').map((i) => i.id)).toContain('hook');
    expect(find('hak', 'plan')).toEqual([]);
    expect(find('kliky', 'exercise').map((i) => i.id)).toEqual(['pushups']);
    expect(find('kliky nesmysl', null)).toEqual([]);
    expect(find('  ', null)).toHaveLength(library().length);
  });
});
