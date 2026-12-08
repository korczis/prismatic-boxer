import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PUSHUP_DOWN } from '../../src/analysis/pushups';
import {
  FAULT_GUIDES, faultsOf, formatThreshold, GUIDES, needsOf, pieces, quoted, shotFrame,
  shotFraming, SOURCES, THRESHOLDS, validateGuides, type FaultGuide,
} from '../../src/guides/catalogue';
import { FAULT_TEXT } from '../../src/ui/labels';
import { NEEDS } from '../../src/vision/framing';
import { EXERCISES, LM } from '../../src/vision/types';

describe('the guides', () => {
  it('match the code: every exercise, every fault the analysers report, every number', () => {
    expect(validateGuides()).toEqual([]);
    expect(faultsOf('pushups')).toEqual(['shallow', 'hipsSag', 'hipsPike']);
    expect(faultsOf('armCircles')).toEqual(['bentArms', 'smallCircles']);
    expect(faultsOf('shadowbox')).toEqual(['guardDown', 'bentPunch']);
    // Every fault has the words the app says and a guide that explains them.
    for (const f of EXERCISES.flatMap(faultsOf)) {
      expect(FAULT_TEXT[f]).toBeTruthy();
      expect(FAULT_GUIDES[f].fix).toBeTruthy();
    }
  });

  it('refuse a guide naming an unknown fault, exercise, threshold or joint', () => {
    const faults: Record<string, FaultGuide> = {
      ...FAULT_GUIDES,
      kneesIn: { why: 'x', fix: 'y', joints: ['lKnee'] },
      bentPunch: { ...FAULT_GUIDES.bentPunch, why: 'under {NO_SUCH}', joints: ['elbow' as never] },
    };
    const { smallCircles: _gone, ...missing } = faults;
    expect(validateGuides(GUIDES, missing).sort()).toEqual([
      'bentPunch: unknown joint elbow',
      'bentPunch: unknown threshold NO_SUCH',
      'guide of unknown fault kneesIn',
      'no guide for fault smallCircles',
    ]);
    const guides = {
      ...GUIDES,
      burpees: { ...GUIDES.pushups, exercise: 'burpees' as never },
      shadowbox: { ...GUIDES.shadowbox, form: ['{TYPO}'] },
    };
    const { armCircles: _a, ...rest } = guides;
    expect(validateGuides(rest, FAULT_GUIDES).sort()).toEqual([
      'guide of unknown exercise burpees',
      'no guide for armCircles',
      'shadowbox: unknown threshold TYPO',
    ]);
  });

  it('quote thresholds from the constants, in Czech, linked to the defining line', () => {
    expect(formatThreshold('PUSHUP_DOWN')).toBe(`${PUSHUP_DOWN}°`);
    expect(formatThreshold('CIRCLE_RADIUS')).toBe('60 %');
    expect(formatThreshold('GUARD_GRACE')).toBe('1,5 s');
    expect(formatThreshold('SWING')).toBe('0,25 m');
    expect(formatThreshold('CIRCLING_SPEED')).toBe('0,32 otáčky za sekundu');
    expect(() => formatThreshold('NOPE')).toThrow('unknown threshold NOPE');
    expect(quoted('a {PUSHUP_UP} b {PUSHUP_DOWN}')).toEqual(['PUSHUP_UP', 'PUSHUP_DOWN']);
    expect(pieces('pod {PUSHUP_DOWN}.')).toEqual([
      { text: 'pod ' }, { name: 'PUSHUP_DOWN', value: `${PUSHUP_DOWN}°` }, { text: '.' },
    ]);
    expect(pieces('{PUSHUP_DOWN}')).toEqual([{ name: 'PUSHUP_DOWN', value: `${PUSHUP_DOWN}°` }]);
    for (const name of Object.keys(THRESHOLDS)) {
      const { path, line } = SOURCES[name];
      const text = readFileSync(path, 'utf8').split('\n')[line - 1];
      expect(text).toMatch(path.startsWith('content/') ? /^  "value": /
        : new RegExp(`^export const ${name} = `));
      if (path.startsWith('content/')) expect(path).toBe(`content/thresholds/${name}.json`);
    }
  });

  it('name the joints the framing needs, and frame their camera pictures as captioned', () => {
    for (const ex of EXERCISES) expect(needsOf(ex)).toEqual(NEEDS[ex].map(([g]) => g));
    for (const f of Object.values(FAULT_GUIDES)) for (const j of f.joints) expect(LM[j]).toBeDefined();
    const [desk, close] = GUIDES.armCircles.shots;
    expect(shotFraming(desk).advice).toBe('ok');
    expect(shotFraming(close).advice).toBe('back');
    expect(shotFraming(GUIDES.pushups.shots[0])).toMatchObject({ advice: 'ok', lying: true });
    expect(shotFraming(GUIDES.shadowbox.shots[0]).advice).toBe('ok');
    // At a desk the table hides the hips: the pose model reports them unseen.
    expect(shotFrame(desk).image[LM.lHip].visibility).toBeLessThan(0.5);
  });
});
