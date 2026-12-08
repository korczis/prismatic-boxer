import { describe, expect, it } from 'vitest';
import { library } from '../../src/ui/library';
import { ROUTES } from '../../src/ui/routes';
import { EXERCISE_NAME } from '../../src/ui/labels';
import { MAX_HITS, rank, searchIndex, t, type TextKey } from '../../src/ui/search';
import TEXT from '../../src/ui/search.i18n.json' with { type: 'json' };
import { EXERCISES } from '../../src/vision/types';

describe('search from anywhere', () => {
  const index = searchIndex();

  it('is the route table and the library, each once', () => {
    expect(index).toHaveLength(ROUTES.length + library().length);
    expect(index.filter((h) => h.tag === t('page')).map((h) => h.href))
      .toEqual(ROUTES.map((r) => `#${r.path}`));
    expect(new Set(index.map((h) => h.href)).size).toBe(index.length);
  });

  it('finds without case or accents, a name that begins with the query first', () => {
    for (const q of ['drepy', 'DŘEPY', ' Drepy ']) expect(rank(index, q)[0].name).toBe('Dřepy');
    const hits = rank(index, 'hak', Infinity);
    const first = hits.findIndex((h) => !h.name.toLowerCase().startsWith('hák'));
    expect(first).toBeGreaterThan(0);
    expect(hits.slice(first).some((h) => h.name.toLowerCase().startsWith('hák'))).toBe(false);
  });

  it('keeps every word of its own as a Czech and English pair', () => {
    for (const pair of Object.values(TEXT)) {
      expect(Object.keys(pair).sort()).toEqual(['cs', 'en']);
      expect(pair.cs.trim().length * pair.en.trim().length).toBeGreaterThan(0);
    }
    // The names it holds are the app's own, so the pairs cannot drift from the route table.
    for (const r of ROUTES) expect(t(`route.${r.path}` as TextKey)).toBe(r.label);
    for (const ex of EXERCISES) expect(t(`exercise.${ex}` as TextKey)).toBe(EXERCISE_NAME[ex]);
  });

  it('leads to every view and exercise by its Czech or English name, and shows a few', () => {
    for (const r of ROUTES) {
      for (const lang of ['cs', 'en'] as const) {
        expect(rank(index, t(`route.${r.path}` as TextKey, lang))[0].href).toBe(`#${r.path}`);
      }
    }
    for (const ex of EXERCISES) {
      expect(rank(index, t(`exercise.${ex}` as TextKey, 'en'))[0].name).toBe(EXERCISE_NAME[ex]);
    }
    expect(rank(index, 'hook')[0].en.toLowerCase()).toContain('hook');
    expect(rank(index, 'a')).toHaveLength(MAX_HITS);
    expect(rank(index, '  ')).toEqual([]);
    expect(rank(index, 'zzzqqq')).toEqual([]);
  });
});
