// Synthetic evaluation (src/replay/synthetic.ts): engine scenarios through the observer into the
// coach the app ships, compared with the truth the engine knows by construction. These are
// deterministic regression cases of the recognisers on synthetic input, not a measure of
// accuracy on people: every report carries `synthetic: true`.
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  armCircle, athlete, bodyCross, bodyJab, compile, cross, defaultObserver, defineScenario, guard,
  hook, idle, jab, jack, lunge, parallel, pivot, plank, pushup, repeat, ScenarioError, seq,
  serialiseScenario, squat, step, switchStance, transform, uppercut, type MotionNode,
  type ObserverSpec, type Scenario,
} from '../../src/athlete';
import { Coach } from '../../src/analysis/coach';
import {
  compareScenario, matchActions, observeScenario, scenarioTrace, truthLabels,
} from '../../src/replay/synthetic';
import { score } from '../../src/replay/score';
import { decodeFrame } from '../../src/replay/trace';

const run = (s: Scenario, o?: Partial<ObserverSpec>, fps = 30) => {
  const c = compile(s);
  return compareScenario(c, o ? defaultObserver(o) : c.scenario.observer, fps);
};
const pushups = (n = 8) => defineScenario({ id: 'pushups', motion: seq(idle(1000),
  repeat(n, pushup())) });
const combo = (stance: 'orthodox' | 'southpaw') => defineScenario({
  id: `combo-${stance}`, seed: 5, athlete: athlete({ stance }),
  motion: seq(idle(1500), repeat(4, seq(jab(), guard(300), cross(), guard(400),
    hook({ hand: 'lead' }), guard(500), uppercut({ hand: 'rear' }), guard(800)))),
});

/** A session opens at the first whole push-up (#35): that one is in the session's count, and the
 *  live events start with the next. */
const FIRST_COUNTED_LATE = 1;

describe('synthetic regression cases through the coach', () => {
  it('full squats are counted, shallow ones are performed but are no reps', () => {
    const squats = (depth: string) => run(defineScenario({ id: `squats-${depth}`,
      motion: seq(idle(1000), repeat(8, squat({ depth }))) }));
    const full = squats('full');
    expect(full.generated).toHaveLength(8);
    expect(full.extra).toEqual([]);
    expect(full.sessions.map((s) => [s.exercise, s.count])).toEqual([['squats', 8]]);
    const shallow = squats('shallow');
    expect(shallow.generated).toEqual([]);
    expect(shallow.sessions.reduce((n, s) => n + s.count, 0)).toBe(0);
  });

  // What each set is, what a person labelling it counts, what the coach counts, and the faults
  // it names. A set with a fault that makes it no rep follows clean ones, as only those open a
  // session; on its own it opens none.
  const lunges = (form: string) => repeat(3, seq(lunge({ front: 'left', form }),
    lunge({ front: 'right', form })));
  const jacks = (form: string) => repeat(4, jack({ form }));
  const broken = (hips: string) => seq(plank(5000), plank(3000, { hips }), plank(3000));
  const times = (n: number, fault: string) => Array<string>(n).fill(fault);
  const SETS: Array<[string, string, MotionNode, number, number, string[]]> = [
    ['lunges', 'lunges', lunges('clean'), 6, 6, []],
    ['lunges, short steps', 'lunges', lunges('kneeForward'), 6, 6, times(5, 'kneeForward')],
    ['lunges, leaning', 'lunges', lunges('lean'), 6, 6, times(5, 'torsoLean')],
    ['lunges, knee caving in, face on', 'lunges', transform({ yaw: 90 }, lunges('valgus')), 6, 6,
      times(5, 'kneeValgus')],
    ['lunges, then shallow ones', 'lunges', seq(lunges('clean'), lunges('shallow')), 6, 6,
      times(6, 'lungeShallow')],
    ['jumping jacks', 'jumpingJacks', repeat(2, jacks('clean')), 8, 8, []],
    ['jacks, then low arms', 'jumpingJacks', seq(jacks('clean'), jacks('lowArms')), 4, 4,
      times(4, 'armsLow')],
    ['jacks, then narrow feet', 'jumpingJacks', seq(jacks('clean'), jacks('narrow')), 4, 4,
      times(4, 'feetNarrow')],
    // The first picture of a hold credits no time, so 10 s held are 9 whole seconds to the coach.
    ['plank', 'plank', plank(10000), 10, 9, []],
    ['plank on straight arms', 'plank', plank(10000, { arms: 'straight' }), 10, 9, []],
    ['plank, the hips sagging', 'plank', broken('sag'), 8, 7, ['plankSag']],
    ['plank, the hips piking', 'plank', broken('pike'), 8, 7, ['plankPike']],
  ];
  it.each(SETS)('%s: counted as %s', (_name, exercise, set, labelled, counted, faults) => {
    const c = compile(defineScenario({ motion: seq(idle(1000), set, idle(1500)) }));
    const r = compareScenario(c);
    expect(r.generated).toHaveLength(labelled);
    expect(r.sessions.map((s) => [s.exercise, s.count])).toEqual([[exercise, counted]]);
    expect(r.matched.every((m) => m.agrees)).toBe(true);
    expect(r.extra).toEqual([]);
    expect(r.falseStarts).toBe(0);
    const coach = new Coach();
    expect(observeScenario(c).flatMap((f) => coach.update(f.frame, f.t))
      .flatMap((e) => (e.type === 'fault' ? [e.fault] : []))).toEqual(faults);
  });

  it.each([['shallow lunges', lunges('shallow')], ['jacks with low arms', jacks('lowArms')],
    ['jacks with narrow feet', jacks('narrow')], ['a sagging plank', plank(8000, { hips: 'sag' })],
    ['a piked plank', plank(8000, { hips: 'pike' })]])('%s alone: no rep, no session', (_, set) => {
    const r = run(defineScenario({ motion: seq(idle(1000), set, idle(1500)) }));
    expect(r.generated).toEqual([]);
    expect(r.sessions).toEqual([]);
  });

  it('ideal push-ups: every rep counted, nothing extra', () => {
    const r = run(pushups());
    expect(r.synthetic).toBe(true);
    expect(r.generated).toHaveLength(8);
    expect(r.matched.map((m) => m.truth)).toEqual(r.generated.slice(FIRST_COUNTED_LATE));
    expect(r.missed).toEqual(r.generated.slice(0, FIRST_COUNTED_LATE));
    expect(r.extra).toEqual([]);
    expect(r.falseStarts).toBe(0);
    expect(r.sessions.map((s) => [s.exercise, s.count])).toEqual([['pushups', 8]]);
  });

  it('arm circles: recognised once detection has settled, nothing extra', () => {
    const r = run(defineScenario({ motion: seq(idle(1000), repeat(10, armCircle())) }));
    expect(r.matched.length).toBeGreaterThanOrEqual(8);
    expect(r.matched.every((m) => m.agrees)).toBe(true);
    expect(r.extra).toEqual([]);
  });

  it.each(['orthodox', 'southpaw'] as const)('%s combination: kinds and roles agree', (st) => {
    const r = run(combo(st));
    expect(r.extra).toEqual([]);
    expect(r.matched.length).toBeGreaterThanOrEqual(14);
    expect(r.matched.every((m) => m.agrees)).toBe(true);
    // The coach reads the stance, so a southpaw's lead straight is still a jab.
    for (const m of r.matched.filter((x) => x.recognised.label === 'straight')) {
      expect(m.recognised.technique).toBe(m.truth.action);
    }
    expect(r.sessions.map((s) => s.exercise)).toEqual(['shadowbox']);
  });

  it.each(['orthodox', 'southpaw'] as const)('%s footwork: punches and foot moves read', (st) => {
    const punches = seq(jab(), guard(300), cross(), guard(900));
    const s = defineScenario({ id: `footwork-${st}`, seed: 11, athlete: athlete({ stance: st }),
      observer: { camera: { cx: 0.5, cy: 0.52, scale: 0.45, distance: 2.5 } },
      motion: seq(guard(1500), repeat(3, punches), step({ to: 'forward' }), guard(1000),
        step({ to: 'left' }), guard(1000), pivot({ foot: 'lead' }), guard(1000),
        pivot({ foot: 'rear' }), guard(1000), switchStance(), guard(1500), punches, bodyJab(),
        guard(900), bodyCross(), guard(900), step({ to: 'back' }), guard(1000)) });
    const c = compile(s);
    const r = run(s);
    expect(r.extra).toEqual([]);
    expect(r.matched.every((m) => m.agrees)).toBe(true);
    // The switch turns the jab over to the other hand, and the coach still calls it a jab.
    const after = r.matched.filter((m) => m.truth.at > 12000);
    expect(after.map((m) => m.recognised.technique)).toEqual(['jab', 'cross', 'bodyJab',
      'bodyCross']);
    expect(after[0].truth.hand).toBe(st === 'orthodox' ? 'right' : 'left');
    const coach = new Coach();
    const feet = c.actions.filter((a) => a.motion.startsWith('footwork/')).map((a) => a.action);
    const read = observeScenario(c).flatMap((f) => coach.update(f.frame, f.t))
      .flatMap((e) => (e.type === 'technique' ? [e.label] : []));
    expect(feet).toEqual(['stepForward', 'stepLeft', 'leadPivot', 'rearPivot', 'switchStance',
      'stepBack']);
    expect(read.filter((x) => !/^\d/.test(x))).toEqual(feet);
  });

  it('a hidden rear wrist: its punches go unseen, the truth is unchanged', () => {
    const clean = run(combo('orthodox'));
    const r = run(combo('orthodox'), { occlude: [{ joint: 'rearWrist', visibility: 0.05 }] });
    expect(r.generated).toEqual(clean.generated);
    expect(r.matched.every((m) => m.truth.role === 'lead')).toBe(true);
    expect(r.missed.filter((a) => a.role === 'rear').length).toBe(8);
    expect(r.frames.withHidden).toBe(r.frames.total);
  });

  it('a slow camera (10 fps) still counts nearly every rep', () => {
    const r = run(pushups(), undefined, 10);
    expect(r.frames.total).toBe(170);
    expect(r.matched.length).toBeGreaterThanOrEqual(6);
    expect(r.extra).toEqual([]);
  });

  it('lost frames are skipped, not taken for an empty room', () => {
    const r = run(pushups(), { dropout: 0.3 });
    expect(r.frames.dropped).toBeGreaterThan(100);
    expect(r.matched.map((m) => m.truth)).toEqual(r.generated.slice(FIRST_COUNTED_LATE));
    expect(r.sessions.map((s) => [s.exercise, s.count])).toEqual([['pushups', 8]]);
    expect(scenarioTrace(compile(pushups()), defaultObserver({ dropout: 0.3 })).frames.length)
      .toBe(r.frames.total - r.frames.dropped);
  });

  it('an interrupted set opens two sessions', () => {
    const r = run(defineScenario({ motion: seq(idle(1000), repeat(4, pushup()), idle(9000),
      repeat(4, pushup())) }));
    expect(r.sessions.map((s) => s.count)).toEqual([4, 4]);
    expect(r.missed).toEqual([r.generated[0], r.generated[4]]);
  });

  it('a camera that crops the body away recognises nothing, and says why', () => {
    const r = run(pushups(), { camera: { cx: 0.5, cy: 0.9, scale: 0.9 }, crop: true });
    expect(r.recognised).toEqual([]);
    expect(r.missed).toHaveLength(8);
    expect(r.frames.withHidden).toBe(r.frames.total);
    expect(r.falseStarts).toBe(0);
  });

  it('a conflicting motion is refused before anything runs', () => {
    expect(() => run(defineScenario({ motion: parallel(jab(), seq(guard(100), jab())) })))
      .toThrow(ScenarioError);
  });
});

describe('matching what was recognised with what was done', () => {
  it('pairs within the window, and names the missed and the extra', () => {
    const [a, b] = compile(defineScenario({ motion: seq(jab(), guard(2000), cross()) })).actions;
    const r = matchActions([a, b], [
      { t: 100, exercise: 'shadowbox', label: 'straight', technique: 'jab' },
      { t: 1500, exercise: 'shadowbox', label: 'hook' },
      { t: 2400, exercise: 'pushups', label: 'rep' },
    ]);
    expect(r.matched.map((m) => [m.truth.action, m.agrees])).toEqual([['jab', true]]);
    expect(r.extra.map((x) => x.t)).toEqual([1500, 2400]);
    expect(r.missed.map((x) => x.action)).toEqual(['cross']);
    const late = matchActions([b], [{ t: 2600 + 600, exercise: 'shadowbox', label: 'hook' }]);
    expect(late.matched.map((m) => m.agrees)).toEqual([false]);
  });
});

describe('a scenario as a replay trace', () => {
  it('labels runs of counted actions and the stretches between them', () => {
    const c = compile(defineScenario({ motion: seq(idle(1000), repeat(3, pushup()), idle(5000),
      repeat(2, cross())) }));
    expect(truthLabels(c)).toEqual([
      { exercise: null, from: 0, to: 1000, count: 0 },
      { exercise: 'pushups', from: 1000, to: 7000, count: 3 },
      { exercise: null, from: 7000, to: 12000, count: 0 },
      { exercise: 'shadowbox', from: 12000, to: 12600, count: 2 },
    ]);
  });

  it('is scored by the same scorer as a recording', () => {
    const t = scenarioTrace(compile(pushups()));
    expect(t.source).toBe('synthetic');
    expect(t.name).toBe('pushups');
    expect(decodeFrame(t.frames[40])!.world).toHaveLength(33);
    const report = score(t);
    expect(report.byExercise.pushups.recall).toBe(1);
    expect(report.falseStarts).toBe(0);
  });
});

describe('the committed example scenario and the replay command', () => {
  const file = 'tests/fixtures/scenarios/southpaw-combination.json';
  const example = () => defineScenario({
    id: 'southpaw-combination', seed: 1885281454,
    athlete: athlete({ stance: 'southpaw', handedness: 'right' }),
    motion: seq(idle(1500), repeat(3, seq(jab({ hand: 'lead' }), guard(300),
      cross({ hand: 'rear' }), guard(400), hook({ hand: 'lead' }), guard(800)))),
  });

  it('is what the builders make, byte for byte', () => {
    const text = serialiseScenario(example());
    if (process.env.UPDATE_SCENARIOS) writeFileSync(file, text);
    expect(readFileSync(file, 'utf8'), 'UPDATE_SCENARIOS=1 yarn test athlete-replay').toBe(text);
  });

  it('is scored by node scripts/replay.mjs --scenario, and an invalid one refused', () => {
    const ok = spawnSync('node', ['scripts/replay.mjs', '--scenario', file], { encoding: 'utf8' });
    expect(ok.status, ok.stderr).toBe(0);
    expect(ok.stdout).toMatch(/synthetic: not a measure of accuracy on people/);
    expect(ok.stdout).toMatch(/generated\s+9\s+recognised/);
    const bad = join(tmpdir(), `boxer-bad-${process.pid}.json`);
    writeFileSync(bad, JSON.stringify({ schema: 'boxer.scenario/v1', motion: { op: 'dance' } }));
    const no = spawnSync('node', ['scripts/replay.mjs', '--scenario', bad], { encoding: 'utf8' });
    expect(no.status).toBe(2);
    expect(no.stderr).toMatch(/unknown operator "dance"/);
  });

  it('reports what it missed and what it added, line by line', async () => {
    // @ts-expect-error: a plain ES module without types
    const { scenarioReport } = await import('../../scripts/replay.mjs');
    const r = run(combo('orthodox'), { occlude: [{ joint: 'rearWrist', visibility: 0.05 }] });
    const lines: string[] = scenarioReport({ ...r, extra: [{ t: 10.4, exercise: 'shadowbox',
      label: 'hook' }] });
    expect(lines.some((l) => /missed cross \(rear, right\)/.test(l))).toBe(true);
    expect(lines).toContain('  extra hook at 10 ms');
  });
});
