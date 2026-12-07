import { describe, expect, it } from 'vitest';
import { ArmCircleAnalyzer, sagittal } from '../../src/analysis/armCircles';
import { hipsSeen, present, torsoTilt } from '../../src/analysis/body';
import { angleDeg, Ema, unit, visibility, wrapPi } from '../../src/analysis/geometry';
import { bodyLine, PushupAnalyzer } from '../../src/analysis/pushups';
import { ShadowboxAnalyzer, type ShadowboxEvent } from '../../src/analysis/shadowbox';
import { pose } from '../../src/demo/synth';
import { feed, frames, modelWindmill, upperBody } from './helpers';

describe('geometry', () => {
  it('reads landmark confidence as 0..1 and unknown confidence as unseen', () => {
    const at = { x: 0, y: 0, z: 0 };
    expect(visibility({ ...at, visibility: 0.7 })).toBe(0.7);
    expect(visibility({ ...at, visibility: 2 })).toBe(1);
    expect(visibility({ ...at, visibility: -0.5 })).toBe(0);
    expect(visibility(undefined)).toBe(0);
    expect(visibility(at)).toBe(0);
    expect(visibility({ ...at, visibility: Number.NaN })).toBe(0);
    expect(visibility({ ...at, z: Number.POSITIVE_INFINITY, visibility: 1 })).toBe(0);
  });

  it('measures angles, wraps them and smooths', () => {
    const o = { x: 0, y: 0, z: 0 };
    expect(angleDeg({ x: 1, y: 0, z: 0 }, o, { x: 0, y: 1, z: 0 })).toBeCloseTo(90);
    expect(angleDeg(o, o, { x: 1, y: 0, z: 0 })).toBe(0);
    expect(wrapPi(3 * Math.PI)).toBeCloseTo(Math.PI);
    expect(wrapPi(-3 * Math.PI)).toBeCloseTo(Math.PI);
    expect(wrapPi(1.5 * Math.PI)).toBeCloseTo(-0.5 * Math.PI);
    expect(unit(o)).toEqual(o);
    const e = new Ema(0.5);
    expect(e.value).toBeNull();
    e.next(10);
    expect(e.next(20)).toBe(15);
    e.reset();
    expect(e.value).toBeNull();
  });
});

describe('body', () => {
  it('knows standing from lying and absent from present', () => {
    expect(torsoTilt(pose('idle', 0)!)).toBeLessThan(10);
    expect(torsoTilt(pose('pushups', 0)!)).toBeGreaterThan(70);
    expect(present(null)).toBe(false);
    expect(present({ t: 0, image: [], world: [] })).toBe(false);
    expect(present(pose('pushups', 0))).toBe(true);
  });

  it('does not treat missing or non-finite landmark confidence as visible', () => {
    const missing = structuredClone(pose('idle', 0)!);
    delete missing.world[11].visibility;
    delete missing.world[12].visibility;
    expect(present(missing)).toBe(false);

    const invalid = structuredClone(pose('idle', 0)!);
    invalid.world[11].visibility = Number.NaN;
    invalid.world[12].visibility = Number.NaN;
    expect(present(invalid)).toBe(false);

    const malformed = structuredClone(pose('idle', 0)!);
    malformed.world[11].x = Number.NaN;
    malformed.world[12].x = Number.NaN;
    expect(present(malformed)).toBe(false);
  });
});

describe('push-ups', () => {
  it('counts ten reps in twenty seconds without faults', () => {
    const a = new PushupAnalyzer();
    const ev = feed(a, frames('pushups', 20000));
    const s = a.snapshot();
    expect(s.reps).toBe(10);
    expect(ev.filter((e) => e.type === 'fault')).toEqual([]);
    expect(s.lastRepMs).toBeGreaterThan(1790);
    expect(s.elbowAngle).not.toBeNull();
    expect(s.bodyLine).toBeGreaterThan(170);
  });

  it('flags sagging hips on every rep', () => {
    const a = new PushupAnalyzer();
    feed(a, frames('pushupsSag', 10000));
    expect(a.snapshot().reps).toBe(5);
    expect(a.snapshot().faults.hipsSag).toBe(5);
    expect(bodyLine(pose('pushupsSag', 1000)!)!.sign).toBe(1);
  });

  it('judges the body line from the side the camera sees, and not at all when unsure', () => {
    // The far (right) side guessed with its ankle high: averaged in, it would fake a bent body.
    const guessed = frames('pushups', 6000).map((f) => {
      const g = structuredClone(f!);
      g.world[28].y -= 0.3;
      g.image[28].y -= 0.14;
      return g;
    });
    const a = new PushupAnalyzer();
    feed(a, guessed);
    expect(a.snapshot().reps).toBe(3);
    expect(a.snapshot().faults).toEqual({ shallow: 0, hipsSag: 0, hipsPike: 0 });
    const blind = structuredClone(pose('pushups', 0)!);
    for (const k of [11, 12, 23, 24, 27, 28]) blind.world[k].visibility = 0.3;
    expect(bodyLine(blind)).toBeNull();
    const pick = structuredClone(pose('pushups', 0)!);
    for (const k of [11, 23, 27]) pick.world[k].visibility = 0.4;
    expect(bodyLine(pick)!.angle).toBeGreaterThan(170);
  });

  it('flags piked hips', () => {
    const a = new PushupAnalyzer();
    const pike = frames('pushups', 6000).map((f) => {
      const g = structuredClone(f!);
      for (const k of [23, 24]) {
        g.world[k].y -= 0.2;
        g.image[k].y -= 0.09;
      }
      return g;
    });
    feed(a, pike);
    expect(a.snapshot().faults.hipsPike).toBe(3);
  });

  it('does not count shallow reps, and says so', () => {
    const a = new PushupAnalyzer();
    feed(a, frames('pushupsShallow', 10000));
    const s = a.snapshot();
    expect(s.reps).toBe(0);
    expect(s.partials).toBe(5);
    expect(s.faults.shallow).toBe(5);
  });

  it('ignores standing people and missing frames', () => {
    const a = new PushupAnalyzer();
    feed(a, [...frames('shadowbox', 3000), null]);
    expect(a.snapshot().phase).toBe('unknown');
  });

  it('does not complete a repetition across a lost-pose interval', () => {
    const a = new PushupAnalyzer();
    feed(a, frames('pushups', 1000));
    a.update(pose('pushups', 1000, 1000));
    expect(a.snapshot().phase).toBe('down');
    a.update(null);
    for (let t = 2000; t <= 2200; t += 1000 / 30) {
      a.update(pose('pushups', t, t));
    }
    expect(a.snapshot().reps).toBe(0);
  });

  it('keeps the reps before a tracking loss and counts again once the pose returns', () => {
    const a = new PushupAnalyzer();
    // One second without a pose in the middle of ten reps in twenty seconds.
    const gapped = frames('pushups', 20000).map((f) => (f!.t >= 9000 && f!.t < 10000 ? null : f));
    const reps = feed(a, gapped).filter((e) => e.type === 'rep');
    expect(reps.filter((e) => e.t < 9000)).toHaveLength(4);
    expect(reps.filter((e) => e.t >= 10000).length).toBeGreaterThanOrEqual(4);
    expect(a.snapshot().reps).toBeLessThan(10);
  });

  it('does not count push-ups while the visible arm landmarks are occluded', () => {
    const a = new PushupAnalyzer();
    const occluded = frames('pushups', 6000).map((f) => {
      const g = structuredClone(f!);
      for (const id of [13, 14, 15, 16]) g.world[id].visibility = 0.1;
      return g;
    });
    feed(a, occluded);
    expect(a.snapshot().reps).toBe(0);
    expect(a.snapshot().phase).toBe('unknown');
  });
});

describe('arm circles', () => {
  it('counts forward circles at sixty a minute', () => {
    const a = new ArmCircleAnalyzer();
    const ev = feed(a, frames('circlesForward', 10200));
    const s = a.snapshot();
    expect(s.forward).toBe(10);
    expect(s.backward).toBe(0);
    expect(s.direction).toBe('forward');
    expect(s.rpm).toBe(60);
    expect(ev.filter((e) => e.type === 'fault')).toEqual([]);
  });

  it('counts backward circles', () => {
    const a = new ArmCircleAnalyzer();
    feed(a, frames('circlesBackward', 5200));
    expect(a.snapshot()).toMatchObject({ forward: 0, backward: 5, direction: 'backward' });
  });

  it('flags bent arms', () => {
    const a = new ArmCircleAnalyzer();
    feed(a, frames('circlesBent', 3200));
    expect(a.snapshot().faults.bentArms).toBe(3);
  });

  it('flags small circles made with straight arms', () => {
    const a = new ArmCircleAnalyzer();
    const small = frames('circlesForward', 3200).map((f) => {
      const g = structuredClone(f!);
      // Arms held out to the side, the wrists circling 0.2 m: straight, but small circles.
      for (const [sh, el, wr, side] of [[11, 13, 15, 1], [12, 14, 16, -1]]) {
        const S = g.world[sh];
        const W = g.world[wr];
        const dy = ((W.y - S.y) / 0.55) * 0.2;
        const dz = ((W.z - S.z) / 0.55) * 0.2;
        const out = side * Math.sqrt(0.55 ** 2 - 0.2 ** 2);
        g.world[wr] = { ...W, x: S.x + out, y: S.y + dy, z: S.z + dz };
        g.world[el] = { ...g.world[el], x: S.x + out / 2, y: S.y + dy / 2, z: S.z + dz / 2 };
      }
      return g;
    });
    feed(a, small);
    expect(a.snapshot().faults.smallCircles).toBe(3);
  });

  it('reads nothing from still or hidden arms', () => {
    const a = new ArmCircleAnalyzer();
    feed(a, [...frames('idle', 2000), null]);
    expect(a.snapshot()).toMatchObject({ forward: 0, backward: 0, direction: null, rpm: null });
    const hidden = structuredClone(pose('idle', 0)!);
    for (const k of [13, 14, 15, 16]) hidden.world[k].visibility = 0.1;
    expect(sagittal(hidden)).toBeNull();
    expect(a.update(hidden)).toEqual([]);
  });

  it('counts windmills in the frontal plane, which have no depth to read', () => {
    const a = new ArmCircleAnalyzer();
    feed(a, frames('circlesSide', 10200));
    const s = a.snapshot();
    expect(s.forward + s.backward).toBe(10);
    expect(s.rpm).toBeGreaterThanOrEqual(58);
    expect(s.rpm).toBeLessThanOrEqual(62);
  });

  it('counts windmills whose wrists the model draws in to the shoulder across the chest', () => {
    for (const skip of [1, 2, 4]) {
      const a = new ArmCircleAnalyzer();
      feed(a, modelWindmill(skip));
      const s = a.snapshot();
      expect(s.backward, `every ${skip}. picture`).toBe(0);
      expect(s.forward, `every ${skip}. picture`).toBeGreaterThanOrEqual(5);
      expect(s.forward, `every ${skip}. picture`).toBeLessThanOrEqual(6);
    }
  });

  it('never reads a minute of shadowboxing as circles, at any frame rate', () => {
    for (const motion of ['shadowbox', 'shadowboxGuardDown'] as const) {
      for (const fps of [5, 10, 15, 24, 30]) {
        const a = new ArmCircleAnalyzer();
        feed(a, frames(motion, 60_000, fps));
        expect(a.snapshot(), `${motion} at ${fps} fps`).toMatchObject({ forward: 0, backward: 0 });
      }
    }
  });

  it('counts arms circling half a turn apart', () => {
    const a = new ArmCircleAnalyzer();
    feed(a, frames('circlesAlternate', 10200));
    expect(a.snapshot()).toMatchObject({ forward: 10, backward: 0, direction: 'forward' });
  });

  it('counts forward circles whose depth the camera squeezed to a third', () => {
    const a = new ArmCircleAnalyzer();
    feed(a, frames('circlesFlat', 10200));
    expect(a.snapshot()).toMatchObject({ forward: 10, backward: 0 });
  });

  it('counts circles when the camera sees only the upper body', () => {
    const fs = upperBody(frames('circlesForward', 5200));
    expect(present(fs[0])).toBe(true);
    expect(hipsSeen(fs[0]!)).toBe(false);
    expect(torsoTilt(fs[0]!)).toBe(0);
    const a = new ArmCircleAnalyzer();
    feed(a, fs);
    expect(a.snapshot().forward).toBe(5);
    const side = new ArmCircleAnalyzer();
    feed(side, upperBody(frames('circlesSide', 5200)));
    expect(side.snapshot().forward + side.snapshot().backward).toBe(5);
  });

  it('reads the direction the same way when the person faces away', () => {
    const turned = frames('circlesForward', 3200).map((f) => {
      const g = structuredClone(f!);
      for (const l of g.world) {
        l.x = -l.x;
        l.z = -l.z;
      }
      return g;
    });
    const a = new ArmCircleAnalyzer();
    feed(a, turned);
    expect(a.snapshot().forward).toBe(3);
  });
});

describe('shadowboxing', () => {
  const kinds = (ev: ShadowboxEvent[]) =>
    ev.flatMap((e) => (e.type === 'punch' ? [`${e.hand}:${e.kind}`] : []));

  it('recognises jab, cross, hook and uppercut', () => {
    const a = new ShadowboxAnalyzer();
    const ev = feed(a, frames('shadowbox', 2400));
    expect(kinds(ev)).toEqual(['left:straight', 'right:straight', 'left:hook', 'right:uppercut']);
  });

  it('keeps count, pace and guard over a round', () => {
    const a = new ShadowboxAnalyzer();
    feed(a, frames('shadowbox', 30000));
    const s = a.snapshot();
    expect(s.punches).toBe(40);
    expect(s.byHand).toEqual({ left: 20, right: 20 });
    expect(s.byKind).toEqual({
      straight: 20, hook: 10, uppercut: 10, bodyHook: 0, bodyUppercut: 0, overhand: 0,
      bodyStraight: 0,
    });
    expect(s.ppm).toBeGreaterThan(70);
    expect(s.guard).toBeGreaterThan(0.7);
    expect(s.faults).toEqual({ guardDown: 0, bentPunch: 0 });
  });

  it('warns once per lapse when the guard drops', () => {
    const a = new ShadowboxAnalyzer();
    const ev = feed(a, frames('shadowboxGuardDown', 6000));
    expect(ev.filter((e) => e.type === 'fault' && e.fault === 'guardDown')).toHaveLength(1);
    expect(a.snapshot().guard).toBeLessThan(0.1);
    expect(a.snapshot().guardUp).toBe(false);
  });

  it('flags a straight punch thrown with a bent arm', () => {
    const a = new ShadowboxAnalyzer();
    const bent = frames('shadowbox', 400).map((f) => {
      const g = structuredClone(f!);
      // Push the left elbow down: the reach stays, the arm no longer opens.
      g.world[13].y += 0.12;
      return g;
    });
    const ev = feed(a, bent);
    expect(ev).toContainEqual(expect.objectContaining({ type: 'fault', fault: 'bentPunch' }));
  });

  it('reads nothing without a person', () => {
    const a = new ShadowboxAnalyzer();
    expect(a.update(null)).toEqual([]);
    const hidden = structuredClone(pose('shadowbox', 0)!);
    for (const k of [13, 14, 15, 16]) hidden.world[k].visibility = 0.1;
    a.update(hidden);
    expect(a.snapshot()).toMatchObject({ punches: 0, ppm: null, guard: null });
  });

  it('does not diagnose a dropped guard while both wrists are occluded', () => {
    const a = new ShadowboxAnalyzer();
    const hidden = frames('shadowboxGuardDown', 4000).map((f) => {
      const g = structuredClone(f!);
      g.world[15].visibility = 0.1;
      g.world[16].visibility = 0.1;
      return g;
    });
    const events = feed(a, hidden);
    expect(events.filter((e) => e.type === 'fault' && e.fault === 'guardDown')).toEqual([]);
    expect(a.snapshot().guardUp).toBeNull();
  });
});
