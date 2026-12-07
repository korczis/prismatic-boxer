// Footwork in the Synthetic Athlete Engine (src/athlete/stance.ts, docs/athlete.md): each foot
// move starts from the stance the one before it left, carried at compile time, so a sample is
// still a function of its time alone. That the demo's drills equal the old athlete's is
// athlete-compat.test.ts; here are the contracts of the moves themselves.
import { describe, expect, it } from 'vitest';
import {
  angleStep, athlete, blend, circle, compile, cross, defaultObserver, defineScenario, delay, duck,
  FOOT_NAMES, guard, hook, idle, jab, JOINT_NAMES, loop, mirror, observe, parallel, pendulum,
  pivot, pushup, repeat, sample, ScenarioError, seq, serialiseScenario, shuffle, slip, squat, step,
  switchStance, timeScale, transform, type CompiledScenario, type MotionNode, type Stance,
} from '../../src/athlete';
import { dist, type Vec } from '../../src/analysis/geometry';
import { LM } from '../../src/vision/types';

const make = (motion: MotionNode, stance: Stance = 'orthodox', rest: 'guard' | 'stand' = 'guard') =>
  compile(defineScenario({ motion, athlete: athlete({ stance, rest }) }));
const diagnose = (f: () => unknown): Array<[string, string]> => {
  try {
    f();
  } catch (e) {
    expect(e).toBeInstanceOf(ScenarioError);
    return (e as ScenarioError).diagnostics.map((d) => [d.code, d.path]);
  }
  throw new Error('expected a ScenarioError');
};
/** A joint in the room: where the body has it, plus how far the body travelled. */
const room = (c: CompiledScenario, t: number, j: (typeof JOINT_NAMES)[number]
  | (typeof FOOT_NAMES)[number]): Vec => {
  const g = sample(c, t);
  const p = g.joints[j]!;
  return { x: p.x + g.travel.x, y: p.y, z: p.z + g.travel.z };
};
const ALL = [...JOINT_NAMES, ...FOOT_NAMES];

/** Every move of the feet, in an order that ends turned, switched and away from the start. */
const tour = () => seq(step({ to: 'forward' }), pivot({ foot: 'lead' }), guard(200), switchStance(),
  jab(), circle({ to: 'right' }), shuffle({ to: 'back' }), pendulum(), pivot({ foot: 'rear' }),
  angleStep({ to: 'in' }), hook());

describe('footwork: the stance is carried through the tree, not through the samples', () => {
  it('gives one frame for one time, whatever was sampled before', () => {
    const c = make(repeat(3, tour()));
    const times = Array.from({ length: 200 }, (_, i) => (i * 7919) % c.duration);
    const first = times.map((t) => sample(c, t));
    const again = make(repeat(3, tour()));
    [...times].reverse().forEach((t, i) => {
      expect(sample(again, t)).toEqual(first[times.length - 1 - i]);
    });
  });

  it('never jumps: every joint moves continuously from one foot move into the next', () => {
    const feet = seq(step(), pivot(), switchStance(), circle(), delay(100), pendulum(), shuffle(),
      pivot({ foot: 'rear' }), angleStep());
    const c = make(seq(repeat(3, feet), guard(50)));
    const body = (t: number) => {
      const { joints, travel } = sample(c, t);
      return ALL.map((j) => ({ x: joints[j]!.x + travel.x, y: joints[j]!.y,
        z: joints[j]!.z + travel.z }));
    };
    let worst = 0;
    let last = body(0);
    for (let t = 2; t < c.duration; t += 2) {
      const now = body(t);
      now.forEach((p, i) => {
        worst = Math.max(worst, dist(p, last[i]));
      });
      last = now;
    }
    expect(worst).toBeLessThan(0.01);
  });

  it('repeats from where it got to: three steps are three steps, written out or repeated', () => {
    const written = make(seq(step(), step(), step(), guard(100)));
    const repeated = make(seq(repeat(3, step()), guard(100)));
    const looped = make(seq(loop(1500, step()), guard(100)));
    for (const t of [0, 250, 500, 999.9, 1250, 1500, 1599]) {
      expect(sample(repeated, t).travel).toEqual(sample(written, t).travel);
      expect(sample(looped, t).joints).toEqual(sample(written, t).joints);
    }
    expect(sample(written, 1550).travel.z).toBeCloseTo(-0.9, 12);
    expect(repeated.actions.map((a) => a.at)).toEqual([0, 500, 1000]);
  });

  it('cuts a loop in the middle of a step, and goes on from there', () => {
    const c = make(seq(loop(750, step()), guard(100), timeScale(2, step({ to: 'back' })),
      guard(100)));
    expect(sample(c, 800).travel.z).toBeCloseTo(-0.45, 12);
    expect(sample(c, 1150).travel.z).toBeCloseTo(-0.15, 12);
  });

  it('starts a looping scenario over from its first stance', () => {
    const c = compile(defineScenario({ motion: step(), loop: true }));
    expect(sample(c, 750)).toEqual(sample(c, 250));
  });
});

describe('footwork: travel and feet', () => {
  it('carries the body through the room and leaves a joint its place on the body', () => {
    const go = (m: MotionNode) => sample(make(seq(m, guard(10))), (make(m).duration)).travel;
    const ways: Array<[MotionNode, number, number]> = [
      [step({ to: 'forward' }), 0, -0.3], [step({ to: 'back' }), 0, 0.3],
      [step({ to: 'left' }), 0.3, 0], [step({ to: 'right' }), -0.3, 0],
      [shuffle({ to: 'forward' }), 0, -0.2], [angleStep({ to: 'in' }), 0.25, -0.25],
      [circle({ to: 'right' }), -0.25, 0], [pendulum(), 0, 0], [switchStance(), 0, 0],
    ];
    for (const [m, x, z] of ways) {
      expect(go(m).x).toBeCloseTo(x, 12);
      expect(go(m).z).toBeCloseTo(z, 12);
    }
    expect(sample(make(pendulum()), 250).travel.z).toBeCloseTo(-0.25, 12);
    const c = make(seq(step(), guard(10)));
    expect(sample(c, 505).joints.nose).toEqual(sample(c, 0).joints.nose);
  });

  it('keeps the foot that waits on its spot, and pivots on the ball of the planted one', () => {
    const s = make(step());
    expect(dist(room(s, 240, 'rAnkle'), room(s, 0, 'rAnkle'))).toBeLessThan(1e-12);
    expect(dist(room(s, 240, 'lAnkle'), room(s, 0, 'lAnkle'))).toBeGreaterThan(0.25);
    for (const [foot, l] of [['lead', 'l'], ['rear', 'r']] as const) {
      const p = make(seq(pivot({ foot }), guard(10)));
      // The ball is 10 cm ahead of the ankle, the toes 14 cm.
      const ball = (t: number) => {
        const a = room(p, t, `${l}Ankle`);
        const toe = room(p, t, `${l}FootIndex`);
        return { x: a.x + ((toe.x - a.x) * 10) / 14, z: a.z + ((toe.z - a.z) * 10) / 14 };
      };
      for (const t of [100, 250, 505]) {
        expect(ball(t).x).toBeCloseTo(ball(0).x, 12);
        expect(ball(t).z).toBeCloseTo(ball(0).z, 12);
      }
      const hips = sample(p, 505).joints;
      expect(Math.atan2(hips.rHip.z - hips.lHip.z, hips.lHip.x - hips.rHip.x) * (180 / Math.PI))
        .toBeCloseTo(45, 9);
    }
    const back = make(seq(pivot(), pivot(), guard(10)));
    expect(dist(room(back, 1005, 'nose'), room(back, 0, 'nose'))).toBeLessThan(1e-12);
  });

  it('keeps where the athlete stands and faces for whatever comes after', () => {
    const c = make(seq(step(), pivot(), idle(100), delay(100)), 'orthodox', 'stand');
    const idled = sample(c, 1050);
    expect(idled.travel).toEqual(sample(c, 1150).travel);
    expect(idled.joints).toEqual(sample(c, 1150).joints);
    expect(idled.joints.lShoulder.z).toBeCloseTo(-0.18 * Math.SQRT1_2, 12);
    expect(idled.joints.lHeel).toBeUndefined();
  });

  it('lets a step share its time with a punch, and the punch land on the moving body', () => {
    const c = make(parallel(jab(), seq(delay(100), step({ ms: 300 })), slip({ ms: 400 })));
    expect(c.duration).toBe(400);
    expect(sample(c, 200).actions.map((a) => a.action).sort())
      .toEqual(['jab', 'slip', 'stepForward']);
    expect(sample(c, 250).travel.z).toBeCloseTo(-0.15, 12);
    const held = make(parallel(step(), delay(800)));
    expect(sample(held, 700).travel.z).toBe(-0.3);
  });
});

describe('footwork: lead and rear', () => {
  it('names the foot a move is done by, by role and by side, never as a hand', () => {
    const acts = (stance: Stance) => make(seq(step({ to: 'forward' }), step({ to: 'back' }),
      step({ to: 'left' }), step({ to: 'right' }), shuffle(), pendulum(), pivot({ foot: 'lead' }),
      pivot({ foot: 'rear' }), angleStep(), circle({ to: 'right' }), switchStance()), stance)
      .actions.map((a) => [a.action, a.role, a.foot]);
    expect(acts('orthodox')).toEqual([
      ['stepForward', 'lead', 'left'], ['stepBack', 'rear', 'right'], ['stepLeft', 'lead', 'left'],
      ['stepRight', 'rear', 'right'], ['shuffle', null, null], ['pendulum', null, null],
      ['leadPivot', 'lead', 'left'], ['rearPivot', 'rear', 'right'], ['angleStep', 'lead', 'left'],
      ['circling', 'rear', 'right'], ['switchStance', 'lead', 'left'],
    ]);
    expect(acts('southpaw')).toEqual([
      ['stepForward', 'lead', 'right'], ['stepBack', 'rear', 'left'], ['stepLeft', 'rear', 'left'],
      ['stepRight', 'lead', 'right'], ['shuffle', null, null], ['pendulum', null, null],
      ['leadPivot', 'lead', 'right'], ['rearPivot', 'rear', 'left'], ['angleStep', 'rear', 'left'],
      ['circling', 'lead', 'right'], ['switchStance', 'lead', 'right'],
    ]);
    const c = make(seq(step(), jab()));
    expect(c.actions.map((a) => [a.hand, a.foot, a.countAt])).toEqual([[null, 'left', null],
      ['left', null, 650]]);
  });

  it('changes hands half way through a sequence when the stance is switched', () => {
    const c = make(seq(jab(), switchStance(), jab(), cross(), step(), switchStance(), jab()));
    expect(c.actions.map((a) => [a.action, a.role, a.hand ?? a.foot])).toEqual([
      ['jab', 'lead', 'left'], ['switchStance', 'lead', 'left'], ['jab', 'lead', 'right'],
      ['cross', 'rear', 'left'], ['stepForward', 'lead', 'right'],
      ['switchStance', 'lead', 'right'], ['jab', 'lead', 'left'],
    ]);
    expect([100, 540, 560, 900, 2300].map((t) => sample(c, t).lead))
      .toEqual(['left', 'left', 'right', 'right', 'left']);
    // After the switch the athlete is a southpaw, to the joint.
    const south = make(seq(jab(), step()), 'southpaw');
    for (const j of ALL) {
      expect(dist(sample(c, 950).joints[j]!, sample(south, 150).joints[j]!)).toBeLessThan(1e-12);
    }
    const o = defaultObserver({ occlude: [{ joint: 'leadWrist', visibility: 0 }] });
    expect(observe(sample(c, 100), o).quality.hidden).toEqual(['lWrist']);
    expect(observe(sample(c, 950), o).quality.hidden).toEqual(['rWrist']);
  });

  it('mirrors a drill of the feet into the southpaw one, a step left into a step right', () => {
    const drill = (side: string) => seq(step(), pivot(), jab(), pivot({ foot: 'rear' }),
      switchStance(), pendulum(), step({ to: side }), guard(100));
    const m = make(mirror(drill('left')));
    const s = make(drill('right'), 'southpaw');
    for (let t = 0; t < m.duration; t += 41) {
      for (const j of ALL) expect(dist(room(m, t, j), room(s, t, j))).toBeLessThan(1e-12);
    }
    const told = (c: CompiledScenario) => c.actions.map((a) => [a.action, a.role, a.hand, a.foot]);
    expect(told(m)).toEqual(told(s));
  });

  it('turns the way a transform faces, and goes on from where that led', () => {
    const c = make(seq(step({ to: 'left' }), transform({ yaw: 90 }, step()), mirror(step({
      to: 'left' })), guard(10)));
    expect(sample(c, 1000).travel.x).toBeCloseTo(0.6, 12);
    expect(sample(c, 1000).travel.z).toBeCloseTo(0, 12);
    expect(sample(c, 1505).travel.x).toBeCloseTo(0.3, 12);
    const t = make(transform({ yaw: 90 }, step()));
    expect(dist(room(t, 240, 'rAnkle'), room(t, 0, 'rAnkle'))).toBeLessThan(1e-12);
  });
});

describe('footwork: what is refused', () => {
  it('refuses two moves of the feet at once, and anything moving during a switch', () => {
    const at = (m: MotionNode) => diagnose(() => make(m));
    const clash = [['channel-conflict', '/motion/children/1']];
    expect(at(parallel(step(), pendulum()))).toEqual(clash);
    expect(at(parallel(switchStance(), slip()))).toEqual(clash);
    expect(at(parallel(guard(100), switchStance()))).toEqual(clash);
    expect(at(parallel(step(), pushup()))[0]).toEqual(clash[0]);
    expect(make(parallel(delay(900), switchStance())).duration).toBe(900);
  });

  it('refuses to blend feet, and reports a repeated conflict once', () => {
    expect(diagnose(() => make(blend(0.5, step(), guard(500)))))
      .toEqual([['blend', '/motion/children/0']]);
    expect(diagnose(() => make(repeat(50, seq(step(), parallel(jab(), hook()))))))
      .toEqual([['channel-conflict', '/motion/child/children/1/children/1']]);
  });

  it('refuses unknown ways, feet and cameras, and footwork repeated without end', () => {
    expect(diagnose(() => make(step({ to: 'up' })))).toEqual([['param', '/motion/params/to']]);
    expect(diagnose(() => make(pivot({ foot: 'left' })))).toEqual([['param',
      '/motion/params/foot']]);
    expect(diagnose(() => make(step({ ms: 10 })))).toEqual([['range', '/motion/params/ms']]);
    expect(diagnose(() => defineScenario({ motion: step(), observer: { camera: { cx: 0.5,
      cy: 0.5, scale: 0.4, distance: 0 } } }))).toEqual([['range', '/observer/camera/distance']]);
    expect(diagnose(() => make(repeat(1000, repeat(100000, step()))))).toEqual([['too-large',
      '/motion/child']]);
  });
});

describe('footwork: the camera', () => {
  const still = { jitter: 0 };
  const camera = { cx: 0.5, cy: 0.52, scale: 0.45 };
  const torso = (o: ReturnType<typeof observe>) => o.image[LM.lHip].y - o.image[LM.lShoulder].y;

  it('follows the hips without a distance; from a distance it sees the athlete travel', () => {
    const c = make(seq(step({ to: 'forward' }), step({ to: 'left' }), guard(10)));
    const [a, b] = [0, 1005].map((t) => observe(sample(c, t), defaultObserver(still)));
    expect(b.image[LM.lHip]).toEqual(a.image[LM.lHip]);
    const far = defaultObserver({ ...still, camera: { ...camera, distance: 2.5 } });
    const [p, q] = [0, 1005].map((t) => observe(sample(c, t), far));
    expect(torso(q) / torso(p)).toBeCloseTo(2.5 / 2.2, 1);
    expect((q.image[LM.lHip].x + q.image[LM.rHip].x) / 2).toBeCloseTo(
      0.5 + (0.3 * 0.45 * 2.5) / 2.2, 9);
    // The world landmarks are the body's own, whatever the camera.
    expect(q.world).toEqual(b.world);
  });

  it('squeezes the reported depth, not the geometry of the picture', () => {
    const c = make(seq(step(), guard(10)));
    const [flat, full] = [0.3, 1].map((depth) => observe(sample(c, 505), defaultObserver({
      ...still, depth, camera: { ...camera, distance: 2.5 } })));
    expect(flat.image.map((l) => [l.x, l.y])).toEqual(full.image.map((l) => [l.x, l.y]));
  });

  it('sees nothing of an athlete who walked past it, and stays finite', () => {
    const c = make(seq(repeat(4, step()), guard(10)));
    const o = observe(sample(c, 2005), defaultObserver({ camera: { ...camera, distance: 1 } }));
    expect(o.image.every((l) => l.visibility === 0 && Number.isFinite(l.x + l.y))).toBe(true);
    expect(o.quality.hidden).toHaveLength(17);
  });

  it('keeps the feet on the floor of the picture while a duck or a squat sinks the hips', () => {
    for (const m of [duck(), squat()]) {
      const c = make(m);
      const y = (t: number, j: number) => observe(sample(c, t), defaultObserver(still)).image[j].y;
      expect(y(c.duration / 2, LM.lHip) - y(0, LM.lHip)).toBeGreaterThan(0.05);
      expect(y(c.duration / 2, LM.lAnkle)).toBeCloseTo(y(0, LM.lAnkle), 9);
    }
  });

  it('models heels and toes in a boxing stance only, and can hide them', () => {
    const o = defaultObserver({ occlude: [{ joint: 'lHeel', visibility: 0.2 }] });
    const box = observe(sample(make(guard(10)), 0), o);
    expect([LM.lHeel, LM.rHeel].map((j) => box.image[j].visibility)).toEqual([0.2, 0.95]);
    const stand = observe(sample(make(idle(10)), 0), o);
    expect([LM.lHeel, LM.rHeel].map((j) => stand.image[j].visibility)).toEqual([0.1, 0.1]);
    expect(stand.quality.hidden).toEqual([]);
    const mixed = sample(make(blend(0.5, guard(100), idle(100))), 50);
    expect(mixed.joints.lHeel).toBeUndefined();
    expect(mixed.joints.lAnkle.z).toBeCloseTo(-0.06, 12);
  });

  it('writes a distance only when there is one, so older scenarios keep their text', () => {
    expect(serialiseScenario(defineScenario({ motion: jab() }))).not.toContain('distance');
    const s = defineScenario({ motion: step(), observer: { camera: { ...camera, distance: 3 } } });
    expect(JSON.parse(serialiseScenario(s)).observer.camera).toEqual({ ...camera, distance: 3 });
  });
});
