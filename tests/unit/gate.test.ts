import { describe, expect, it } from 'vitest';
import { POSE_GAP } from '../../src/analysis/body';
import { Coach, type CoachEvent } from '../../src/analysis/coach';
import {
  CUE_MIN_FPS, JITTER_MAX, JITTER_PUNCH, PROMPT_EVERY, QualityGate, REP_MIN_FPS, RESUME_MS,
  type Pause,
} from '../../src/analysis/gate';
import { PlankAnalyzer } from '../../src/analysis/plank';
import { hideJoints } from '../../src/demo/hide';
import { LUNGE_MS, pose, type Motion } from '../../src/demo/synth';
import { createTsKernel } from '../../src/kernel/index';
import { RECORDINGS } from '../../src/replay/demo';
import { noisy, sideOn } from '../../src/replay/lens';
import {
  invents, measureRates, paced, RATE_EXEMPT, RATES, repLimit, staleLimits, thinned,
  type RateTable,
} from '../../src/replay/rates';
import { pauseText } from '../../src/ui/pause';
import { GROUPS, JOINT_GROUPS, missingIn, NEEDS } from '../../src/vision/framing';
import { EXERCISES, LM, type Exercise, type PoseFrame } from '../../src/vision/types';

/** A movement that counts and one that gets corrected, for every exercise. */
const MOVES: Record<Exercise, readonly [good: Motion, bad: Motion]> = {
  armCircles: ['circlesForward', 'circlesBent'],
  pushups: ['pushups', 'pushupsSag'],
  shadowbox: ['shadowbox', 'shadowboxGuardDown'],
  squats: ['squats', 'squatsShallow'],
  lunges: ['lunges', 'lungesLean'],
  jumpingJacks: ['jacks', 'jacksLowArms'],
  plank: ['plank', 'plankSag'],
};

interface Run { coach: Coach; events: CoachEvent[]; added: CoachEvent[] }

/** Plays frames on the camera's path, as the training view does; `added` are the reps and cues. */
function run(times: readonly number[], at: (t: number) => PoseFrame | null,
  coach: Coach, each = (_t: number) => {}): Run {
  const kernel = createTsKernel();
  const events: CoachEvent[] = [];
  coach.begin(times[0]);
  for (const t of times) {
    const raw = at(t);
    events.push(...coach.update(raw && kernel.smooth(raw), t, raw));
    each(t);
  }
  return { coach, events, added: events.filter((e) => ['action', 'fault'].includes(e.type)) };
}
const prompts = (r: Run) => r.events.flatMap((e) => (e.type === 'prompt' ? [e] : []));
const fixed = (ex: Exercise, limits = true) => new Coach(ex, {}, new QualityGate(limits));
const sum = (o: object) => Object.values(o).reduce((a: number, b: number) => a + b, 0);
const totals = (c: Coach, ex: Exercise) => [c.counts(ex).count, sum(c.counts(ex).faults)];

function promptsApart(r: Run) {
  const ts = prompts(r).map((e) => e.t);
  for (let i = 1; i < ts.length; i++) {
    expect(ts[i] - ts[i - 1]).toBeGreaterThanOrEqual(PROMPT_EVERY);
  }
  return ts.length;
}

describe('a key joint out of sight (I007)', () => {
  const [FROM, TO, END] = [6000, 30000, 36000];
  // Only joints the count reads; the others are tested below.
  const cases = EXERCISES.flatMap((ex) => NEEDS[ex].filter(([, , counted]) => counted > 0)
    .flatMap(([group]) => MOVES[ex].map((motion) => ({ ex, group, motion }))));

  it('has at least 20 replay cases', () => expect(cases.length).toBeGreaterThanOrEqual(20));

  it.each(cases)('$ex: $motion without the $group adds nothing and prompts at most every 10 s',
    ({ ex, group, motion }) => {
      const times = thinned(END, 30);
      const move = (t: number) => pose(motion, t, t);
      const inside = (t: number) => t >= FROM && t < TO;
      const open = run(times, move, fixed(ex));
      // The same stretch in full sight does add reps or cues, so the zero below means something.
      expect(open.added.filter((e) => inside(e.t)).length).toBeGreaterThan(0);
      expect(prompts(open)).toEqual([]);

      const seen: number[][] = [];
      const coach = fixed(ex);
      const r = run(times, (t) => hideJoints(move(t), inside(t) ? [group] : []), coach, (t) => {
        if (inside(t + 34) && t + 34 >= FROM) seen.push(totals(coach, ex));
      });
      expect(r.added.filter((e) => inside(e.t))).toEqual([]);
      for (const s of seen) expect(s).toEqual(seen[0]);
      expect(promptsApart(r)).toBe(3);
      for (const p of prompts(r)) {
        expect(p.pause).toMatchObject({ exercise: ex, why: 'unseen', groups: [group] });
      }
      // Back in sight, counting goes on by itself.
      expect(r.added.some((e) => e.t >= TO)).toBe(true);
      expect(coach.paused).toBeNull();
    });

  it('a cue finished while a joint blinks is given once, a little later', () => {
    const times = thinned(8000, 30);
    const move = (t: number) => pose('pushupsSag', t, t);
    const cues = (r: Run) => r.added.filter((e) => e.type === 'fault').length;
    const clean = run(times, move, fixed('pushups'));
    const at = clean.added.filter((e) => e.type === 'fault')[1].t;
    for (const [ms, lost] of [[POSE_GAP - 100, 0], [POSE_GAP + 300, 1]]) {
      const r = run(times, (t) => hideJoints(move(t),
        t >= at - 50 && t < at - 50 + ms ? ['ankles'] : []), fixed('pushups'));
      expect(cues(r)).toBe(cues(clean) - lost);
      expect(sum(r.coach.counts('pushups').faults)).toBe(cues(clean) - lost);
      expect(r.coach.count).toBe(clean.coach.count);
    }
  });

  it('no prompt plays while the caller rests between sets', () => {
    const coach = fixed('squats');
    coach.prompting = false;
    const r = run(thinned(5000, 30), (t) => hideJoints(pose('squats', t, t), ['knees']), coach);
    expect(prompts(r)).toEqual([]);
    expect(coach.paused?.why).toBe('unseen');
  });

  it('nobody in the picture misses everything the exercise needs', () => {
    expect(missingIn([], 'squats')).toEqual(NEEDS.squats.map(([g]) => g));
    const f = pose('squats', 0, 0);
    expect(hideJoints(f, [])).toBe(f);
    expect(hideJoints(null, ['knees'])).toBeNull();
    expect(missingIn(hideJoints(f, ['tail'])!.world, 'squats')).toEqual([]);
  });
});

/** What the analysers counted themselves, before the gate took anything off. */
function ungated(c: Coach, ex: Exercise): number {
  if (ex === 'armCircles') {
    const { forward, backward } = c.armCircles.snapshot();
    return forward + backward;
  }
  if (ex === 'shadowbox') return c.shadowbox.snapshot().punches;
  return ex === 'plank' ? Math.floor(c.plank.snapshot().heldMs / 1000) : c[ex].snapshot().reps;
}
/** A gate that lets everything through: the coach as it was before there was one. */
const noGate = () => Object.assign(new QualityGate(false), {
  update: () => Object.fromEntries(EXERCISES.map((ex) =>
    [ex, { reps: 'open', cues: 'open', extra: 'open' }])),
}) as unknown as QualityGate;

/** The pose with single joints unseen. */
const without = (f: PoseFrame, joints: readonly number[]): PoseFrame => {
  const cover = (ls: PoseFrame['world']) =>
    ls.map((l, i) => (joints.includes(i) ? { ...l, visibility: 0.3 } : l));
  return { ...f, world: cover(f.world), image: cover(f.image) };
};

describe('counting goes on where the count is right', () => {
  it.each(EXERCISES)('%s: NEEDS names the joints its analyser reads to count, and no others',
    (ex) => {
      const count = (joints: readonly number[]) => run(thinned(12000, 30),
        (t) => without(pose(MOVES[ex][0], t, t)!, joints), new Coach(ex, {}, noGate())).coach.count;
      const full = count([]);
      expect(full).toBeGreaterThan(0);
      for (const g of GROUPS.filter((x) => x !== 'head')) {
        const counted = NEEDS[ex].find(([x]) => x === g)?.[2] ?? 0;
        // All of a group hidden, then one side of it.
        const [both, one] = [JOINT_GROUPS[g], JOINT_GROUPS[g].slice(1)].map(count);
        expect(both > 0, `${ex} without ${g}`).toBe(counted === 0);
        expect(one > 0, `${ex} with one of ${g}`).toBe(counted < 2);
      }
    });

  it('push-ups with the feet out of the picture count in full; only the body line is not judged',
    () => {
      for (const motion of ['pushups', 'pushupsSag', 'pushupsShallow'] as const) {
        const at = (hide: string[]) => run(thinned(24000, 30),
          (t) => hideJoints(pose(motion, t, t), hide), fixed('pushups'));
        const [seen, hidden] = [at([]), at(['ankles'])];
        expect(hidden.coach.count).toBe(seen.coach.count);
        const cues = hidden.coach.counts('pushups').faults;
        expect(cues).toMatchObject({ hipsSag: 0, hipsPike: 0,
          shallow: seen.coach.counts('pushups').faults.shallow });
        expect(hidden.coach.paused).toMatchObject({ why: 'unjudged', counting: true,
          groups: ['ankles'] });
        expect(prompts(hidden)).toEqual([]);
      }
    });

  it.each(['boxOrthodox', 'boxSouthpaw'] as const)(
    '%s side on with the far shoulder hidden: every punch of the near hand counts', (motion) => {
      for (const near of ['left', 'right'] as const) {
        const turn = (t: number) => {
          const f = sideOn(pose(motion, t, t)!);
          // Seen from the other side: the same body, its depth and its width turned round.
          const back = (ls: PoseFrame['world'], c: number) =>
            ls.map((l) => ({ ...l, x: 2 * c - l.x, z: -l.z }));
          const seen = near === 'left' ? f
            : { ...f, world: back(f.world, 0), image: back(f.image, 0.5) };
          return without(seen, [near === 'left' ? LM.rShoulder : LM.lShoulder]);
        };
        const gated = run(thinned(24000, 30), turn, fixed('shadowbox'));
        const free = run(thinned(24000, 30), turn, new Coach('shadowbox', {}, noGate()));
        console.log(`${motion}, ${near} side near: ${gated.coach.count} of ${free.coach.count}`);
        expect(free.coach.count).toBeGreaterThan(3);
        expect(gated.coach.count).toBe(free.coach.count);
        expect(gated.coach.shadowbox.snapshot().byHand[near]).toBe(free.coach.count);
        expect(gated.coach.paused).toMatchObject({ why: 'unjudged', groups: ['shoulders'] });
        expect(prompts(gated)).toEqual([]);
      }
    });

  it('with 0 to 5 cm of noise, fewer than 2 % of the reps of every run that was right are held',
    { timeout: 120_000 }, () => {
      for (const ex of EXERCISES) {
        let [runs, right, all, held, worst] = [0, 0, 0, 0, 0];
        for (const fps of [15, 30]) {
          const at = (cm: number, seed: number, coach: Coach) => {
            const add = noisy({ cm, lasts: 0 }, seed);
            return run(thinned(24000, fps), (t) => add(pose(MOVES[ex][0], t, t)!), coach).coach;
          };
          const truth = at(0, 1, new Coach(ex, {}, noGate())).count;
          for (const cm of [0, 1, 2, 3, 4, 5]) {
            for (const seed of [37, 74, 111, 148, 185]) {
              runs++;
              const free = at(cm, seed, new Coach(ex, {}, noGate())).count;
              // A plank's second may fall on either side of the end.
              if (Math.abs(free - truth) > (ex === 'plank' ? 1 : 0)) continue;
              const lost = free - at(cm, seed, fixed(ex)).count;
              right++;
              all += free;
              held += lost;
              worst = Math.max(worst, lost / free);
            }
          }
        }
        console.log(`${ex}: right without the gate in ${right} of ${runs} runs, the gate held `
          + `${held} of ${all} reps, at most ${(100 * worst).toFixed(1)} % of one run`);
        expect(right).toBeGreaterThan(runs / 4);
        expect(worst, ex).toBeLessThan(0.02);
      }
    });
});

describe('clean input', () => {
  it('the gate holds back fewer than 2 % of the true reps', () => {
    let all = 0;
    let held = 0;
    for (const programme of Object.values(RECORDINGS)) {
      for (const pace of [0.5, 1, 1.5]) {
        for (const fps of [15, 30]) {
          const p = paced(programme, pace);
          const c = new Coach();
          // The plank is gated by its frames, so one without a gate watches the same poses.
          const plank = new PlankAnalyzer();
          const kernel = createTsKernel();
          for (const t of thinned(p.end, fps)) {
            const raw = p.at(t);
            const f = raw && kernel.smooth(raw);
            c.update(f, t, raw);
            plank.update(f);
          }
          for (const ex of EXERCISES) {
            const own = ex === 'plank' ? Math.floor(plank.snapshot().heldMs / 1000)
              : ungated(c, ex);
            all += own;
            held += own - c.counts(ex).count;
          }
        }
      }
    }
    console.log(`quality gate: ${held} of ${all} true reps held back on clean traces`);
    expect(all).toBeGreaterThan(300);
    expect(held / all).toBeLessThan(0.02);
  });
});

describe('a slow camera', () => {
  it.each(EXERCISES.flatMap((ex) => MOVES[ex].map((motion) => ({ ex, motion }))))(
    '$ex: $motion adds no rep below the rep limit and no cue below the cue limit',
    ({ ex, motion }) => {
      for (const fps of RATES.filter((r) => r < CUE_MIN_FPS[ex])) {
        const r = run(thinned(30000, fps), (t) => pose(motion, t, t), fixed(ex));
        expect(sum(r.coach.counts(ex).faults), `${fps} fps`).toBe(0);
        expect(r.added.filter((e) => e.type === 'fault')).toEqual([]);
        promptsApart(r);
        if (fps >= REP_MIN_FPS[ex]) {
          expect(r.coach.paused).toMatchObject({ why: 'fewer', groups: [] });
          expect(prompts(r)).toEqual([]);
          continue;
        }
        expect(r.added, `${fps} fps`).toEqual([]);
        expect(r.coach.count).toBe(0);
        expect(r.coach.paused).toMatchObject({ exercise: ex, why: 'slow' });
      }
    });

  it('punches still count between the two limits', () => {
    const r = run(thinned(20000, 12), (t) => pose('shadowbox', t, t), fixed('shadowbox'));
    expect(r.coach.count).toBeGreaterThan(10);
  });

  it('in automatic mode it names the exercise it cannot count, and opens no session', () => {
    const coach = new Coach();
    const why = new Set<string>();
    const r = run(thinned(20000, 3), (t) => pose('lunges', t, t), coach,
      () => why.add(`${coach.paused?.exercise} ${coach.paused?.why}`));
    expect([...why]).toContain('lunges slow');
    expect(r.events.some((e) => e.type === 'start')).toBe(false);
    expect(promptsApart(r)).toBeGreaterThan(0);
  });

  it('a rep under way when the rate recovers counts exactly once, wherever it recovers', () => {
    const end = 6 * LUNGE_MS;
    for (let back = LUNGE_MS; back < 2 * LUNGE_MS; back += 100) {
      const times = [...thinned(end, 3).filter((t) => t < back),
        ...thinned(end + 500, 30).filter((t) => t >= back)];
      const coach = fixed('lunges');
      let good: number | null = null;
      const r = run(times, (t) => pose('lunges', t, t), coach, () => {});
      // The average needs a moment to see the new rate; from there on every rep counts.
      const gate = new QualityGate();
      for (const t of times) {
        if (gate.update(pose('lunges', t, t), t).lunges.reps !== 'shut') good ??= t;
      }
      expect(good! - back).toBeLessThan(700);
      const every = run(times, (t) => pose('lunges', t, t), fixed('lunges', false)).added;
      expect(r.added.map((e) => e.t), `back at ${back}`)
        .toEqual(every.filter((e) => e.t >= good!).map((e) => e.t));
      expect(coach.count).toBe(r.added.length);
    }
  });

  it('neither one slow frame nor a rate near the limit makes counting flicker', () => {
    const flips = (times: number[]) => {
      const gate = new QualityGate();
      const flows = times.map((t) => gate.update(pose('lunges', t, t), t).lunges.reps).slice(1);
      return flows.filter((f, i) => i > 0 && (f === 'open') !== (flows[i - 1] === 'open')).length;
    };
    const steady = Array.from({ length: 150 }, (_, i) => i * 200);
    expect(flips(steady.map((t) => (t > 15000 ? t + 400 : t)))).toBe(0);
    // Intervals that wander around 250 ms (4 a second, the lunges' limit) for 120 s: counting
    // opens at most once in RESUME_MS, and so changes far less often than the rate crosses it.
    let t = 0;
    let x = 1;
    const near = Array.from({ length: 480 }, () => {
      x = (x * 16807) % 2147483647;
      return (t += 200 + (100 * x) / 2147483647);
    });
    expect(flips(near)).toBeLessThan((2 * t) / RESUME_MS / 4);
  });

  it('a break is no slow rate, and a new clock starts afresh', () => {
    const gate = new QualityGate();
    const reps = (t: number) => gate.update(pose('squats', t, t), t).squats.reps;
    expect([0, 33, 66].map(reps)).toEqual(['shut', 'open', 'open']);
    expect([60000, 60033].map(reps)).toEqual(['shut', 'open']);
    expect([5, 38].map(reps)).toEqual(['shut', 'open']);
  });
});

describe('the rate limits follow from the corpus', () => {
  let table: RateTable;

  it('nothing is invented at or above a rep limit, and something just below it', {
    timeout: 120_000,
  }, () => {
    table = measureRates();
    expect(staleLimits(table, REP_MIN_FPS, CUE_MIN_FPS)).toEqual([]);
    for (const ex of EXERCISES.filter((e) => !RATE_EXEMPT[e])) {
      const i = (RATES as readonly number[]).indexOf(REP_MIN_FPS[ex]);
      for (const fps of RATES.slice(i)) expect(invents(table, ex, fps), `${ex} ${fps}`).toBe(false);
      if (i > 0) expect(invents(table, ex, RATES[i - 1]), `${ex} ${RATES[i - 1]}`).toBe(true);
      else expect(RATES.some((fps) => invents(table, ex, fps)), ex).toBe(false);
      expect(REP_MIN_FPS[ex]).toBe(repLimit(table, ex));
    }
    // Listed in every run: an exemption is a decision still to be made.
    for (const [ex, why] of Object.entries(RATE_EXEMPT)) {
      console.log(`rate limits: ${ex} exempt, the rule gives ${repLimit(table, ex as Exercise)} `
        + `fps: ${why}`);
    }
  });

  it('refuses a limit that invents, is too strict, invents cues, was not measured or is exempt '
    + 'for nothing', () => {
    const stale = (reps: object, cues: object, exempt = RATE_EXEMPT) => staleLimits(table,
      { ...REP_MIN_FPS, ...reps }, { ...CUE_MIN_FPS, ...cues }, exempt);
    expect(stale({ lunges: 3 }, {})).toEqual(['lunges: 3 fps invents counts, at or above the rep '
      + 'limit']);
    expect(stale({ lunges: 5 }, {}))
      .toEqual(['lunges: 4 fps invents nothing, so the rep limit is too strict']);
    expect(stale({ squats: 2 }, {}))
      .toEqual(['squats: 1.5 fps invents nothing, so the rep limit is too strict']);
    expect(stale({}, { shadowbox: 12 })[0]).toMatch(/^shadowbox: \d+ false cues at 12 fps/);
    expect(stale({ lunges: 10 }, {})).toEqual(['lunges: 8 fps invents nothing, so the rep limit '
      + 'is too strict', 'lunges: corrected at a rate it is not counted at']);
    expect(stale({ lunges: 9 }, {})).toEqual(['lunges: 9 fps is not a measured rate']);
    expect(stale({}, {}, {})).toEqual(['armCircles: 3 fps invents counts, at or above the rep '
      + 'limit', 'armCircles: 5 fps invents counts, at or above the rep limit',
    'armCircles: 1 fps invents nothing, so the rep limit is too strict',
    'armCircles: 1 false cues at 3 fps, over the cue limit']);
    expect(stale({ armCircles: 6 }, { armCircles: 6 }))
      .toEqual(['armCircles: exempt, but its limits follow the rule']);
    // Where no rate invents anything, the lowest measured rate is the limit.
    expect(repLimit(table, 'squats')).toBe(RATES[0]);
    const always = { ...table, normal: new Map([...table.normal].map(([fps, row]) =>
      [fps, { ...row, squats: { ...row.squats, added: 1 } }])) };
    expect(repLimit(always, 'squats')).toBe(Infinity);
  });
});

describe('jumping joints', () => {
  const shaken = (ex: Exercise, cm: number, fps = 30) => {
    const add = noisy({ cm, lasts: 0 }, 1);
    return run(thinned(20000, fps), (t) => add(pose(MOVES[ex][0], t, t)!), fixed(ex));
  };

  it('stop punches where the analyser invents them', () => {
    const free = run(thinned(20000, 30), (() => {
      const add = noisy({ cm: 12, lasts: 0 }, 1);
      return (t: number) => add(pose('shadowbox', t, t)!);
    })(), new Coach('shadowbox', {}, noGate())).coach.count;
    const clean = shaken('shadowbox', 0).coach.count;
    expect(free).toBeGreaterThan(2 * clean);
    for (const fps of [15, 30]) {
      const r = shaken('shadowbox', 12, fps);
      expect(r.coach.paused).toMatchObject({ why: 'jumpy', counting: false });
      expect(r.coach.paused!.groups).toContain('wrists');
      expect(r.added.filter((e) => e.t > 4000)).toEqual([]);
      expect(promptsApart(r)).toBe(2);
    }
  });

  it.each(EXERCISES.filter((ex) => ex !== 'shadowbox'))(
    '%s: jitter stops the cues and holds back no rep', (ex) => {
      const r = shaken(ex, 8);
      expect(r.coach.paused).toMatchObject({ why: 'unsteady', counting: true });
      expect(r.coach.count).toBe(ungated(r.coach, ex));
      expect(r.added.filter((e) => e.type === 'fault' && e.t > 4000)).toEqual([]);
      expect(prompts(r)).toEqual([]);
    });

  it('leave 2 cm of noise alone', () => {
    for (const ex of EXERCISES) expect(shaken(ex, 2).coach.paused, ex).toBeNull();
    expect(JITTER_MAX).toBeLessThan(JITTER_PUNCH);
  });
});

describe('what the person is told', () => {
  const text = (why: Pause['why'], groups: Pause['groups'], exercise: Exercise = 'armCircles') =>
    pauseText({ exercise, why, groups, counting: false, fps: 1.2 });

  it('names the joints, the light or the rate, and what to do', () => {
    expect(text('unseen', ['knees', 'ankles'])).toBe('Počítání stojí: nevidím dost dobře kolena, '
      + 'kotníky. Ustup dál nebo otoč kameru.');
    expect(text('unseen', ['shoulders', 'wrists'])).toContain('Postav se do záběru');
    expect(text('jumpy', ['wrists'])).toContain('přeskakují (zápěstí). Přidej světlo');
    expect(text('slow', [])).toContain('kamera stíhá 1,2 snímků za sekundu, potřeba je aspoň 1,5');
    expect(text('unsteady', ['wrists'])).toContain('Počítám dál, ale body těla přeskakují');
    expect(text('unjudged', ['ankles'], 'pushups')).toBe('Počítám dál. Nevidím ale dost dobře '
      + 'kotníky, takže neohlídám „Propadlá záda“ a „Zadek dolů“.');
    expect(text('unjudged', ['shoulders'], 'shadowbox')).toContain('neohlídám „Kryt nahoru“');
    expect(text('fewer', [])).toBe('Kamera je pomalá (1,2 snímků za sekundu), takže může chybět '
      + 'část opakování. Chyby v technice teď neopravuju.');
  });
});
