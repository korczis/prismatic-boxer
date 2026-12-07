import type { Entity, Piece } from '../types';

/** The parts only the row's own page reads; they may be given as a function. */
type Deep = 'charts' | 'sections';
type Draft = Pick<Entity, 'kind' | 'id' | 'title' | 'summary' | 'facet'>
  & Partial<Omit<Entity, Deep>> & { [K in Deep]?: Entity[K] | (() => Entity[K]) };

/**
 * An entity with the optional parts empty. A part given as a function is worked out when a page
 * first reads it: choosing a chart's motion watches the synthetic athlete, which a list of every
 * row must not wait for.
 */
export function entity({ charts = [], sections = [], ...d }: Draft): Entity {
  let drawn = typeof charts === 'function' ? null : charts;
  let told = typeof sections === 'function' ? null : sections;
  return {
    badges: [], rels: [], pages: [], keywords: [], ...d,
    get charts() { return (drawn ??= (charts as () => Entity['charts'])()); },
    get sections() { return (told ??= (sections as () => Entity['sections'])()); },
  };
}

/** Pieces separated by commas: a list of constants or rows inside one sentence. */
export const commas = (items: Piece[]): Piece[] =>
  items.flatMap((p, i) => (i ? [', ', p] : [p]));
