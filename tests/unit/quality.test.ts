import { describe, expect, it } from 'vitest';
// @ts-expect-error -- plain ESM script, no type declarations
import * as gate from '../../scripts/content.mjs';
// @ts-expect-error -- see above
import { gaugeProblems, qualityText, recordText } from '../../scripts/quality.mjs';
import { budget, quality } from '../../src/content';
import { BUDGET_LIST, QUALITY_LIST } from '../../src/content/generated';
import { GAUGES, gaugeId } from '../../src/replay/accuracy';

// I007: every gauge the harness measures has its quality file, written by scripts/quality.mjs
// against the budget the gauge names, and nothing else.

const tree = () => gate.loadContent(process.cwd(), { measuring: true });

describe('the quality files', () => {
  it('are read by id, and an unknown id or budget throws', () => {
    const [id, q] = QUALITY_LIST[0];
    expect(quality(id)).toBe(q);
    expect(budget(q.budget).name).toBe(q.budget);
    expect(() => quality('none.none')).toThrow('no content/quality/none.none.json');
    expect(() => budget('BUDGET_NONE')).toThrow('no content/budgets/BUDGET_NONE.json');
  });

  it('cover every gauge of the harness and nothing else, each against its own budget', () => {
    expect(gaugeProblems(GAUGES, tree())).toEqual([]);
    const ids = new Set(QUALITY_LIST.map(([id]) => id));
    expect([...ids].sort()).toEqual(GAUGES.map(gaugeId).sort());
    const budgets = new Set(BUDGET_LIST.map((b) => b.name));
    for (const [, q] of QUALITY_LIST) expect(budgets.has(q.budget)).toBe(true);
  });

  it('refuses a gauge of no budget, of another quantity, or measured against another', () => {
    const t = tree();
    const [first] = GAUGES;
    expect(gaugeProblems([{ ...first, budget: 'BUDGET_NONE' }], t).join('\n'))
      .toContain('names BUDGET_NONE, which content/budgets/ lacks');
    expect(gaugeProblems([{ ...first, quantity: 'force' }], t).join('\n'))
      .toContain(`is force, its budget ${first.budget} count`);
    expect(gaugeProblems([{ ...first, budget: 'BUDGET_PUNCH_COUNT' }], t).join('\n'))
      .toContain(`measured against ${first.budget}, the gauge now names BUDGET_PUNCH_COUNT`);
    expect(gaugeProblems([], t).join('\n')).toContain('no gauge squats.count');
  });

  it('writes a file in the schema\'s order and a record that keeps every reason', () => {
    const [[id, q]] = QUALITY_LIST;
    const text = qualityText({ ...q, extra: 1 });
    expect(Object.keys(JSON.parse(text))).toEqual(['$schema', 'budget', 'minFps', 'byFps',
      'paces', 'noiseCm', 'truthFps', 'corpus']);
    expect(text.endsWith('}\n')).toBe(true);
    const record = JSON.parse(recordText([{ id: 'b.x', minFps: 30 }, { id, minFps: 8 }],
      { [id]: { minFps: 5, because: 'why' } }));
    expect(Object.keys(record.gauges)).toEqual([id, 'b.x'].sort());
    expect(record.gauges[id]).toEqual({ minFps: 8, because: 'why' });
    expect(record.gauges['b.x']).toEqual({ minFps: 30 });
  });
});
