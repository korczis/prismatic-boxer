import { describe, expect, it } from 'vitest';
import { GLOSSARY } from '../../src/analysis/glossary';
import { find, KIND_NAME, LIBRARY } from '../../src/ui/library';
import { EXERCISES } from '../../src/vision/types';
import { PLANS } from '../../src/workout/plans';

describe('library', () => {
  it('holds every exercise, plan and glossary entry once, each under a named kind', () => {
    expect(LIBRARY).toHaveLength(EXERCISES.length + PLANS.length + GLOSSARY.length);
    expect(new Set(LIBRARY.map((i) => i.href)).size).toBe(LIBRARY.length);
    expect(LIBRARY.filter((i) => !KIND_NAME[i.kind] || !i.name || !i.text)).toEqual([]);
  });

  it('finds by every word, without accents, within a kind', () => {
    expect(find('HAK', 'technique').map((i) => i.id)).toContain('hook');
    expect(find('hak', 'plan')).toEqual([]);
    expect(find('kliky', 'exercise').map((i) => i.id)).toEqual(['pushups']);
    expect(find('kliky nesmysl', null)).toEqual([]);
    expect(find('  ', null)).toHaveLength(LIBRARY.length);
  });
});
