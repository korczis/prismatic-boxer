import { matches } from '../ui/format';
import { constantKind, metricKind, segmentKind } from './kinds/body';
import { budgetKind } from './kinds/budgets';
import { glossaryKinds } from './kinds/glossary';
import { planDayKind, planKind, sessionKind } from './kinds/plans';
import { techniqueKinds } from './kinds/techniques';
import { exerciseKind, faultKind, jointKind } from './kinds/training';
import type { Context, Entity, Kind, Ref, Rel } from './types';

/**
 * Every kind, in the order the pages list them, and the world they make: every row of every
 * table as an entity, and the relation graph between them built once. The graph indexes every
 * relation from its target too, so each is walkable both ways; two rows that both declare the
 * other (an exercise and its faults) are one link, counted and shown once.
 */
export function kinds(): Kind[] {
  return [
    exerciseKind, ...techniqueKinds(), faultKind, metricKind, ...glossaryKinds(), planKind,
    planDayKind, sessionKind, jointKind, segmentKind, constantKind, budgetKind,
  ];
}

export interface Edge extends Rel {
  from: Ref;
}

export interface World {
  kinds: Kind[];
  kind(id: string): Kind | undefined;
  /** A kind's rows, in its table's order. */
  rows(kind: string): Entity[];
  get(ref: Ref): Entity | undefined;
  /** Relations of an entity that resolve, without duplicates. */
  out(ref: Ref): Rel[];
  /** Entities that relate to this one, with how they relate. */
  back(ref: Ref): Edge[];
  /** Those of `back` this entity does not already lead to itself. */
  onlyBack(ref: Ref): Edge[];
  /** How many distinct entities this one is linked with, either way. */
  near(ref: Ref): number;
  /** Distinct linked pairs of the whole world. */
  links: number;
  /** Every declared relation whose target does not exist (empty in a sound world). */
  broken: Edge[];
  edges: Edge[];
}

export const keyOf = (r: Ref): string => `${r.kind}/${r.id}`;

export function buildWorld(ctx: Context): World {
  const ks = kinds();
  const rows = new Map(ks.map((k) => [k.id, k.list(ctx)]));
  const byKey = new Map([...rows.values()].flat().map((e) => [keyOf(e), e]));
  const edges: Edge[] = [];
  const broken: Edge[] = [];
  const out = new Map<string, Rel[]>();
  const back = new Map<string, Edge[]>();
  for (const e of byKey.values()) {
    const seen = new Set<string>();
    for (const r of e.rels) {
      const edge = { ...r, from: { kind: e.kind, id: e.id } };
      if (!byKey.has(keyOf(r))) {
        broken.push(edge);
        continue;
      }
      if (seen.has(keyOf(r)) || keyOf(r) === keyOf(e)) continue;
      seen.add(keyOf(r));
      edges.push(edge);
      out.set(keyOf(e), [...out.get(keyOf(e)) ?? [], r]);
      back.set(keyOf(r), [...back.get(keyOf(r)) ?? [], edge]);
    }
  }
  const outOf = (r: Ref) => out.get(keyOf(r)) ?? [];
  const onlyBack = (r: Ref) => {
    const led = new Set(outOf(r).map(keyOf));
    return (back.get(keyOf(r)) ?? []).filter((e) => !led.has(keyOf(e.from)));
  };
  return {
    kinds: ks,
    kind: (id) => ks.find((k) => k.id === id),
    rows: (kind) => rows.get(kind) ?? [],
    get: (r) => byKey.get(keyOf(r)),
    out: outOf,
    back: (r) => back.get(keyOf(r)) ?? [],
    onlyBack,
    near: (r) => outOf(r).length + onlyBack(r).length,
    links: new Set(edges.map((e) => [keyOf(e.from), keyOf(e)].sort().join(' '))).size,
    broken,
    edges,
  };
}

/** Rows of a kind that match a search (title, English term, summary, facet, keywords). */
export const search = (w: World, kind: string, q: string, facet: string | null): Entity[] =>
  w.rows(kind).filter((e) => (!facet || e.facet === facet)
    && matches(q, `${e.title} ${e.en ?? ''} ${e.summary} ${e.facet} ${e.keywords.join(' ')}`));

/** The previous and the next row of the same kind (wrapping), for the page's arrows. */
export function neighbours(w: World, r: Ref): { prev: Entity; next: Entity } | null {
  const all = w.rows(r.kind);
  const i = all.findIndex((e) => e.id === r.id);
  if (i < 0 || all.length < 2) return null;
  return { prev: all[(i - 1 + all.length) % all.length], next: all[(i + 1) % all.length] };
}

/** The facets of a kind, in the order its rows first show them, with how many of their rows
 *  match a search. */
export function facets(w: World, kind: string, q = ''): Array<[string, number]> {
  const out = new Map(w.rows(kind).map((e) => [e.facet, 0]));
  for (const e of search(w, kind, q, null)) out.set(e.facet, out.get(e.facet)! + 1);
  return [...out];
}
