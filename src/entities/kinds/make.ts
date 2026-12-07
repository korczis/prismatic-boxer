import type { Entity, Piece } from '../types';

type Draft = Pick<Entity, 'kind' | 'id' | 'title' | 'summary' | 'facet'> & Partial<Entity>;

/** An entity with the optional parts empty. */
export const entity = (d: Draft): Entity => ({
  badges: [], sections: [], rels: [], charts: [], pages: [], keywords: [], ...d,
});

/** Pieces separated by commas: a list of constants or rows inside one sentence. */
export const commas = (items: Piece[]): Piece[] =>
  items.flatMap((p, i) => (i ? [', ', p] : [p]));
