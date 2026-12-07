import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  EXAMPLE, EXAMPLE_CAMERA, exampleOption, exampleRegion, exampleSeries, exampleSvg, motionsRegion,
  OBSERVER_DOCS, observerRegion, paramText,
  // @ts-expect-error -- plain ESM helpers of the README generator, no type declarations
} from '../../scripts/readme/athlete.mjs';
import * as engine from '../../src/athlete';
import { MOTIONS, OBSERVER_DEFAULTS } from '../../src/athlete';
import * as synthetic from '../../src/replay/synthetic';
import { LM } from '../../src/vision/types';

const mods = { ...engine, ...synthetic, LM };
const source = () => JSON.parse(readFileSync(EXAMPLE, 'utf8'));

describe('the engine page, docs/athlete.md', () => {
  it('writes a parameter with its values or range, the default in bold', () => {
    expect(paramText('hand', { kind: 'enum', values: ['lead', 'rear'], default: 'rear', doc: '' }))
      .toBe('`hand` lead / **rear**');
    expect(paramText('ms', { kind: 'number', min: 100, max: 900, default: 300, doc: '' }))
      .toBe('`ms` **300** (100–900)');
  });

  it('lists every motion of the registry, sorted, a motion without parameters marked', () => {
    const lines = motionsRegion(MOTIONS).split('\n').slice(2);
    expect(lines).toHaveLength(Object.keys(MOTIONS).length);
    expect(lines[0]).toMatch(/^\| `body\/absent` \| body \|/);
    expect(lines.find((l: string) => l.includes('`boxing/jab`'))).toContain('`hand` **lead**');
    const bare = motionsRegion({ x: { id: 'x/y', kind: 'body', params: {}, doc: 'a | b' } });
    expect(bare.split('\n')[2]).toBe('| `x/y` | body | — | a \\| b |');
  });

  it('describes every observer setting, and refuses one nobody described', () => {
    const rows = observerRegion(OBSERVER_DEFAULTS).split('\n').slice(2);
    expect(rows).toHaveLength(Object.keys(OBSERVER_DEFAULTS).length);
    expect(Object.keys(OBSERVER_DOCS).sort()).toEqual(Object.keys(OBSERVER_DEFAULTS).sort());
    expect(rows[1]).toBe('| `jitter` | `0.004` | standard noise on every world coordinate (m) |');
    expect(() => observerRegion({ lens: 1 })).toThrow(/describe the observer setting lens/);
  });

  it('draws the example: the truth, the camera with its losses, each action judged', () => {
    const d = exampleSeries(mods, source());
    expect(d).toMatchObject({ id: 'southpaw-combination', stance: 'southpaw', lead: 'right',
      camera: EXAMPLE_CAMERA, fps: 30 });
    const total = d.comparison.frames.total;
    expect(d.series.truth.lead).toHaveLength(total);
    expect(d.series.seen.rear).toHaveLength(total);
    // Lost frames are gaps in what the camera reported, never in the truth.
    const gaps = d.series.seen.lead.filter((p: [number, number | null]) => p[1] === null).length;
    expect(gaps).toBe(d.comparison.frames.dropped);
    expect(d.series.truth.lead.every((p: [number, number]) => p[1] !== null)).toBe(true);
    // A jab reaches full extension in the truth.
    const reach = d.series.truth.lead.map((p: [number, number]) => p[1]);
    expect(Math.max(...reach)).toBeGreaterThan(0.95);
    expect(d.actions).toHaveLength(9);
    expect(d.actions[0]).toMatchObject({ t: 1.65, action: 'jab', role: 'lead' });
    expect(d.actions.map((a: { verdict: string }) => a.verdict))
      .toEqual(d.comparison.generated.map((a: engine.TruthAction) => {
        const m = d.comparison.matched.find((x: { truth: unknown }) => x.truth === a);
        return m ? 'recognised' : 'missed';
      }));
  });

  it('marks an action the coach took for another one as confused', () => {
    const real = synthetic.compareScenario;
    const confused = { ...mods, compareScenario: (...args: Parameters<typeof real>) => {
      const c = real(...args);
      return { ...c, matched: c.matched.map((m) => ({ ...m, agrees: false })) };
    } };
    const d = exampleSeries(confused, source());
    expect(d.actions.some((a: { verdict: string }) => a.verdict === 'confused')).toBe(true);
    const option = exampleOption(d);
    expect(option.title.subtext).toMatch(/0 recognised, \d+ confused, \d+ missed/);
  });

  it('renders the figure and the table from the same comparison', () => {
    const d = exampleSeries(mods, source());
    const option = exampleOption(d);
    expect(option.series.map((s: { name: string }) => s.name)).toEqual([
      'Lead hand, truth', 'Lead hand, camera', 'Rear hand, truth', 'Rear hand, camera',
    ]);
    expect(option.series[0].markPoint.data).toHaveLength(
      d.actions.filter((a: { role: string }) => a.role === 'lead').length);
    const { dropped, total } = d.comparison.frames;
    expect(option.title.subtext).toContain(`${dropped} of ${total} frames lost`);
    expect(exampleSvg(d)).toMatch(/^<svg/);
    const region = exampleRegion(d);
    expect(region).toContain(`Scenario hash \`${d.hash}\``);
    expect(region.split('\n').slice(2, 11)).toHaveLength(9);
    expect(region).toContain('| 1.65 s | jab | lead |');
  });
});
