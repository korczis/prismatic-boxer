import { afterEach, describe, expect, it } from 'vitest';
import { FAULTS, GLOSSARY } from '../../src/analysis/glossary';
import { GRADES, RANKS } from '../../src/analysis/grading';
import { TECHNIQUES, type Technique } from '../../src/analysis/techniques';
import { METRICS, type Metric } from '../../src/biomech/metrics';
import { axisOf, DemoStream, demoSeries } from '../../src/entities/demo';
import {
  cap, constantMetric, constantNames, constantText, decimal, exerciseOfMotion, faultMetric,
  isConstant, linesFor, namedPieces, quotedPieces, sourceOf, unitOf,
} from '../../src/entities/derive';
import {
  blockPoints, exerciseCount, faultCount, gradedRunning, series, techniqueCount, techniquesOf,
  TERM_SERIES, trainingGrade, trainingScore,
} from '../../src/entities/journal';
import { roleOf } from '../../src/entities/kinds/body';
import { planDayId } from '../../src/entities/kinds/plans';
import { glossaryRef, techniqueKindOf } from '../../src/entities/kinds/refs';
import {
  buildWorld, facets, keyOf, kinds, neighbours, search, type World,
} from '../../src/entities/registry';
import { entityHref, entityPath, kindHref, parseEntityPath } from '../../src/entities/route';
import type { ChartSpec, Context, Entity } from '../../src/entities/types';
import { SOURCES, THRESHOLDS } from '../../src/guides/catalogue';
import { SEGMENTS } from '../../src/kernel/biomech';
import type { Session } from '../../src/store/types';
import {
  block, chartHtml, chartText, facetsHtml, hubHtml, indexHtml, missingHtml, pageHtml, piece,
  relGroups, stepsFor, type PageState,
} from '../../src/ui/entity-html';
import { card, find, kindNames, library, SHELF } from '../../src/ui/library';
import { JOINT_GROUPS } from '../../src/vision/framing';
import { EXERCISES, LM } from '../../src/vision/types';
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
const STATE: PageState = { open: null, at: 0.5, metric: null, side: null, max: null };

let world: World;
const w = () => (world ??= buildWorld(CTX));
const has = (kind: string, id: string) => w().get({ kind, id }) !== undefined;
const row = (kind: string, id: string): Entity => w().get({ kind, id })!;
const every = (): Entity[] => w().kinds.flatMap((k) => w().rows(k.id));
type Demo = ChartSpec & { type: 'demo' };
type Journal = ChartSpec & { type: 'journal' };
const demoOf = (kind: string, id: string) =>
  row(kind, id).charts.find((c): c is Demo => c.type === 'demo');
const journalOf = (kind: string, id: string) =>
  row(kind, id).charts.find((c): c is Journal => c.type === 'journal');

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

  it('counts and shows a link declared on both sides once', () => {
    const box = { kind: 'exercise', id: 'shadowbox' };
    const led = new Set(w().out(box).map(keyOf));
    const extra = w().onlyBack(box).map((e) => keyOf(e.from));
    expect(extra.length).toBeGreaterThan(0);
    expect(extra.filter((k) => led.has(k))).toEqual([]);
    expect(w().near(box)).toBe(new Set([...led, ...w().back(box).map((e) => keyOf(e.from))]).size);
    expect(w().links).toBeLessThan(w().edges.length);
    expect(every().reduce((n, e) => n + w().near(e), 0)).toBe(2 * w().links);
    // A page shows every neighbour as one card.
    const ids = [...pageHtml(w(), row('exercise', 'shadowbox'), STATE)
      .matchAll(/data-testid="entity-card"\s+data-kind="(.+?)" data-id="(.+?)"/g)]
      .map((m) => `${m[1]}/${m[2]}`);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toHaveLength(w().near(box));
  });

  it('leaves no page an island', () => {
    const lonely = w().kinds.flatMap((k) => w().rows(k.id))
      .filter((e) => w().out(e).length + w().back(e).length === 0).map(keyOf);
    expect(lonely).toEqual([]);
    // A constant no technique names leads to the techniques read with the rest of its file.
    const read = (id: string) => w().out(row('constant', id)).map((r) => r.id);
    expect(read('HIPS_TURN')).toEqual(['slip', 'roll', 'duck', 'block', 'parry']);
    expect(read('FOOT_GAP')).toEqual(expect.arrayContaining(['stepLeft', 'leadPivot', '1-back']));
    expect(read('FOOT_GAP')).not.toContain('jab');
  });

  it('builds a combination of its punches and footwork, and follows the foot that moves', () => {
    const via = (kind: string, id: string, label: string) => w().out(row(kind, id))
      .filter((r) => r.via === label).map((r) => r.id);
    expect(via('combo', '1-2-pivot', 'skládá se z')).toEqual(['jab', 'cross', 'leadPivot']);
    expect(via('combo', '1-back', 'skládá se z')).toEqual(['jab', 'stepBack']);
    expect(via('technique', 'stepLeft', 'sleduje kloub')).toEqual(['ankles']);
    expect(row('technique', 'stepLeft').hook?.joints).toEqual([LM.lAnkle]);
    // A technique's page leads to it in the laboratory; an exercise is no row of that table.
    expect(pageHtml(w(), row('technique', 'stepLeft'), STATE))
      .toContain('href="#/laborator?technique=stepLeft&amp;speed=0.5"');
    expect(pageHtml(w(), row('exercise', 'pushups'), STATE)).not.toContain('figure-lab');
    expect(row('technique', 'leadPivot').hook?.joints).toEqual([LM.rAnkle]);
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
      `planDay/${planDayId(PLANS[0], 0)}`, 'fault/hipsSag', 'technique/jab', 'technique/cross',
      'defence/slip',
      'combo/1-2', 'grade/grade-2']));
    // Raised arms are the shoulder's angle; a knee ahead or inside and a lean are no joint's.
    expect(faultMetric('armsLow')?.id).toBe('shoulderAngle');
    for (const f of ['kneeForward', 'kneeValgus', 'torsoLean']) expect(faultMetric(f), f).toBeNull();
    expect(out('constant', 'LUNGE_SPLIT')).toEqual(['exercise/lunges']);
    expect(out('exercise', 'plank')).not.toContain('metric/reps');
    expect(faultMetric('guardDown')).toBeNull();
    expect(faultMetric('nothing')).toBeNull();
  });

  it('pages a kind with neighbours, facets and a search', () => {
    const ex = w().rows('exercise');
    expect(neighbours(w(), ex[0])!.prev.id).toBe(ex[ex.length - 1].id);
    expect(neighbours(w(), { kind: 'exercise', id: 'nothing' })).toBeNull();
    expect(facets(w(), 'technique').map(([f]) => f)).toEqual(['Spolehlivé', 'Experimentální']);
    expect(facets(w(), 'technique', 'jab').map(([, n]) => n)).toEqual([1, 1]);
    expect(search(w(), 'fault', 'kliky', null).map((e) => e.id)).toContain('shallow');
    expect(search(w(), 'technique', '', 'Experimentální').map((e) => e.id))
      .toEqual(TECHNIQUES.filter((t) => techniqueKindOf(t) === 'technique'
        && t.reliability === 'experimental').map((t) => t.id));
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
    const days = PLANS[0].days.map((d) => ({ ...d, steps: d.steps.map((x) =>
      (x.exercise === 'pushups' ? { ...x, exercise: 'squats' as const } : x)) }));
    push<Plan>(PLANS, { ...PLANS[0], id: 'probe-plan', name: 'Zkušební plán', days });
    const probe = { ...SESSIONS[1], id: 's-probe' };
    const fresh = buildWorld({ sessions: [...SESSIONS, probe] });
    for (const [kind, id] of [['technique', 'probe-punch'], ['technique', 'probe-step'],
      ['metric', 'probeSpeed'], ['plan', 'probe-plan'], ['planDay', 'probe-plan-1'],
      ['session', 's-probe']]) {
      expect(fresh.get({ kind, id }), `${kind}/${id}`).toBeDefined();
    }
    expect(fresh.broken).toEqual([]);
    const day = JSON.stringify(fresh.get({ kind: 'planDay', id: 'probe-plan-1' })!.sections);
    expect(day).toContain('["Dřepy",["10 dřepů"]]');
    expect(day).not.toContain('kliků');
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
    expect(unitOf('RANK_RECENT')).toBe('tréninků');
    expect(exerciseOfMotion('idle')).toBeNull();
    expect(exerciseOfMotion('idle')).toBeNull();
  });

  it('gives every constant its own unit, also under a shared comment', () => {
    expect(['BLOCK_RISE', 'BLOCK_ELBOW', 'BLOCK_HOLD', 'PARRY_SWEEP', 'PARRY_WINDOW',
      'BENT_BEST_MIN', 'BENT_BEST_MAX', 'PUNCH_WINDOW', 'SWING'].map(unitOf))
      .toEqual(['m', '°', 'ms', 'm', 'ms', '°', '°', 'ms', 'm']);
    expect(constantText('BLOCK_ELBOW')).toBe('110°');
    expect(constantText('BLOCK_HOLD')).toBe('0,25 s');
    expect(constantText('DEFENCE_GUARD')).toBe('50 %');
    for (const n of constantNames()) expect(constantText(n), n).not.toContain('undefined');
    // The derived unit and the guides' own agree; a multiple of a body length is a share there.
    const same: Record<string, string> = { degrees: 'deg', 'shoulder widths': 'share',
      'heights of the neck': 'share', 'torso lengths': 'share', 'hip widths': 'hips' };
    for (const [n, t] of Object.entries(THRESHOLDS)) {
      const unit = sourceOf(n).unit!;
      expect(same[unit] ?? unit, n).toBe(t.unit);
    }
  });

  it('says in Czech what a constant decides, from the rows that use it', () => {
    expect(roleOf('PUSHUP_DOWN')).toContain('Hluboký klik: loket pod 100°.');
    expect(roleOf('PUSHUP_DOWN')).toContain('Rozhoduje o chybě: Mělký klik.');
    expect(roleOf('BLOCK_HOLD')).toBe('Podle něj aplikace pozná: Kryt.');
    expect(roleOf('RETURN_FAST')).toBe('Stojí na něm heslo: Návrat do gardy.');
    expect(roleOf('HOME_SPEED')).toBe('Počítá s ním analyzátor cviku Shadowboxing.');
    expect(roleOf('POSE_GAP')).toContain('výpadů, panáků a planku');
    expect(constantText('JACK_FEET_OPEN')).toBe('2× šířka boků');
    expect(unitOf('JACK_FEET_OPEN')).toBe('šířky boků');
    expect(roleOf('LYING_TILT')).toContain('záběr kamery');
    expect(roleOf('KERNEL_STALL')).toContain('stahování jádra');
    expect(unitOf('KERNEL_STALL')).toBe('ms');
    expect(w().out(row('constant', 'KERNEL_STALL')).map((r) => r.id)).toContain('pushups');
    expect(roleOf('FOOT_GAP')).toBe('Patří k rozpoznání práce nohou.');
    // The English comment stays in its code block, never in the summary; every file has a role.
    for (const n of constantNames()) {
      expect(row('constant', n).summary, n).not.toContain(sourceOf(n).doc);
      expect(roleOf(n), n).not.toContain('Konstanta z');
    }
  });

  it('writes numbers and labels the Czech way', () => {
    expect([decimal(0.25), decimal(3), decimal(2, 1)]).toEqual(['0,25', '3', '2,0']);
    expect(cap('loket')).toBe('Loket');
    expect(cap('ω loket')).toBe('ω loket');
    expect(row('segment', 'trunk').summary).toContain('43,46 % hmotnosti');
    expect(row('metric', 'visibility').summary).toContain('Jistota bez jednotky');
    const digits = (id: string) => JSON.stringify(row('metric', id).sections);
    expect(digits('jerk')).toContain('celá čísla');
    expect(digits('wristSpeed')).toContain('1 desetinné místo');
    expect(digits('visibility')).toContain('2 desetinná místa');
    expect(row('exercise', 'pushups').summary).not.toContain('pozná');
    expect(row('exercise', 'shadowbox').summary).toContain('technik.');
    const day = JSON.stringify(row('planDay', planDayId(PLANS[0], 0)).sections);
    expect(day).toContain('10 kliků');
    expect(day).toContain('2,3 min');
  });

  it('keeps the threshold lines to the exercise being played', () => {
    const names = (c: Demo | undefined) => Object.values(c!.lines).flat().map((l) => l.name);
    expect(names(demoOf('exercise', 'armCircles'))).toEqual(['ARMS_STRAIGHT']);
    expect(names(demoOf('exercise', 'squats'))).toEqual(['SQUAT_SHALLOW', 'SQUAT_DOWN']);
    expect(names(demoOf('metric', 'elbowAngle'))).toEqual(['PUSHUP_SHALLOW', 'PUSHUP_DOWN']);
    expect(names(demoOf('technique', 'jab'))).toEqual(['STRAIGHT_ELBOW']);
    expect(names(demoOf('constant', 'BLOCK_ELBOW'))).toEqual(['BLOCK_ELBOW']);
    expect(linesFor('elbowAngle', null)).toEqual([]);
    expect(['HOME_SPEED', 'SQUAT_UP', 'GUARD_GRACE', 'ROTATION_MIN'].map(constantMetric))
      .toEqual(['wristSpeed', 'kneeAngle', null, null]);
  });

  it('fits the axis around the data and the lines', () => {
    expect(axisOf([44, 162, 100])).toEqual({ min: 40, max: 180 });
    expect(axisOf([0.12, 0.31, Infinity])).toEqual({ min: 0.12, max: 0.32 });
    expect(axisOf([5, 5])).toEqual({ min: 4, max: 6 });
    expect(axisOf([NaN, -Infinity])).toBeNull();
  });

  it('draws a live chart only where the motion moves the metric, on the side that works', () => {
    const seriesByChart = new Map<string, Array<[number, number | null]>>();
    for (const e of every()) {
      for (const c of e.charts) {
        if (c.type !== 'demo') continue;
        for (const id of c.metrics) {
          const key = JSON.stringify([c.motion, c.boxing, id, c.side]);
          let chartSeries = seriesByChart.get(key);
          if (!chartSeries) {
            chartSeries = demoSeries(c.motion, c.boxing, id, c.side, 12);
            seriesByChart.set(key, chartSeries);
          }
          const seen = chartSeries.slice(-240).map(([, v]) => v)
            .filter((v): v is number => v !== null);
          expect(new Set(seen).size, `${keyOf(e)} ${id}`).toBeGreaterThan(1);
        }
      }
    }
    expect(demoOf('technique', 'cross')!.side).toBe(1);
    for (const s of SEGMENTS) expect(demoOf('segment', s.name), s.name).toBeDefined();
    for (const j of Object.keys(JOINT_GROUPS)) expect(demoOf('joint', j), j).toBeDefined();
    expect(demoOf('metric', 'chainShoulder')!.motion).toBe('boxOrthodox');
    const still = (id: string) => JSON.stringify(row('metric', id).sections);
    for (const id of ['mass', 'punchMass', 'visibility', 'visMean', 'jumps', 'gaps', 'chainHip',
      'detectMs']) {
      expect(row('metric', id).charts, id).toEqual([]);
      expect(still(id), id).toContain('bez grafu');
    }
    expect(still('mass')).toContain('(75 kg)');
    expect(still('chainHip')).toContain('nikdy nezměří');
    expect(still('wristSpeed')).not.toContain('bez grafu');
  });

  it('says what a fault\'s figure shows when no motion plays the fault', () => {
    expect(['hipsPike', 'bentPunch', 'smallCircles', 'shallow']
      .map((f) => Boolean(row('fault', f).figureNote))).toEqual([true, true, true, false]);
    for (const f of w().rows('fault')) expect(f.figure, f.id).toBeDefined();
    expect(row('fault', 'hipsPike').demo!.label).toContain('správné provedení');
    expect(row('fault', 'guardDown').demo!.label).toContain('ukázku chyby');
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
    // A straight punch is stored without its hand: the jab and the cross share one series.
    const [jab, cross] = techniquesOf('straight');
    expect([jab.id, cross.id]).toEqual(['jab', 'cross']);
    expect([techniqueCount(s, jab), techniqueCount(s, cross)]).toEqual([20, 20]);
    for (const id of ['jab', 'cross']) {
      expect(journalOf('technique', id)!.title).toBe('Údery v deníku: přímé');
      expect(journalOf('technique', id)!.note).toContain(cross.name);
    }
    expect(journalOf('technique', 'hook')!.title).toBe('Hák v deníku');
    expect(techniqueCount(s, techniquesOf('1-2')[0])).toBe(3);
    expect(journalOf('stance', 'orthodox')).toBeUndefined();
    expect(exerciseCount(s, 'shadowbox')).toBe(25);
    expect(exerciseCount(s, 'armCircles')).toBe(38);
    expect(exerciseCount(s, 'pushups')).toBe(10);
    expect(trainingScore(s)).toBe(80);
    expect(trainingGrade(s)).toBe(2);
    expect(trainingGrade(SESSIONS[1])).toBeNull();
    expect(gradedRunning(SESSIONS).map((p) => p.value)).toEqual([25, 25]);
    expect(blockPoints(s, (b) => b.exercise).map((p) => p.value)).toEqual([2, 10, 1]);
    expect(blockPoints(s, (b) => b.exercise).some((p) => p.session)).toBe(false);
    expect(Object.fromEntries(Object.entries(TERM_SERIES).map(([k, t]) => [k, t.value(s)])))
      .toEqual({ rep: 10, circle: 38, set: 3, round: 2, rest: 1, journal: 3, ppm: 13 });
    expect(TERM_SERIES.ppm.value(SESSIONS[1])).toBe(0);
    expect(series(SESSIONS, () => 0)).toEqual([]);
  });

  it('never counts a training of the demo athlete as the person\'s', () => {
    const demo: Session = { ...SESSIONS[0], id: 's-demo', source: 'demo' };
    expect(gradedRunning([demo, ...SESSIONS]).map((p) => p.value)).toEqual([25, 25]);
    expect(series([demo], () => 1)).toEqual([]);
    for (const [kind, id] of [['measure', 'score'], ['grade', 'grade-2'], ['fault', 'guardDown'],
      ['technique', 'jab'], ['rank', 'rank-ucen']]) {
      expect(journalOf(kind, id)!.points([demo]), id).toEqual([]);
      expect(journalOf(kind, id)!.points(SESSIONS).length, id).toBeGreaterThan(0);
    }
  });

  it('says how much a rank still needs, from the journal', () => {
    const text = (id: string) => JSON.stringify(row('rank', id).sections[0]);
    expect(text('rank-ucen')).toContain('máš 25 z 200, chybí 175 úderů');
    expect(text('rank-ucen')).toContain('splněno (80 z 50)');
    expect(text('rank-novacek')).toContain('splněno (25 z 1)');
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
    expect(chartText(demo, 'elbowAngle')).toContain('STRAIGHT_ELBOW = 150°');
    expect(chartText(demo, 'wristSpeed')).not.toContain('Čárkovaně');
    expect(chartText(journalOf('session', 's-1')!, null)).toContain('blok tohoto tréninku');
    expect(chartText(journalOf('technique', 'jab')!, null)).toContain('nerozliší');
    expect(chartHtml(demoOf('joint', 'head')!, 0, STATE)).not.toContain('chart-sides');
    expect(chartHtml(demo, 0, { ...STATE, metric: 'elbowAngle', side: 1, max: 'chart-0' }))
      .toContain('data-max="true"');
    expect(page('technique', 'jab', { max: 'figure', open: ['limits'] }))
      .toContain('data-testid="entity-figure" data-max="true"');
    expect(page('constant', 'SWING')).toContain('#L');
    expect(page('session', 's-2')).toContain('Ruční zápis');
  });

  it('renders the hub and every index', () => {
    expect(hubHtml(w()).match(/data-testid="kind-card"/g)).toHaveLength(w().kinds.length);
    for (const k of w().kinds) expect(indexHtml(w(), k, '')).toContain(k.intro);
  });

  it('filters an index with the search kept in every link', () => {
    const html = facetsHtml(w(), w().kind('technique')!, 'hak', 'Spolehlivé');
    expect(html).toContain('aria-current="true"');
    expect(html.match(/href="[^"]*q=hak[^"]*"/g)).toHaveLength(3);
    expect(facetsHtml(w(), { ...w().kind('technique')!, id: 'nothing' }, '', null)).toBe('');
  });

  it('writes an unknown id as text, and says why the page is missing', () => {
    const evil = '<img src=x onerror=alert(1)>';
    expect(missingHtml(w().kind('fault'), evil)).not.toContain('<img');
    expect(missingHtml(w().kind('fault'), evil)).toContain('&lt;img');
    expect(missingHtml(w().kind('session'), 'x')).toContain('deníku tohoto prohlížeče');
    expect(missingHtml(undefined, undefined)).toContain('neznáme');
  });

  it('promises only what a page has', () => {
    const how = (kind: string, id: string) =>
      stepsFor(w().kind(kind)!.howTo, [row(kind, id)]).join(' ');
    expect(how('metric', 'mass')).not.toContain('živý graf');
    expect(how('metric', 'wristSpeed')).toContain('živý graf');
    expect(how('defence', 'slip')).not.toContain('živém grafu');
    expect(page('metric', 'mass')).not.toContain('Grafy: plná čára');
    const told = every().find((e) => w().back(e).length && !w().onlyBack(e).length)!;
    expect(page(told.kind, told.id)).toContain('Všechno, co sem odkazuje, už je');
  });

  it('counts cards and relations in Czech', () => {
    const rels = (n: number) => relGroups(w(), w().rows('metric').slice(0, n)
      .map((e) => ({ kind: e.kind, id: e.id, via: 'x' })), 'rel-group', false);
    expect(rels(7)).toContain('Zobrazit ještě 1 kartu<');
    expect(rels(8)).toContain('Zobrazit ještě 2 karty<');
    expect(rels(11)).toContain('Zobrazit ještě 5 karet<');
    expect(rels(6)).not.toContain('rel-more');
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

  it('breaks a long word anywhere in a card, so no shelf scrolls sideways on a phone', () => {
    // A threshold's tag is its file's path, as wide as a phone's card or wider.
    const wide = { kind: 'constant', id: 'X', name: 'ARM_VISIBILITY', tag:
      'content/thresholds/ARM_VISIBILITY.json', text: 'Práh.', href: '#/k/constant/X' };
    for (const i of [wide, ...library()]) {
      expect(card(i)).toMatch(/^<li><a [^>]*class="[^"]*\[overflow-wrap:anywhere\]"/);
    }
  });
});
