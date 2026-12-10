import { describe, expect, it } from 'vitest';
import { Coach } from '../../src/analysis/coach';
import { QualityGate } from '../../src/analysis/gate';
import { pose } from '../../src/demo/synth';
import { FAULT_GUIDES, faultsOf, GUIDES } from '../../src/guides/catalogue';
import { runTemplate, TEMPLATE_MS, templatesOf } from '../../src/store/demo';
import { EXERCISES } from '../../src/vision/types';

describe('the demo journal\'s templates', () => {
  // The demo's runs use a coach that runs only their exercise's analyser and gate lane, so the
  // demo is drawn in a fraction of the time; they must count exactly what the whole coach does.
  it('count with an alone coach exactly what the whole coach counts, in every run', () => {
    const alone = templatesOf(EXERCISES);
    const whole = EXERCISES.flatMap((ex) => [
      runTemplate(ex, GUIDES[ex].motion, null, false),
      ...faultsOf(ex).filter((f) => FAULT_GUIDES[f].motion)
        .map((f) => runTemplate(ex, FAULT_GUIDES[f].motion!, f, false)),
    ]);
    expect(alone).toEqual(whole);
    expect(alone.length).toBeGreaterThan(EXERCISES.length);
  }, 240_000);

  it('judge only the coach\'s own exercise: the gate gives no verdict for the others', () => {
    const gate = new QualityGate();
    const coach = new Coach('squats', {}, gate, true);
    const update = gate.update.bind(gate);
    const judged: string[][] = [];
    gate.update = (f, t, only) => {
      const v = update(f, t, only);
      judged.push(Object.keys(v));
      return v;
    };
    coach.begin(0);
    for (let t = 0; t < TEMPLATE_MS / 10; t += 1000 / 30) coach.update(pose('squats', t, t), t);
    expect(judged.length).toBeGreaterThan(0);
    expect(new Set(judged.flat())).toEqual(new Set(['squats']));
    // Without `alone`, a fixed coach still judges every exercise (it recognises them).
    expect(Object.keys(new QualityGate().update(null, 0))).toEqual([...EXERCISES]);
  });
});
