import { describe, expect, it } from 'vitest';
import { Coach, type CoachEvent } from '../../src/analysis/coach';
import {
  armElevation, feetApart, JACK_FEET_OPEN, JumpingJackAnalyzer,
} from '../../src/analysis/jumpingJacks';
import { leg, LungeAnalyzer, lungeShape, LUNGE_DOWN } from '../../src/analysis/lunges';
import { PlankAnalyzer } from '../../src/analysis/plank';
import { POSE_GAP } from '../../src/analysis/body';
import { truthCount, PROGRAMMES, pose, type Motion, type Segment } from '../../src/demo/synth';
import { formatThreshold, GUIDES } from '../../src/guides/catalogue';
import { Journal } from '../../src/store/journal';
import { COUNT_WORDS, countOf, EXERCISE_NAME, EXERCISE_TAG, FAULT_TEXT } from '../../src/ui/labels';
import { LIVE, LiveSeries, liveOption } from '../../src/ui/exerciseChart';
import { weeklyByExercise } from '../../src/ui/stats';
import { NEEDS } from '../../src/vision/framing';
import { EXERCISES, type Exercise, type PoseFrame } from '../../src/vision/types';
import {
  fullBody, planCamera, PLANS, planRoutine, stepTarget, validatePlans,
} from '../../src/workout/plans';
import { buildProgram } from '../../src/workout/program';
import { Runner } from '../../src/workout/runner';
import { COUNTS_REPS, DEFAULT_SETTINGS, withDefaults } from '../../src/workout/types';
import { coach, feed, frames } from './helpers';

const faultsOf = (ev: Array<{ type: string }>) =>
  ev.flatMap((e) => (e.type === 'fault' ? [(e as unknown as { fault: string }).fault] : []));
const starts = (ev: CoachEvent[]) => ev.flatMap((e) => (e.type === 'start' ? [e.exercise] : []));
const ends = (ev: CoachEvent[]) => ev.flatMap((e) => (e.type === 'end' ? [e.summary] : []));
const after = (motion: Motion, ms: number): Segment[] =>
  [{ motion: 'idle', ms: 1000 }, { motion, ms }];

describe('lunges', () => {
  it('counts each lunge on its front leg, the legs taking turns, without faults', () => {
    const a = new LungeAnalyzer();
    const ev = feed(a, frames('lunges', 9600));
    const s = a.snapshot();
    expect(s).toMatchObject({ reps: 4, left: 2, right: 2, partials: 0, phase: 'up' });
    expect(faultsOf(ev)).toEqual([]);
    expect(ev.filter((e) => e.type === 'rep').map((e) => (e as { side: string }).side))
      .toEqual(['left', 'right', 'left', 'right']);
    expect(s.lastRepMs).toBeGreaterThan(2000);
  });

  it('reads the bottom of a lunge: front knee near a right angle, rear knee near the floor', () => {
    const f = pose('lunges', 1200)!;
    const s = lungeShape(f);
    expect(s.front.side).toBe('left');
    expect(s.front.angle).toBeLessThanOrEqual(LUNGE_DOWN);
    expect(s.drop).toBeLessThan(0.2);
    expect(leg(f, 'right').angle).toBeLessThan(120);
    const a = new LungeAnalyzer();
    feed(a, frames('lunges', 1200));
    expect(a.snapshot()).toMatchObject({ phase: 'down', front: 'left' });
  });

  it('names each form fault once per lunge', () => {
    const cases: Array<[Motion, string]> = [
      ['lungesKneeForward', 'kneeForward'], ['lungesValgus', 'kneeValgus'],
      ['lungesLean', 'torsoLean'],
    ];
    for (const [motion, fault] of cases) {
      const a = new LungeAnalyzer();
      const ev = feed(a, frames(motion, 4800));
      expect(a.snapshot().reps, motion).toBe(2);
      expect(faultsOf(ev), motion).toEqual([fault, fault]);
    }
  });

  it('does not count a shallow lunge: a partial and the fault', () => {
    const a = new LungeAnalyzer();
    const ev = feed(a, frames('lungesShallow', 4800));
    expect(a.snapshot()).toMatchObject({ reps: 0, partials: 2 });
    expect(faultsOf(ev)).toEqual(['lungeShallow', 'lungeShallow']);
  });

  it('drops a lunge whose legs were lost, and starts again from standing', () => {
    const fs = frames('lunges', 4800);
    // Nobody in the middle of the first lunge, then a leg the model is unsure of: each for
    // longer than POSE_GAP.
    for (let k = 20; k < 40; k++) fs[k] = null;
    for (let k = 90; k < 110; k++) {
      const g = structuredClone(fs[k]!);
      g.world[27].visibility = 0.2;
      fs[k] = g;
    }
    const a = new LungeAnalyzer();
    feed(a, fs);
    expect(a.snapshot().reps).toBe(0);
    expect(a.snapshot().kneeAngles.left).not.toBeNull();
    // Lying down is no lunge either.
    const b = new LungeAnalyzer();
    feed(b, frames('plank', 2000));
    expect(b.snapshot()).toMatchObject({ reps: 0, phase: 'unknown' });
  });
});

describe('jumping jacks', () => {
  it('counts every jack and its tempo', () => {
    const a = new JumpingJackAnalyzer();
    const ev = feed(a, frames('jacks', 6000));
    const s = a.snapshot();
    expect(s).toMatchObject({ reps: 6, partials: 0, phase: 'in', perMinute: 60 });
    expect(faultsOf(ev)).toEqual([]);
    expect(armElevation(pose('jacks', 500)!)).toBeGreaterThan(160);
    expect(feetApart(pose('jacks', 500)!)).toBeGreaterThan(JACK_FEET_OPEN);
  });

  it('names what an incomplete jack missed, and does not count it', () => {
    for (const [motion, fault] of [['jacksLowArms', 'armsLow'], ['jacksNarrow', 'feetNarrow']] as
      const) {
      const a = new JumpingJackAnalyzer();
      const ev = feed(a, frames(motion, 3000));
      expect(a.snapshot(), motion).toMatchObject({ reps: 0, partials: 3, perMinute: null });
      expect(faultsOf(ev), motion).toEqual([fault, fault, fault]);
    }
  });

  it('forgets a jack when the legs or the arms are lost', () => {
    const fs = frames('jacks', 3000).map((f, k) => {
      if (k < 10 || k > 20) return f;
      const g = structuredClone(f!);
      g.world[27].visibility = 0.1;
      return g;
    });
    const a = new JumpingJackAnalyzer();
    feed(a, fs);
    expect(a.snapshot().reps).toBe(2);
    const armless = structuredClone(pose('jacks', 0)!);
    for (const k of [11, 12, 13, 14, 15, 16]) armless.world[k].visibility = 0.1;
    expect(armElevation(armless)).toBeNull();
    const flat = structuredClone(pose('jacks', 0)!);
    flat.world[24] = { ...flat.world[23] };
    expect(feetApart(flat)).toBeNull();
    const b = new JumpingJackAnalyzer();
    b.update(null);
    b.update(armless);
    feed(b, frames('plank', 500));
    expect(b.snapshot()).toMatchObject({ phase: 'unknown', arms: null, feet: null });
  });
});

describe('plank', () => {
  it('times a held plank, second by second, on the forearms and on straight arms', () => {
    for (const motion of ['plank', 'plankHigh'] as const) {
      const a = new PlankAnalyzer();
      const ev = feed(a, frames(motion, 8000));
      const s = a.snapshot();
      expect(s.heldMs, motion).toBeGreaterThan(7900);
      expect(s.runMs).toBe(s.heldMs);
      expect(ev.filter((e) => e.type === 'second')).toHaveLength(7);
      expect(s).toMatchObject({ holding: true, still: true, faults:
        { plankSag: 0, plankPike: 0 } });
    }
  });

  it('stops the time while the line is broken and names each break once', () => {
    for (const [motion, fault] of [['plankSag', 'plankSag'], ['plankPike', 'plankPike']] as
      const) {
      const a = new PlankAnalyzer();
      const ev = feed(a, frames(motion, 8000));
      const s = a.snapshot();
      // The first break is before the body was ever in line: the way in, not a fault.
      expect(faultsOf(ev), motion).toEqual([fault]);
      expect(s.heldMs).toBeGreaterThan(3900);
      expect(s.heldMs).toBeLessThan(4100);
      expect(s.runMs).toBeLessThan(2100);
    }
  });

  it('credits no gap longer than POSE_GAP, nothing unseen, and nothing standing', () => {
    const a = new PlankAnalyzer();
    a.update(pose('plank', 0, 0));
    a.update(pose('plank', 5000, 5000));
    expect(a.snapshot().heldMs).toBe(0);
    // One picture without the person is a dropout, not the end of the hold.
    a.update(null);
    expect(a.snapshot().holding).toBe(false);
    a.update(pose('plank', 5000 + POSE_GAP, 5000 + POSE_GAP));
    expect(a.snapshot()).toMatchObject({ holding: true, heldMs: POSE_GAP });
    // The hips seen (still lying), the shoulders and ankles not: the line is not judged.
    const blind = structuredClone(pose('plank', 5600, 5600)!);
    for (const k of [12, 27, 28]) blind.world[k].visibility = 0.3;
    a.update(blind);
    expect(a.snapshot()).toMatchObject({ holding: false, bodyLine: null });
    a.update(pose('idle', 5700, 5700));
    expect(a.snapshot()).toMatchObject({ heldMs: POSE_GAP, still: false });
  });

  it('sees push-ups move their elbows', () => {
    const a = new PlankAnalyzer();
    feed(a, frames('pushups', 6000));
    expect(a.snapshot().still).toBe(false);
  });
});

describe('the demo athlete of the new exercises', () => {
  it('keeps the standing feet, and a plank\'s feet and elbows, on the floor of the picture', () => {
    const spread = (motion: Motion, joint: number) => {
      const ys = Array.from({ length: 60 }, (_, i) => pose(motion, i * 80, i * 80)!.image[joint].y);
      return Math.max(...ys) - Math.min(...ys);
    };
    for (const motion of ['jacks', 'jacksNarrow', 'plank', 'plankSag', 'plankPike'] as const) {
      for (const ankle of [27, 28]) expect(spread(motion, ankle), motion).toBeLessThan(0.01);
    }
    expect(spread('plankSag', 13)).toBeLessThan(0.01);
    // A lunge's rear heel rises a little; the hips of a broken plank are what moves.
    expect(spread('lunges', 27)).toBeLessThan(0.05);
    expect(spread('plankSag', 23)).toBeGreaterThan(0.05);
  });
});

describe('the coach tells the exercises apart', () => {
  it('recognises each new exercise and opens no other session', () => {
    const cases: Array<[Motion, Exercise, number]> = [
      ['lunges', 'lunges', 4], ['jacks', 'jumpingJacks', 8], ['plank', 'plank', 7],
      ['plankHigh', 'plank', 7],
    ];
    for (const [motion, ex, count] of cases) {
      const { c, events } = coach(after(motion, 9600));
      expect(starts(events), motion).toEqual([ex]);
      expect(c.stop(10600).map((e) => e.type === 'end' && e.summary.count)[0], motion)
        .toBeGreaterThanOrEqual(count);
    }
  });

  it('tells a lunge from a squat by the split stance, deep or shallow', () => {
    for (const motion of ['squats', 'squatsShallow'] as const) {
      const a = new LungeAnalyzer();
      for (let t = 0; t < 8000; t += 1000 / 30) expect(a.update(pose(motion, t, t))).toEqual([]);
    }
    const sessions = (motion: Motion) =>
      starts(coach([...after(motion, 9600), { motion: 'idle', ms: 9000 }]).events);
    expect(sessions('squats')).toEqual(['squats']);
    // The squat analyser counts the same knee bends; once the lunges stop, they stay lunges.
    expect(sessions('lunges')).toEqual(['lunges']);
    expect(sessions('lungesShallow')).toEqual([]);
    expect(starts(coach([...after('lunges', 7200), { motion: 'idle', ms: 8000 },
      { motion: 'squats', ms: 10000 }]).events)).toEqual(['lunges', 'squats']);
  });

  it('keeps push-ups, arm circles and shadowboxing what they were', () => {
    const cases: Array<[Motion, Exercise]> = [
      ['pushups', 'pushups'], ['circlesForward', 'armCircles'], ['circlesSide', 'armCircles'],
      ['circlesAlternate', 'armCircles'], ['shadowbox', 'shadowbox'],
    ];
    for (const [motion, ex] of cases) {
      expect(starts(coach(after(motion, 9000)).events), motion).toEqual([ex]);
    }
  });

  it('counts a plank in seconds and a lunge per leg, and says the faults of a bad set', () => {
    const { events } = coach(PROGRAMMES.legFaults);
    const s = ends(events);
    expect(s.map((x) => x.exercise)).toEqual(['lunges', 'jumpingJacks', 'plank']);
    expect(s[0]).toMatchObject({ count: 3, faults: { kneeForward: 3 } });
    expect(s[0].detail).toMatchObject({ left: 2, right: 1 });
    expect(s[1]).toMatchObject({ count: 2, faults: { armsLow: 4 } });
    expect(s[2].faults).toEqual({ plankSag: 2 });
    expect(s[2].detail.heldS).toBe(s[2].count);
    expect(s[2].detail.bestS).toBeLessThanOrEqual(4);
    const spoken = events.flatMap((e) => (e.type === 'action' ? [e.label] : []));
    expect(spoken).toContain('left');
    expect(spoken).toContain('heldS');
  });

  it('runs a fixed plank and jacks session until stopped', () => {
    const { c } = coach(PROGRAMMES.jacks, 'jumpingJacks');
    expect(c.stop(21000)[0]).toMatchObject({ summary: { exercise: 'jumpingJacks', count: 20,
      detail: { reps: 20, partials: 0 } } });
    const p = new Coach('plank');
    p.begin(0);
    for (let t = 0; t < 5000; t += 1000 / 30) p.update(pose('plank', t, t));
    expect(p.counts('plank').count).toBe(4);
  });
});

describe('every exercise appears everywhere through the tables', () => {
  it('has a name, a counted word, a tag, a guide, framing needs and settings', () => {
    for (const ex of EXERCISES) {
      expect(EXERCISE_NAME[ex], ex).toBeTruthy();
      expect(COUNT_WORDS[ex], ex).toHaveLength(3);
      expect(EXERCISE_TAG[ex], ex).toBeTruthy();
      expect(GUIDES[ex].exercise).toBe(ex);
      expect(NEEDS[ex].length, ex).toBeGreaterThan(0);
      expect(DEFAULT_SETTINGS[ex], ex).toBeDefined();
      expect(buildProgram({ exercise: ex, settings: DEFAULT_SETTINGS })
        .some((p) => p.kind === 'work'), ex).toBe(true);
    }
    const w = weeklyByExercise([], new Date(2026, 11, 7), 3);
    expect(Object.keys(w.series)).toEqual([...EXERCISES]);
  });

  it('writes the new exercises out in full: purpose, muscles, reliability, variations, safety', () => {
    for (const ex of ['lunges', 'jumpingJacks', 'plank'] as const) {
      const g = GUIDES[ex];
      expect(g.purpose, ex).toBeTruthy();
      for (const k of ['muscles', 'reliability', 'variations', 'safety'] as const) {
        expect(g[k]?.length, `${ex}.${k}`).toBeGreaterThan(1);
      }
      expect(LIVE[ex], ex).toBeDefined();
    }
  });

  it('says the counts in Czech: lunges, jacks, and a plank in seconds', () => {
    expect(countOf('lunges', 1)).toBe('1 výpad');
    expect(countOf('jumpingJacks', 3)).toBe('3 panáky');
    expect(countOf('plank', 30)).toBe('30 sekund');
    expect(FAULT_TEXT.lungeShallow).toContain(`${LUNGE_DOWN}°`);
    expect(formatThreshold('JACK_FEET_OPEN')).toBe('2× šířka boků');
  });

  it('labels the demo athlete\'s new motions with their truth', () => {
    expect(truthCount('lunges', 9600)).toEqual({ exercise: 'lunges', count: 4 });
    expect(truthCount('lungesShallow', 9600)).toEqual({ exercise: 'lunges', count: 0 });
    expect(truthCount('jacks', 5000)).toEqual({ exercise: 'jumpingJacks', count: 5 });
    expect(truthCount('jacksNarrow', 5000)).toEqual({ exercise: 'jumpingJacks', count: 0 });
    expect(truthCount('plank', 9500)).toEqual({ exercise: 'plank', count: 9 });
    expect(truthCount('plankSag', 9000)).toEqual({ exercise: 'plank', count: 4 });
  });
});

describe('timed sets of the new exercises', () => {
  it('build sets of work and rest, and count camera reps into the block', () => {
    const settings = { ...DEFAULT_SETTINGS, lunges: { sets: 2, workS: 30, restS: 15 } };
    const phases = buildProgram({ exercise: 'lunges', settings }, { countdownS: 0 });
    expect(phases.map((p) => `${p.kind}:${p.durationS}`)).toEqual(['work:30', 'rest:15',
      'work:30']);
    let now = 0;
    const r = new Runner(phases, { now: () => now });
    r.addRep(3);
    now = 30_000;
    r.tick();
    expect(r.blocks()[0]).toMatchObject({ exercise: 'lunges', sets: 1, reps: 3 });
    expect(COUNTS_REPS).toEqual(['pushups', 'squats', 'lunges', 'jumpingJacks']);
    const plank = new Runner(buildProgram({ exercise: 'plank', settings }, { countdownS: 0 }),
      { now: () => 0 });
    expect(plank.blocks()[0]).toMatchObject({ exercise: 'plank', reps: null });
  });

  it('validates timed-set steps and plans them in a room', () => {
    const plan = PLANS.find((p) => p.id === 'cele-telo')!;
    expect(planCamera(plan)).toBe('room');
    expect(fullBody('plank')).toBe(true);
    expect(fullBody('armCircles')).toBe(false);
    expect(stepTarget(plan.days[0].steps[0])).toEqual({ sets: 2, reps: null });
    expect(planRoutine(plan, 0).settings.plank).toEqual({ sets: 2, workS: 20, restS: 30 });
    const bad = { plans: [{ ...plan, days: [{ focus: 'Výdrž', steps: [{ exercise: 'plank',
      sets: 0, workS: 5000, restS: 10 }] }] }] };
    expect(validatePlans(bad)).toEqual([
      'plan cele-telo day 1: plank.sets is not valid',
      'plan cele-telo day 1: plank.workS is not valid',
    ]);
  });

  it('completes settings saved before the exercises existed', () => {
    const store = new Map<string, string>();
    const kv = { getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) =>
        void store.delete(k) };
    const { lunges: _l, jumpingJacks: _j, plank: _p, ...old } = DEFAULT_SETTINGS;
    store.set('boxer.journal.v1', JSON.stringify({ version: 1, sessions: [], settings: old,
      routines: [{ id: 'mine', name: 'Moje', order: ['pushups'], settings: old,
        confirmBetween: false }] }));
    const j = new Journal(kv);
    expect(j.settings.plank).toEqual(DEFAULT_SETTINGS.plank);
    expect(j.routines()[0].settings.lunges).toEqual(DEFAULT_SETTINGS.lunges);
    expect(withDefaults(undefined)).toEqual(DEFAULT_SETTINGS);
  });
});

describe('the live exercise chart', () => {
  it('samples the coach at its own pace and keeps a window', () => {
    const c = new Coach();
    const s = new LiveSeries(LIVE.plank);
    let taken = 0;
    // 40 poses a second: above the plank's counted rate, and on the chart's 200 ms grid.
    for (let t = 0; t < 40_000; t += 25) {
      c.update(pose('plank', t, t) as PoseFrame, t);
      if (s.push(c, t)) taken++;
    }
    expect(taken).toBe(200);
    expect(s.t[0]).toBeGreaterThanOrEqual(9.8);
    expect(s.values[1][s.values[1].length - 1]).toBeGreaterThan(30);
    const tok = { dark: true, ink: '#fff', muted: '#999', grid: '#333', surface: '#000',
      accent: '#d9f63f', palette: ['#1', '#2'] };
    const o = liveOption(s, tok);
    expect(o.yAxis.map((y) => y.name)).toEqual(['°', 's']);
    expect(o.series[0].markLine?.data).toEqual([{ name: 'rovná linie', yAxis: 160 }]);
    expect(o.series[1]).not.toHaveProperty('markLine');
    expect(o.xAxis.axisLabel.formatter(12.4)).toBe('12 s');
    expect(o.tooltip.valueFormatter(12.6)).toBe('13');
    expect(o.tooltip.valueFormatter(null as never)).toBe('—');
    const one = liveOption(new LiveSeries({ text: '', thresholds: [],
      lines: [{ name: 'x', unit: '°', read: () => 1 }] }), tok);
    expect(one.grid.right).toBe(64);
  });

  it('reads every line of every exercise it charts', () => {
    const c = new Coach();
    for (const spec of Object.values(LIVE)) for (const l of spec.lines) l.read(c);
    expect(Object.keys(LIVE).sort()).toEqual([...EXERCISES].sort());
    // Arm circles: the analyser's own threshold, in circles per minute.
    expect(LIVE.armCircles.thresholds[0].value).toBe(19);
  });
});
