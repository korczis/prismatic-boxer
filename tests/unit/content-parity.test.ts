import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ArmCircleAnalyzer } from '../../src/analysis/armCircles';
import { JumpingJackAnalyzer } from '../../src/analysis/jumpingJacks';
import { LungeAnalyzer } from '../../src/analysis/lunges';
import { PlankAnalyzer } from '../../src/analysis/plank';
import { PushupAnalyzer } from '../../src/analysis/pushups';
import { SquatAnalyzer } from '../../src/analysis/squats';
import type { PoseFrame } from '../../src/vision/types';
import {
  armCircleCorpus, corpus, jackCorpus, lungeCorpus, matrix, outcome, plankCorpus, PUSHUP_GAUGES,
  RATES, squatCorpus, type CorpusAnalyser, type Outcome,
} from './content-corpus';

// The golden outcomes of each definition were written by its TypeScript analyser as it stood
// before the definition moved to content/ (ADR 0012): push-ups at 3c2ea1b, with the forearm rule
// of the plank (I037); squats at the commit that wrote tests/fixtures/content/squats*.json
// (I042); arm circles, jumping jacks, lunges and the plank at the commits that wrote
// tests/fixtures/content/<id>*.json (I043, I045, I044, I046). The test holds every later analyser
// to them, frame by frame (the digest and the gauge sums cover every frame). BOXER_GOLDEN=write
// rewrites every file, BOXER_GOLDEN=write:<id> those of one definition, which is only right when
// a change of behaviour is intended and reviewed.

/** Equal angles (or sums of 30 of them) on any processor: within a thousandth of a degree. */
const near = (a: number, b: number, what: string) =>
  expect(Math.abs(a - b), what).toBeLessThan(1e-3);

interface Definition {
  id: string;
  make: () => CorpusAnalyser;
  corpus: () => Record<string, Array<PoseFrame | null>>;
  gauges: readonly string[];
  /** The counts the machine keeps, each reached somewhere in the corpus. */
  counts: readonly string[];
  /** Every fault the machine can name, each reached somewhere in the corpus. */
  faults: readonly string[];
}

const REPS = ['reps', 'partials'] as const;

/** A lunge analyser whose two knee angles are gauges of their own, as the script shows them. */
const kneesFlat = (a: LungeAnalyzer): CorpusAnalyser => ({
  update: (f) => a.update(f),
  snapshot: () => {
    const { kneeAngles, ...rest } = a.snapshot();
    return { ...rest, kneeLeft: kneeAngles.left, kneeRight: kneeAngles.right };
  },
});

const DEFINITIONS: readonly Definition[] = [
  { id: 'pushups', make: () => new PushupAnalyzer(), corpus, gauges: PUSHUP_GAUGES,
    counts: REPS, faults: ['hipsSag', 'hipsPike'] },
  { id: 'squats', make: () => new SquatAnalyzer(), corpus: squatCorpus, gauges: ['kneeAngle'],
    counts: REPS, faults: ['shallowSquat'] },
  { id: 'armCircles', make: () => new ArmCircleAnalyzer(), corpus: armCircleCorpus,
    gauges: ['speed'], counts: ['forward', 'backward'], faults: ['bentArms', 'smallCircles'] },
  { id: 'jumpingJacks', make: () => new JumpingJackAnalyzer(), corpus: jackCorpus,
    gauges: ['arms', 'feet'], counts: REPS, faults: ['armsLow', 'feetNarrow'] },
  { id: 'lunges', make: () => kneesFlat(new LungeAnalyzer()), corpus: lungeCorpus,
    gauges: ['kneeLeft', 'kneeRight'], counts: ['reps', 'partials', 'left', 'right'],
    faults: ['lungeShallow', 'kneeForward', 'kneeValgus', 'torsoLean'] },
  { id: 'plank', make: () => new PlankAnalyzer(), corpus: plankCorpus, gauges: ['bodyLine'],
    counts: ['heldMs'], faults: ['plankSag', 'plankPike'] },
];

const writes = (id: string) => ['write', `write:${id}`].includes(process.env.BOXER_GOLDEN ?? '');

for (const d of DEFINITIONS) {
  describe(`${d.id} from content/ (ADR 0012)`, () => {
    const GOLDEN = `tests/fixtures/content/${d.id}.golden.json`;
    /** One line per trace, programme and motion at every frame rate. */
    const RATES_GOLDEN = `tests/fixtures/content/${d.id}-rates.golden.json`;
    /** Run once, by the first test that asks: a filtered run of one definition runs no other. */
    let memo: Array<readonly [string, Outcome]> | null = null;
    const runs = () => memo ??= Object.entries(d.corpus()).map(([name, fs]) =>
      [name, outcome(d.make(), fs, d.gauges)] as const);

    it('says on every frame of every trace what the TypeScript table said', () => {
      const now: Record<string, Outcome> = Object.fromEntries(runs());
      if (writes(d.id)) writeFileSync(GOLDEN, `${JSON.stringify(now, null, 2)}\n`);
      expect(existsSync(GOLDEN), `${GOLDEN} is missing`).toBe(true);
      const golden = JSON.parse(readFileSync(GOLDEN, 'utf8')) as Record<string, Outcome>;
      expect(Object.keys(now).sort()).toEqual(Object.keys(golden).sort());
      for (const [name, o] of Object.entries(golden)) {
        expect(now[name].events, name).toEqual(o.events);
        const counts: Record<string, unknown> = { ...o.final };
        const final = now[name].final as unknown as Record<string, unknown>;
        for (const g of d.gauges) {
          near(Number(final[g] ?? -1), Number(counts[g] ?? -1), name);
          delete counts[g];
        }
        expect(now[name].final, name).toMatchObject(counts);
        expect(now[name].digest, name).toBe(o.digest);
        expect(now[name].gauges.length, name).toBe(o.gauges.length);
        o.gauges.forEach((g, w) => g.forEach((v, k) =>
          near(now[name].gauges[w][k], v, `${name}, window ${w}, gauge ${k}`)));
      }
    });

    it(`says the same at ${RATES.join(', ')} fps on every trace, programme and motion`, () => {
      const now = Object.fromEntries([...matrix()].map(([name, fs]) => {
        const { frames, digest, final, gauges } = outcome(d.make(), fs, d.gauges);
        const sum = (k: number) => Number(gauges.reduce((s, g) => s + g[k], 0).toFixed(3));
        return [name, [frames, digest.slice(0, 16), ...d.counts.map((k) => final[k] as number),
          ...Object.values(final.faults as object), ...d.gauges.map((_, k) => sum(k))]];
      })) as Record<string, Array<number | string>>;
      if (writes(d.id)) {
        writeFileSync(RATES_GOLDEN, `{\n${Object.entries(now).map(([k, v]) =>
          `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n')}\n}\n`);
      }
      const golden = JSON.parse(readFileSync(RATES_GOLDEN, 'utf8')) as typeof now;
      expect(Object.keys(now)).toEqual(Object.keys(golden));
      const sums = d.gauges.map((_, k) => k - d.gauges.length);
      for (const [name, want] of Object.entries(golden)) {
        expect(now[name].slice(0, -d.gauges.length), name)
          .toEqual(want.slice(0, -d.gauges.length));
        // Angles summed over the run: the last bits differ between processors.
        for (const k of sums) {
          expect(Math.abs(Number(now[name].at(k)) - Number(want.at(k))), name).toBeLessThan(0.02);
        }
      }
    }, 120_000);

    it(`reaches every outcome the machine has: ${[...d.counts, ...d.faults].join(', ')}`, () => {
      for (const k of d.counts) {
        expect(runs().some(([, o]) => Number(o.final[k]) > 0), k).toBe(true);
      }
      for (const f of d.faults) {
        const faults = (o: Outcome) => o.final.faults as Record<string, number>;
        expect(runs().some(([, o]) => faults(o)[f] > 0), f).toBe(true);
      }
    });
  });
}
