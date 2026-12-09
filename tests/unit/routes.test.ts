import { describe, expect, it } from 'vitest';
import { ENTITY_ROOT } from '../../src/entities/route';
import { GROUPS, ROUTES, routeOf } from '../../src/ui/routes';

describe('route table', () => {
  it('names every place once, with a sentence, in a sidebar list that exists', () => {
    const paths = ROUTES.map((r) => r.path);
    expect(new Set(paths).size).toBe(paths.length);
    for (const r of ROUTES) {
      // Lower-case words, hyphenated where a name has two (/po-porodu).
      expect(r.path).toMatch(/^\/(?:[a-z]+(?:-[a-z]+)*)?$/);
      expect(r.label.length).toBeGreaterThan(2);
      expect(r.blurb).toMatch(/^\p{Lu}.{20,}\.$/u);
      expect(r.group === null || (r.group >= 0 && r.group < GROUPS)).toBe(true);
    }
    // The phone's bottom bar holds four places and the sheet Víc: more would not fit at 320 px.
    expect(ROUTES.filter((r) => r.tab)).toHaveLength(4);
  });

  it('reads the route of a hash address, its query aside', () => {
    expect(routeOf('#/plany?plan=x')?.label).toBe('Plány');
    expect(routeOf('#/')?.path).toBe('/');
    // Every entity's page belongs to one route, which is out of the menu.
    for (const h of ['#/k', '#/k/fault', '#/k/technique/jab?t=0.5']) {
      expect(routeOf(h)).toMatchObject({ path: ENTITY_ROOT, group: null });
    }
    expect(routeOf('#/kdovi')).toBeUndefined();
    expect(routeOf('')?.path).toBe('/');
    expect(routeOf('#?x=1')?.path).toBe('/');
    expect(routeOf('#/nikam')).toBeUndefined();
  });
});
