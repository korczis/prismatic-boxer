import { matches } from '../ui/format';
import { constantKind, metricKind, segmentKind } from './kinds/body';
import { glossaryKinds } from './kinds/glossary';
import { planDayKind, planKind, sessionKind } from './kinds/plans';
import { techniqueKinds } from './kinds/techniques';
import { exerciseKind, faultKind, jointKind } from './kinds/training';
import type { Context, Entity, Kind, Ref, Rel } from './types';

/**
 * Every kind, in the order the pages list them, and the world they make: every row of every
 * table as an entity, and the relation graph between them built once. A relation is declared
 * on one side only; the graph adds its backlink, so every relation is walkable both ways.
 */
export function kinds(): Kind[] {
  return [
    exerciseKind, ...techniqueKinds(), faultKind, metricKind, ...glossaryKinds(), planKind,
    planDayKind, sessionKind, jointKind, segmentKind, constantKind,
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
  return {
    kinds: ks,
    kind: (id) => ks.find((k) => k.id === id),
    rows: (kind) => rows.get(kind) ?? [],
    get: (r) => byKey.get(keyOf(r)),
    out: (r) => out.get(keyOf(r)) ?? [],
    back: (r) => back.get(keyOf(r)) ?? [],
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

/** The facets of a kind, in the order its rows first show them, with counts. */
export function facets(w: World, kind: string): Array<[string, number]> {
  const out = new Map<string, number>();
  for (const e of w.rows(kind)) out.set(e.facet, (out.get(e.facet) ?? 0) + 1);
  return [...out];
}
