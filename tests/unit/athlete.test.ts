// The Synthetic Athlete Engine (src/athlete, docs/athlete.md): its contracts and the black-box
// acceptance scenarios A, B, C, D, G and H. Scenario E (the demo athlete) is
// athlete-compat.test.ts; F (the laboratory in a browser) is tests/e2e/athlete-lab.spec.ts.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  armCircle, athlete, blend, block, compile, cross, defaultObserver, defineScenario, delay, duck,
  guard, hashNoise, hook, idle, jab, jack, JOINT_NAMES, loop, lunge, mirror, motion, MOTIONS,
  observe, parallel, parseScenario, plank, pushup, repeat, sample, ScenarioError, seq, sequence,
  serialiseScenario, slip, timeScale, toPoseFrame, transform, uppercut, weave, absent,
  type CompiledScenario, type GroundTruthFrame, type MotionNode,
} from '../../src/athlete';
import { resolveJoint } from '../../src/athlete/observe';
import { Coach } from '../../src/analysis/coach';
import { dist } from '../../src/analysis/geometry';
import { LANDMARK_COUNT } from '../../src/vision/types';

const SEED = 1885281454;
const combo = () => repeat(3, sequence(jab({ hand: 'lead' }), cross({ hand: 'rear' }),
  hook({ hand: 'lead' })));
const southpaw = () => defineScenario({
  athlete: athlete({ stance: 'southpaw', handedness: 'right' }),
  motion: combo(),
  seed: SEED,
});

/** Throws, and returns the diagnostics' codes and paths. */
function diagnose(f: () => unknown): Array<[string, string]> {
  try {
    f();
  } catch (e) {
    expect(e).toBeInstanceOf(ScenarioError);
    return (e as ScenarioError).diagnostics.map((d) => [d.code, d.path]);
  }
  throw new Error('expected a ScenarioError');
}

const finiteFrame = (g: GroundTruthFrame) => JOINT_NAMES.every((n) =>
  [g.joints[n].x, g.joints[n].y, g.joints[n].z].every(Number.isFinite));

describe('the vertical slice: scenario -> compile -> sample -> observe -> PoseFrame -> Coach', () => {
  it('runs a southpaw combination through the app\'s own analysis', () => {
    const compiled = compile(southpaw());
    expect(compiled.duration).toBe(3 * (300 + 300 + 450));
    const truth = sample(compiled, 1_500);
    expect(truth.present).toBe(true);
    expect(finiteFrame(truth)).toBe(true);
    const obs = observe(truth, defaultObserver(), compiled.scenario.seed);
    const frame = toPoseFrame(obs)!;
    expect(frame.world).toHaveLength(LANDMARK_COUNT);
    expect(frame.image).toHaveLength(LANDMARK_COUNT);
    expect(obs.quality.synthetic).toBe(true);
    // The coach takes the observed frames exactly as it takes a camera's.
    const coach = new Coach();
    const seen = [];
    for (let t = 0; t < compiled.duration; t += 1000 / 30) {
      seen.push(...coach.update(toPoseFrame(observe(sample(compiled, t), defaultObserver(),
        SEED))!, t));
    }
    expect(seen.some((e) => e.type === 'presence')).toBe(true);
  });
});

describe('Scenario A: southpaw combination', () => {
  const c = compile(southpaw());

  it('maps lead to the right hand and rear to the left, in order, nine times', () => {
    expect(c.actions.map((a) => [a.action, a.role, a.hand])).toEqual(Array.from({ length: 3 },
      () => [['jab', 'lead', 'right'], ['cross', 'rear', 'left'], ['hook', 'lead', 'right']])
      .flat());
    expect(c.actions.map((a) => a.at)).toEqual([0, 300, 600, 1050, 1350, 1650, 2100, 2400, 2700]);
    expect(c.actions.every((a) => a.exercise === 'shadowbox' && a.countAt !== null)).toBe(true);
  });

  it('moves the anatomical hand the role names', () => {
    const guard = sample(c, 0);
    const jabOut = sample(c, 150);
    const crossOut = sample(c, 450);
    // A jab of a southpaw extends the right wrist, a cross the left.
    expect(dist(jabOut.joints.rWrist, guard.joints.rWrist)).toBeGreaterThan(0.2);
    expect(dist(jabOut.joints.lWrist, guard.joints.lWrist)).toBeLessThan(1e-9);
    expect(dist(crossOut.joints.lWrist, guard.joints.lWrist)).toBeGreaterThan(0.2);
    expect(jabOut.lead).toBe('right');
    expect(jabOut.actions.map((a) => a.action)).toEqual(['jab']);
  });

  it('keeps every bone its length and every coordinate finite', () => {
    const upper = c.scenario.athlete.proportions.upperArm;
    const fore = c.scenario.athlete.proportions.forearm;
    for (let t = 0; t < c.duration; t += 7) {
      const g = sample(c, t);
      expect(finiteFrame(g)).toBe(true);
      for (const s of ['l', 'r']) {
        const j = g.joints as Record<string, { x: number; y: number; z: number }>;
        expect(dist(j[`${s}Shoulder`], j[`${s}Elbow`])).toBeCloseTo(upper, 9);
        expect(dist(j[`${s}Elbow`], j[`${s}Wrist`])).toBeCloseTo(fore, 9);
      }
    }
  });

  it('takes its stance from the stronger hand unless told', () => {
    expect(defineScenario({ motion: jab(), athlete: athlete({ handedness: 'left' }) })
      .athlete.stance).toBe('southpaw');
    expect(defineScenario({ motion: jab() }).athlete.stance).toBe('orthodox');
  });
});

describe('Scenario B: random access is deterministic', () => {
  it('gives one frame for one time whatever was sampled before', () => {
    const c = compile(southpaw());
    const a = sample(c, 1_000);
    sample(c, 250);
    sample(c, 3_000);
    expect(sample(c, 1_000)).toEqual(a);
    const times = [0, 2_999, 17, 1_050, 300, 1_049.999, 2_100, 5];
    const forward = [...times].sort((x, y) => x - y).map((t) => [t, sample(c, t)] as const);
    const backward = [...times].sort((x, y) => y - x).map((t) => [t, sample(c, t)] as const);
    for (const [t, f] of forward) expect(backward.find(([u]) => u === t)![1]).toEqual(f);
    // A second compilation of the same scenario samples the same.
    expect(sample(compile(southpaw()), 1_000)).toEqual(a);
  });

  it('puts a shared boundary in the later child (half-open intervals)', () => {
    const c = compile(defineScenario({ motion: sequence(jab(), cross()) }));
    expect(sample(c, 299.999).actions.map((x) => x.action)).toEqual(['jab']);
    expect(sample(c, 300).actions.map((x) => x.action)).toEqual(['cross']);
  });

  it('refuses a time outside the scenario unless it loops', () => {
    const c = compile(southpaw());
    expect(() => sample(c, -1)).toThrow(RangeError);
    expect(() => sample(c, c.duration)).toThrow(/past the scenario's end/);
    expect(() => sample(c, Number.NaN)).toThrow(/finite/);
    const l = compile(defineScenario({ motion: combo(), loop: true }));
    expect(sample(l, l.duration + 150)).toEqual({ ...sample(l, 150) });
  });

  it('repeats without drift: the thousandth repetition is the first', () => {
    const c = compile(defineScenario({ motion: repeat(1000, pushup()) }));
    expect(sample(c, 999 * 2000 + 700).joints).toEqual(sample(c, 700).joints);
  });

  it('keeps the motion free of the seed; only the observation depends on it', () => {
    const a = compile(defineScenario({ motion: combo(), seed: 1 }));
    const b = compile(defineScenario({ motion: combo(), seed: 2 }));
    expect(sample(a, 400)).toEqual(sample(b, 400));
    expect(a.hash).not.toBe(b.hash);
    const oa = observe(sample(a, 400), defaultObserver(), 1);
    const ob = observe(sample(b, 400), defaultObserver(), 2);
    expect(oa.world[15].x).not.toBe(ob.world[15].x);
    expect(observe(sample(a, 400), defaultObserver(), 1)).toEqual(oa);
  });
});

describe('Scenario C: serialisation', () => {
  it('round-trips through JSON to the same scenario, hash and samples', () => {
    const s = southpaw();
    const text = serialiseScenario(s);
    const back = parseScenario(JSON.parse(text));
    expect(back).toEqual(s);
    expect(serialiseScenario(back)).toBe(text);
    const a = compile(s);
    const b = compile(JSON.parse(text));
    expect(b.hash).toBe(a.hash);
    for (const t of [0, 123, 1_049, 2_500]) expect(sample(b, t)).toEqual(sample(a, t));
  });

  it('states every default, so a file says everything it means', () => {
    const s = JSON.parse(serialiseScenario(defineScenario({ motion: jab() })));
    expect(s.motion).toEqual({ op: 'motion', id: 'boxing/jab',
      params: { ms: 300, hand: 'lead', form: 'clean' } });
    expect(s.athlete.proportions).toEqual({ upperArm: 0.28, forearm: 0.27 });
    expect(s.schema).toBe('boxer.scenario/v1');
  });
});

describe('Scenario D: observation corruption leaves the truth alone', () => {
  const c = compile(defineScenario({ motion: combo(), athlete: athlete({ stance: 'southpaw' }),
    seed: 7 }));
  const corrupt = defaultObserver({ jitter: 0.03, occlude: [{ joint: 'leadWrist',
    visibility: 0.05 }] });

  it('hides the lead wrist and shakes the rest, predictably', () => {
    const truth = sample(c, 150);
    const before = JSON.stringify(truth);
    const o = observe(truth, corrupt, 7);
    expect(JSON.stringify(truth)).toBe(before);
    expect(o.world[16].visibility).toBe(0.05); // right wrist: the southpaw's lead
    expect(o.world[15].visibility).toBe(0.95);
    expect(o.quality.hidden).toEqual(['rWrist']);
    expect(observe(truth, corrupt, 7)).toEqual(o);
    const clean = observe(truth, defaultObserver({ jitter: 0 }), 7);
    const moved = Math.max(...o.world.map((l, i) => Math.abs(l.x - clean.world[i].x)));
    expect(moved).toBeGreaterThan(0.001);
    expect(moved).toBeLessThanOrEqual(0.015);
  });

  it('hides a joint only over its window, and resolves roles with the stance', () => {
    const w = defaultObserver({ occlude: [{ joint: 'rearElbow', visibility: 0.1, from: 100,
      to: 200 }] });
    expect(observe(sample(c, 150), w, 7).world[13].visibility).toBe(0.1);
    expect(observe(sample(c, 250), w, 7).world[13].visibility).toBe(0.95);
    expect(resolveJoint('leadWrist', 'left')).toBe('lWrist');
    expect(resolveJoint('rearShoulder', 'right')).toBe('lShoulder');
    expect(resolveJoint('nose', 'right')).toBe('nose');
  });

  it('loses frames at the seeded rate, the same ones every time', () => {
    const lossy = defaultObserver({ dropout: 0.3 });
    const lost = (seed: number) => Array.from({ length: 300 }, (_, i) =>
      toPoseFrame(observe(sample(c, i * 10), lossy, seed)) === null);
    const a = lost(3);
    expect(lost(3)).toEqual(a);
    const share = a.filter(Boolean).length / a.length;
    expect(share).toBeGreaterThan(0.2);
    expect(share).toBeLessThan(0.4);
    expect(lost(4)).not.toEqual(a);
  });

  it('crops what leaves the picture and squeezes depth', () => {
    const near = defaultObserver({ camera: { cx: 0.5, cy: 0.52, scale: 1.6 }, crop: true });
    const o = observe(sample(c, 0), near, 7);
    expect(o.world[27].visibility).toBe(0); // the ankles are below the picture
    expect(o.quality.hidden).toContain('lAnkle');
    const flat = observe(sample(c, 0), defaultObserver({ depth: 0.3, jitter: 0 }), 7);
    const full = observe(sample(c, 0), defaultObserver({ jitter: 0 }), 7);
    expect(flat.world[0].z).toBeCloseTo(full.world[0].z * 0.3, 12);
    const shaken = observe(sample(c, 0), defaultObserver({ imageJitter: 0.02 }), 7);
    expect(shaken.image[0].x).not.toBe(observe(sample(c, 0), defaultObserver(), 7).image[0].x);
  });

  it('reports nobody when nobody is there', () => {
    const empty = compile(defineScenario({ motion: absent(500) }));
    const o = observe(sample(empty, 10));
    expect(o.present).toBe(false);
    expect(toPoseFrame(o)).toBeNull();
  });

  it('draws portable noise from integers only', () => {
    expect(hashNoise(1, 33.333, 4)).toBe(hashNoise(1, 33.333, 4));
    expect(hashNoise(1, 33.333, 4)).not.toBe(hashNoise(2, 33.333, 4));
    const xs = Array.from({ length: 2000 }, (_, i) => hashNoise(9, i, 0));
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(-0.5);
    expect(Math.max(...xs)).toBeLessThan(0.5);
    expect(Math.abs(xs.reduce((s, x) => s + x, 0) / xs.length)).toBeLessThan(0.03);
  });
});

describe('the algebra', () => {
  const dur = (m: MotionNode) => compile(defineScenario({ motion: m })).duration;

  it('derives durations: sequence sums, repeat multiplies, parallel takes the longest', () => {
    expect(dur(seq(jab(), delay(200), cross()))).toBe(800);
    expect(dur(repeat(4, hook()))).toBe(1800);
    expect(dur(parallel(slip({ ms: 900 }), cross()))).toBe(900);
    expect(dur(loop(2500, pushup()))).toBe(2500);
    expect(dur(timeScale(2, repeat(2, pushup())))).toBe(2000);
  });

  it('cuts a loop at its end: half a push-up is not counted', () => {
    const c = compile(defineScenario({ motion: loop(5000, pushup()) }));
    expect(c.actions.map((a) => a.countAt)).toEqual([2000, 4000, null]);
    expect(c.actions[2].end).toBe(5000);
  });

  it('scales time: durations and action times divide by the factor', () => {
    const c = compile(defineScenario({ motion: timeScale(2, seq(jab(), cross())) }));
    expect(c.actions.map((a) => [a.at, a.end, a.countAt])).toEqual([[0, 150, 75],
      [150, 300, 225]]);
    const slow = compile(defineScenario({ motion: timeScale(0.5, jab()) }));
    const fast = compile(defineScenario({ motion: jab() }));
    expect(sample(slow, 300).joints).toEqual(sample(fast, 150).joints);
  });

  it('delays with the athlete at rest: in guard, or standing', () => {
    const g = compile(defineScenario({ motion: seq(delay(500), jab()) }));
    expect(sample(g, 100).joints).toEqual(sample(compile(defineScenario({
      motion: guard(500) })), 100).joints);
    expect(sample(g, 100).actions).toEqual([]);
    const s = compile(defineScenario({ motion: seq(delay(500), jab()),
      athlete: athlete({ rest: 'stand' }) }));
    expect(sample(s, 100).joints).toEqual(sample(compile(defineScenario({ motion: idle(500) })),
      100).joints);
  });

  it('composes disjoint arms and adds torsos in parallel', () => {
    const c = compile(defineScenario({ motion: parallel(slip({ ms: 300 }), jab()) }));
    const g = sample(c, 150);
    const j = sample(compile(defineScenario({ motion: jab() })), 150);
    const s = sample(compile(defineScenario({ motion: slip({ ms: 300 }) })), 150);
    expect(g.joints.nose.x).toBeCloseTo(s.joints.nose.x, 12); // the slip's head
    expect(dist(g.joints.lWrist, j.joints.lWrist)).toBeGreaterThan(0.1); // on a slipped body
    expect(g.actions.map((a) => a.action).sort()).toEqual(['jab', 'slip']);
    const two = compile(defineScenario({ motion: parallel(jab(), cross()) }));
    expect(dist(sample(two, 150).joints.rWrist, sample(c, 150).joints.rWrist)).toBeGreaterThan(
      0.1);
  });

  it('lets a whole body share a parallel only with time: then the athlete rests', () => {
    const c = compile(defineScenario({ motion: parallel(pushup(), delay(5000)),
      athlete: athlete({ rest: 'stand' }) }));
    expect(c.duration).toBe(5000);
    expect(sample(c, 500).joints).toEqual(sample(compile(defineScenario({ motion: pushup() })),
      500).joints);
    expect(sample(c, 3000).joints).toEqual(sample(compile(defineScenario({ motion: idle(10) })),
      0).joints);
  });

  it('mirrors: an orthodox drill mirrored is the southpaw one, twice is itself', () => {
    const drill = seq(jab(), guard(200), cross(), hook({ hand: 'lead' }), uppercut());
    const ortho = compile(defineScenario({ motion: mirror(drill) }));
    const south = compile(defineScenario({ motion: drill, athlete: athlete({
      stance: 'southpaw' }) }));
    const twice = compile(defineScenario({ motion: mirror(mirror(drill)) }));
    const plain = compile(defineScenario({ motion: drill }));
    for (let t = 0; t < ortho.duration; t += 37) {
      const a = sample(ortho, t);
      const b = sample(south, t);
      for (const n of JOINT_NAMES) {
        expect(dist(a.joints[n], b.joints[n])).toBeLessThan(1e-12);
        expect(dist(sample(twice, t).joints[n], sample(plain, t).joints[n])).toBeLessThan(1e-12);
      }
    }
    expect(ortho.actions.map((a) => a.hand)).toEqual(south.actions.map((a) => a.hand));
    const side = compile(defineScenario({ motion: mirror(pushup()) }));
    expect(sample(side, 0).exposure.lShoulder).toBe(0.55);
  });

  it('turns the whole pose about the hips and keeps it rigid', () => {
    const a = compile(defineScenario({ motion: jab() }));
    const b = compile(defineScenario({ motion: transform({ yaw: 90 }, jab()) }));
    const pa = sample(a, 120).joints;
    const pb = sample(b, 120).joints;
    for (const [m, n] of [['lShoulder', 'lWrist'], ['nose', 'rAnkle']] as const) {
      expect(dist(pb[m], pb[n])).toBeCloseTo(dist(pa[m], pa[n]), 12);
    }
    expect(pb.lShoulder.x).toBeCloseTo(-pa.lShoulder.z, 12);
    expect(pb.nose.y).toBe(pa.nose.y);
    expect(sample(compile(defineScenario({ motion: transform({ yaw: 30 }, absent(100)) })), 5)
      .present).toBe(false);
  });

  it('blends two poses joint by joint, weighted', () => {
    const half = compile(defineScenario({ motion: blend(0.5, pushup(), pushup({
      depth: 'shallow' })) }));
    const full = compile(defineScenario({ motion: pushup() }));
    const shallow = compile(defineScenario({ motion: pushup({ depth: 'shallow' }) }));
    const y = (c: CompiledScenario) => sample(c, 1000).joints.nose.y;
    expect(y(half)).toBeCloseTo((y(full) + y(shallow)) / 2, 12);
    expect(sample(half, 1000).exposure.rShoulder).toBe(0.55);
    // Each child's actions keep their share; only a share of a half or more is counted.
    expect(half.actions.map((a) => a.weight)).toEqual([0.5, 0.5]);
    const tilted = compile(defineScenario({ motion: blend(0.25, pushup(), pushup()) }));
    expect(tilted.actions.map((a) => [a.weight, a.countAt])).toEqual([[0.75, 2000], [0.25, null]]);
    expect(sample(compile(defineScenario({ motion: blend(0, seq(duck(), guard(100)),
      seq(guard(100), duck())) })), 50).lift).toBeGreaterThan(0);
  });

  it('weaves under a hook and rests where the weave left the head', () => {
    const c = compile(defineScenario({ motion: seq(weave({ toward: 'rear' }),
      guard(300, { lean: 'rear' })) }));
    expect(sample(c, 450).lift).toBeGreaterThan(0.1);
    expect(sample(c, 1000).joints.nose.x).toBeCloseTo(sample(c, 899.999).joints.nose.x, 3);
    expect(sample(compile(defineScenario({ motion: block() })), 400).actions[0].action)
      .toBe('block');
  });

  it('offers every registered motion with documented, valid defaults', () => {
    for (const def of Object.values(MOTIONS)) {
      const c = compile(defineScenario({ motion: motion(def.id) }));
      expect(c.duration).toBeGreaterThan(0);
      expect(def.doc.length).toBeGreaterThan(5);
      const g = sample(c, c.duration / 2);
      if (g.present) expect(finiteFrame(g)).toBe(true);
    }
  });

  it('counts a plank by the clock of the scenario: whole seconds held in line', () => {
    const held = (m: MotionNode) => compile(defineScenario({ motion: m })).actions
      .map((a) => [a.action, a.at, a.end, a.countAt]);
    expect(held(plank(2500))).toEqual([['heldS', 0, 1000, 1000], ['heldS', 1000, 2000, 2000],
      ['hold', 2000, 2500, null]]);
    // Twice as fast is half as long, so half the seconds; a slower hold is a longer one.
    expect(held(timeScale(2, plank(4000)))).toEqual([['heldS', 0, 1000, 1000],
      ['heldS', 1000, 2000, 2000]]);
    expect(held(timeScale(0.5, plank(1000)))).toHaveLength(2);
    for (const f of [0.75, 1.25, 1.5]) {
      expect(held(timeScale(f, plank(6000))).filter((a) => a[3] !== null))
        .toHaveLength(Math.floor(6 / f));
    }
    expect(held(plank(3000, { hips: 'sag' }))).toEqual([['hold', 0, 3000, null]]);
    expect(held(loop(2999, plank(1000))).filter((a) => a[3] !== null)).toHaveLength(2);
  });

  it('names the front leg of a lunge, and counts no shallow lunge and no incomplete jack', () => {
    const told = (m: MotionNode) => compile(defineScenario({ motion: m })).actions
      .map((a) => [a.action, a.hand, a.foot, a.countAt]);
    expect(told(lunge())).toEqual([['lungeLeft', null, 'left', 2400]]);
    expect(told(mirror(lunge()))).toEqual(told(lunge({ front: 'right' })));
    expect(told(mirror(lunge({ front: 'right' })))).toEqual(told(lunge()));
    expect(told(lunge({ form: 'shallow' }))[0][3]).toBeNull();
    for (const form of ['lowArms', 'narrow']) expect(told(jack({ form }))[0][3]).toBeNull();
    expect(diagnose(() => defineScenario({ motion: lunge({ front: 'lead' }) })))
      .toEqual([['param', '/motion/params/front']]);
  });

  it('honours the athlete\'s proportions', () => {
    const long = compile(defineScenario({ motion: jab(), athlete: athlete({
      proportions: { upperArm: 0.34, forearm: 0.31 } }) }));
    const g = sample(long, 150);
    expect(dist(g.joints.lShoulder, g.joints.lElbow)).toBeCloseTo(0.34, 9);
    expect(dist(g.joints.lElbow, g.joints.lWrist)).toBeCloseTo(0.31, 9);
  });
});

describe('Scenario H: an invalid programme fails loudly', () => {
  it('rejects an unknown operator, never turning it into idle', () => {
    expect(diagnose(() => compile({ schema: 'boxer.scenario/v1', motion: { op: 'dance' } })))
      .toEqual([['unknown-op', '/motion/op']]);
    expect(diagnose(() => defineScenario({ motion: motion('boxing/headbutt') })))
      .toEqual([['unknown-motion', '/motion/id']]);
  });

  it('rejects illegal counts and durations', () => {
    expect(diagnose(() => defineScenario({ motion: repeat(-2, jab()) })))
      .toEqual([['count', '/motion/count']]);
    expect(diagnose(() => defineScenario({ motion: repeat(2.5, jab()) })))
      .toEqual([['count', '/motion/count']]);
    expect(diagnose(() => defineScenario({ motion: repeat(Number.NaN, jab()) })))
      .toEqual([['type', '/motion/count']]);
    expect(diagnose(() => defineScenario({ motion: delay(0) })))
      .toEqual([['range', '/motion/ms']]);
    expect(diagnose(() => defineScenario({ motion: sequence() })))
      .toEqual([['count', '/motion/children']]);
    expect(diagnose(() => compile(defineScenario({ motion: repeat(100000, idle(3600000)) }))))
      .toEqual([['too-large', '/motion']]);
  });

  it('rejects an invalid combination: a jab is a lead-hand punch', () => {
    expect(diagnose(() => defineScenario({ motion: jab({ hand: 'rear' }) })))
      .toEqual([['param', '/motion/params/hand']]);
    expect(diagnose(() => defineScenario({ motion: jab({ power: 3 }) })))
      .toEqual([['param', '/motion/params/power']]);
    expect(diagnose(() => defineScenario({ motion: hook({ ms: 5 }) })))
      .toEqual([['range', '/motion/params/ms']]);
  });

  it('rejects an incompatible composition with a structured conflict', () => {
    expect(diagnose(() => compile(defineScenario({ motion: parallel(jab(), hook()) }))))
      .toEqual([['channel-conflict', '/motion/children/1']]);
    expect(diagnose(() => compile(defineScenario({ motion: parallel(pushup(), slip()) }))))
      .toEqual([['channel-conflict', '/motion/children/1']]);
    expect(diagnose(() => compile(defineScenario({ motion: parallel(slip(), armCircle()) }))))
      .toEqual([['channel-conflict', '/motion/children/1']]);
    expect(diagnose(() => compile(defineScenario({ motion: blend(0.5, jab(), hook()) }))))
      .toEqual([['blend', '/motion']]);
    expect(diagnose(() => compile(defineScenario({ motion: blend(0.5, absent(300), jab()) }))))
      .toEqual([['blend', '/motion/children/0']]);
  });

  it('rejects malformed documents, naming every problem at once', () => {
    expect(diagnose(() => parseScenario(null))).toEqual([['type', '']]);
    expect(diagnose(() => parseScenario({ schema: 'boxer.scenario/v9', motion: jab(),
      seed: -1, loop: 'yes', extra: 1, id: '' }))).toEqual([['schema', '/extra'],
      ['schema', '/schema'], ['type', '/id'], ['range', '/seed'], ['type', '/loop']]);
    expect(diagnose(() => parseScenario({ schema: 'boxer.scenario/v1' })))
      .toEqual([['schema', '/motion']]);
    expect(diagnose(() => parseScenario({ schema: 'boxer.scenario/v1', motion: 3 })))
      .toEqual([['type', '/motion']]);
    expect(diagnose(() => parseScenario({ schema: 'boxer.scenario/v1', motion: jab(),
      athlete: 'me' }))).toEqual([['type', '/athlete']]);
    expect(diagnose(() => parseScenario({ schema: 'boxer.scenario/v1', motion: jab(),
      athlete: { stance: 'crab', proportions: { upperArm: 2, wings: 1 }, id: 5, size: 1 } })))
      .toEqual([['schema', '/athlete/size'], ['schema', '/athlete/proportions/wings'],
        ['type', '/athlete/id'], ['type', '/athlete/stance'],
        ['range', '/athlete/proportions/upperArm']]);
    expect(diagnose(() => parseScenario({ schema: 'boxer.scenario/v1', motion: jab(),
      observer: 'camera' }))).toEqual([['type', '/observer']]);
    expect(diagnose(() => parseScenario({ schema: 'boxer.scenario/v1', motion: jab(),
      observer: { occlude: 'wrist', camera: { zoom: 2 } } }))).toEqual([
      ['schema', '/observer/camera/zoom'], ['type', '/observer/occlude']]);
    expect(diagnose(() => parseScenario({ schema: 'boxer.scenario/v1', motion: jab(),
      observer: { occlude: [3, { joint: 'tail' }] } }))).toEqual([
      ['type', '/observer/occlude/0'], ['type', '/observer/occlude/0/joint'],
      ['type', '/observer/occlude/1/joint']]);
    expect(diagnose(() => parseScenario({ schema: 'boxer.scenario/v1', motion: {
      op: 'sequence', children: [{ op: 'motion', id: 'boxing/jab', params: 'fast' }] } })))
      .toEqual([['type', '/motion/children/0/params']]);
    expect(diagnose(() => parseScenario({ schema: 'boxer.scenario/v1', motion: {
      op: 'parallel', children: 'all' } }))).toEqual([['type', '/motion/children']]);
    expect(() => parseScenario({ schema: 'boxer.scenario/v1', motion: jab() })).not.toThrow();
  });

  it('accepts a whole document with every field, as a file would hold it', () => {
    const s = parseScenario({
      schema: 'boxer.scenario/v1', id: 'full', seed: 3, loop: true,
      athlete: { id: 'a', skeleton: 'humanoid33', handedness: 'left', stance: 'orthodox',
        proportions: { upperArm: 0.3, forearm: 0.29 }, rest: 'stand' },
      motion: { op: 'blend', weight: 0.5, children: [{ op: 'motion', id: 'body/idle' },
        { op: 'mirror', child: { op: 'motion', id: 'body/idle' } }] },
      observer: { noise: 'sin/v1', jitter: 0.01, imageJitter: 0.001, depth: 0.5,
        visibility: 0.9, unmodelled: 0.2, dropout: 0.1, crop: true,
        camera: { cx: 0.4, cy: 0.5, scale: 0.4 },
        occlude: [{ joint: 'leadWrist', visibility: 0, from: 0, to: 500 }] },
    });
    expect(s.athlete.handedness).toBe('left');
    expect(s.observer.occlude[0]).toEqual({ joint: 'leadWrist', visibility: 0, from: 0,
      to: 500 });
    expect(compile(s).duration).toBe(1000);
  });
});

describe('Scenario G: no circular validation', () => {
  it('imports nothing from the recognisers, the coach, the UI or the browser', () => {
    const dir = join(__dirname, '../../src/athlete');
    const allowed = /^(\.\/[\w-]+|\.\.\/analysis\/geometry|\.\.\/vision\/types)$/;
    for (const f of readdirSync(dir)) {
      const text = readFileSync(join(dir, f), 'utf8');
      for (const [, from] of text.matchAll(/from '([^']+)'/g)) {
        expect(`${f}: ${from}`).toMatch(new RegExp(`: ${allowed.source.slice(1, -1)}$`));
      }
      expect(text).not.toMatch(/\b(window|document|localStorage|Date\.now|Math\.random|performance)\b/);
    }
  });
});
