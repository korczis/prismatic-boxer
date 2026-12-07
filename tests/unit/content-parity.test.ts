import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PushupAnalyzer } from '../../src/analysis/pushups';
import { corpus, outcome, type Outcome } from './pushup-corpus';

// The golden outcomes were written by the push-up analyser as it stood before its definition
// moved to content/ (ADR 0012): the TypeScript table and state machine of
// src/analysis/pushups.ts at a22252e. The test holds every later analyser to them, frame by
// frame (the digest and the gauge sums cover every frame). BOXER_GOLDEN=write rewrites
// the file, which is only right when a change of behaviour is intended and reviewed.
const GOLDEN = 'tests/fixtures/content/pushups.golden.json';

/** Equal angles (or sums of 30 of them) on any processor: within a thousandth of a degree. */
const near = (a: number, b: number, what: string) =>
  expect(Math.abs(a - b), what).toBeLessThan(1e-3);

describe('push-ups from content/ (ADR 0012)', () => {
  const runs = Object.entries(corpus()).map(([name, fs]) =>
    [name, outcome(new PushupAnalyzer(), fs)] as const);

  it('says on every frame of every trace what the TypeScript table said', () => {
    const now: Record<string, Outcome> = Object.fromEntries(runs);
    if (process.env.BOXER_GOLDEN === 'write') {
      writeFileSync(GOLDEN, `${JSON.stringify(now, null, 2)}\n`);
    }
    expect(existsSync(GOLDEN), `${GOLDEN} is missing`).toBe(true);
    const golden = JSON.parse(readFileSync(GOLDEN, 'utf8')) as Record<string, Outcome>;
    expect(Object.keys(now).sort()).toEqual(Object.keys(golden).sort());
    for (const [name, o] of Object.entries(golden)) {
      expect(now[name].events, name).toEqual(o.events);
      const { elbowAngle, bodyLine, ...counts } = o.final;
      expect(now[name].final, name).toMatchObject(counts);
      near(now[name].final.elbowAngle ?? -1, elbowAngle ?? -1, name);
      near(now[name].final.bodyLine ?? -1, bodyLine ?? -1, name);
      expect(now[name].digest, name).toBe(o.digest);
      expect(now[name].gauges.length, name).toBe(o.gauges.length);
      o.gauges.forEach((g, w) => g.forEach((v, k) =>
        near(now[name].gauges[w][k], v, `${name}, window ${w}, gauge ${k}`)));
    }
  });

  it('reaches every outcome the machine has: reps, partials and both body-line faults', () => {
    const total = (k: 'reps' | 'partials') => runs.reduce((s, [, o]) => s + o.final[k], 0);
    const faults = runs.map(([, o]) => o.final.faults);
    expect(total('reps')).toBeGreaterThan(0);
    expect(total('partials')).toBeGreaterThan(0);
    expect(faults.some((f) => f.hipsSag > 0)).toBe(true);
    expect(faults.some((f) => f.hipsPike > 0)).toBe(true);
  });
});
