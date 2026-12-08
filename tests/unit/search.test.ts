import { describe, expect, it } from 'vitest';
import { library } from '../../src/ui/library';
import { ROUTES } from '../../src/ui/routes';
import { EXERCISE_NAME } from '../../src/ui/labels';
import { t, translate } from '../../src/i18n/t';
import { MAX_HITS, rank, searchIndex } from '../../src/ui/search';
import { EXERCISES } from '../../src/vision/types';

describe('search from anywhere', () => {
  const index = searchIndex();

  it('is the route table and the library, each once', () => {
    expect(index).toHaveLength(ROUTES.length + library().length);
    expect(index.filter((h) => h.tag === t('search.page')).map((h) => h.href))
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

  it('names pages and exercises from the catalogue, so they cannot drift from the app', () => {
    for (const r of ROUTES) expect(translate(`routes.${r.id}.label`)).toBe(r.label);
    for (const ex of EXERCISES) expect(translate(`labels.exercise.${ex}`)).toBe(EXERCISE_NAME[ex]);
    expect(t('search.count', { n: 2 })).toBe('2 výsledky');
    expect(t('search.count', { n: 5 }, 'en')).toBe('5 results');
    expect(t('search.library', { q: 'hák' })).toBe('Hledat „hák“ v knihovně');
  });

  it('leads to every view and exercise by its Czech or English name, and shows a few', () => {
    for (const r of ROUTES) {
      for (const lang of ['cs', 'en'] as const) {
        const name = translate(`routes.${r.id}.label`, undefined, lang);
        expect(rank(index, name)[0].href).toBe(`#${r.path}`);
      }
    }
    for (const ex of EXERCISES) {
      const name = translate(`labels.exercise.${ex}`, undefined, 'en');
      expect(rank(index, name)[0].name).toBe(EXERCISE_NAME[ex]);
    }
    expect(rank(index, 'hook')[0].en.toLowerCase()).toContain('hook');
    expect(rank(index, 'a')).toHaveLength(MAX_HITS);
    expect(rank(index, '  ')).toEqual([]);
    expect(rank(index, 'zzzqqq')).toEqual([]);
  });
});
