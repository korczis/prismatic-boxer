import { describe, expect, it } from 'vitest';
import { library } from '../../src/ui/library';
import { ROUTES } from '../../src/ui/routes';
import { MAX_HITS, PAGE, rank, searchIndex } from '../../src/ui/search';

describe('search from anywhere', () => {
  const index = searchIndex();

  it('is the route table and the library, each once', () => {
    expect(index).toHaveLength(ROUTES.length + library().length);
    expect(index.filter((h) => h.tag === PAGE).map((h) => h.href))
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

  it('leads to every view by its name, and shows a handful', () => {
    for (const r of ROUTES) expect(rank(index, r.label)[0].href).toBe(`#${r.path}`);
    expect(rank(index, 'a')).toHaveLength(MAX_HITS);
    expect(rank(index, '  ')).toEqual([]);
    expect(rank(index, 'zzzqqq')).toEqual([]);
  });
});
