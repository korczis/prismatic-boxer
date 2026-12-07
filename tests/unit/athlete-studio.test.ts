// The laboratory's scenario panel as pure functions (src/landing/studio.ts): the address it
// keeps, the scenario it builds, and what it shows at a time. The browser half is
// tests/e2e/athlete-lab.spec.ts.
import { describe, expect, it } from 'vitest';
import { compile, defineScenario, jab, motion, MOTIONS } from '../../src/athlete';
import {
  decodeScenario, encodeScenario, PRESETS, readStudio, runStudio, STUDIO_DEFAULTS, studioFrame,
  studioScenario, writeStudio,
} from '../../src/landing/studio';
import { studioPanel } from '../../src/landing/render';
import { STORY } from '../../src/landing/story';
import { RECOGNISED_AS } from '../../src/replay/synthetic';

describe('the scenario panel', () => {
  it('reads its parameters from the address, refusing what is not one', () => {
    expect(readStudio('')).toEqual(STUDIO_DEFAULTS);
    expect(readStudio('?preset=body&stance=southpaw&reps=7&tempo=1.5&seed=12&jitter=2.5'
      + '&occlude=rearWrist&dropout=30')).toEqual({ preset: 'body', stance: 'southpaw', reps: 7,
      speed: 1.5, seed: 12, noise: 2.5, occlude: 'rearWrist', dropout: 30 });
    expect(readStudio('?preset=kick&stance=crab&reps=11&tempo=3&seed=-1&jitter=0.3'
      + '&occlude=foot&dropout=51')).toEqual(STUDIO_DEFAULTS);
    expect(readStudio('?reps=2.5&seed=x&jitter=9')).toEqual(STUDIO_DEFAULTS);
  });

  it('writes them beside the other parameters, and an imported scenario too', () => {
    const q = writeStudio('?lab=pushups&scenario=old', { ...STUDIO_DEFAULTS, reps: 4 }, null);
    expect(q).toMatch(/^\?lab=pushups&preset=1-2-3&stance=orthodox&reps=4&tempo=1/);
    expect(q).not.toMatch(/scenario=/);
    expect(readStudio(q).reps).toBe(4);
    const s = defineScenario({ motion: jab(), seed: 3 });
    const withCustom = writeStudio('', STUDIO_DEFAULTS, s);
    expect(decodeScenario(new URLSearchParams(withCustom).get('scenario'))).toEqual(s);
  });

  it('carries a scenario through the address and back, refusing anything else', () => {
    const s = studioScenario({ ...STUDIO_DEFAULTS, preset: 'defence', stance: 'southpaw' });
    const text = encodeScenario(s);
    expect(text).toMatch(/^[\w-]+$/);
    expect(decodeScenario(text)).toEqual(s);
    expect(decodeScenario(null)).toBeNull();
    expect(decodeScenario('!!!')).toBeNull();
    expect(decodeScenario(btoa('{"schema":"nope"}'))).toBeNull();
  });

  it('builds a valid scenario of every preset, with the camera it describes', () => {
    for (const p of PRESETS) {
      const s = studioScenario({ ...STUDIO_DEFAULTS, preset: p.id, reps: 2, speed: 2, noise: 1,
        occlude: 'leadWrist', dropout: 20 });
      const c = compile(s);
      expect(c.duration).toBeGreaterThan(1000);
      expect(s.observer.jitter).toBeCloseTo(0.014, 12);
      expect(s.observer.dropout).toBe(0.2);
      expect(s.observer.occlude).toEqual([{ joint: 'leadWrist', visibility: 0.05 }]);
      expect(s.athlete.rest).toBe(p.exercise ? 'stand' : 'guard');
    }
  });

  it('has a Czech word for every action a motion performs and every one the coach names', () => {
    const said = new Set(Object.values(RECOGNISED_AS).flat());
    for (const def of Object.values(MOTIONS)) {
      const ways = Object.entries(def.params).flatMap(([k, s]) => (s.kind === 'enum'
        ? s.values.map((x) => ({ [k]: x })) : []));
      for (const p of [{}, ...ways]) {
        const c = compile(defineScenario({ motion: motion(def.id, p) }));
        for (const a of c.actions) said.add(a.action);
      }
    }
    expect([...said].filter((a) => !STORY.studio.actions[a])).toEqual([]);
  });

  it.each([['lunges', 6, 'lunges'], ['jacks', 3, 'jumpingJacks'], ['plank', 18, 'plank']] as const)(
    'runs the %s preset: %i counted, recognised as the exercise it is', (preset, n, exercise) => {
      const { comparison: c } = runStudio(studioScenario({ ...STUDIO_DEFAULTS, preset }));
      expect(c.generated).toHaveLength(n);
      expect(c.sessions.map((s) => s.exercise)).toEqual([exercise]);
      expect(c.extra).toEqual([]);
    });

  it('shows truth, observation and the coach at a time', () => {
    const r = runStudio(studioScenario({ ...STUDIO_DEFAULTS, stance: 'southpaw' }));
    expect(r.json).toMatch(/"stance": "southpaw"/);
    const f = studioFrame(r, 1150);
    expect(f.doing.map((a) => [a.action, a.hand])).toEqual([['jab', 'right']]);
    expect(f.truth!.world).toHaveLength(33);
    expect(f.observed!.world).toHaveLength(33);
    const end = studioFrame(r, r.compiled.duration + 500);
    expect(end.recognised.length).toBe(r.comparison.recognised.length);
    expect(end.matched + end.missed).toBeLessThanOrEqual(r.comparison.generated.length);
    expect(studioFrame(r, -50).recognised).toEqual([]);
  });

  it('renders every control the browser test drives', () => {
    const html = studioPanel();
    for (const id of ['studio-preset', 'studio-stance-orthodox', 'studio-stance-southpaw',
      'studio-reps', 'studio-speed', 'studio-seed', 'studio-noise', 'studio-occlude',
      'studio-dropout', 'studio-play', 'studio-time', 'studio-reset', 'studio-json',
      'studio-apply', 'studio-download', 'studio-truth', 'studio-observed',
      'studio-recognised']) {
      expect(html).toContain(`data-testid="${id}"`);
    }
  });
});
