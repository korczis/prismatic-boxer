import { entryById, type GlossaryGroup } from '../../analysis/glossary';
import { TECHNIQUES, type Technique } from '../../analysis/techniques';
import type { Ref } from '../types';

/** The technique groups with a kind of their own; every other group is a technique. */
export const OWN_TECHNIQUE_KINDS = ['combo', 'defence', 'stance'] as const;

/** The kind a technique row belongs to. */
export const techniqueKindOf = (t: Pick<Technique, 'group'>): string =>
  ((OWN_TECHNIQUE_KINDS as readonly string[]).includes(t.group) ? t.group : 'technique');

/** The kind a glossary group is shown as; 'metric' is a measure (the metric table is metrics). */
export const glossaryKindId = (g: GlossaryGroup): string => (g === 'metric' ? 'measure' : g);

/** The page of a glossary entry, whatever kind holds it, or null for an unknown id. */
export function glossaryRef(id: string): Ref | null {
  const e = entryById(id);
  if (!e) return null;
  if (e.group === 'technique') {
    return { kind: techniqueKindOf(TECHNIQUES.find((t) => t.id === id)!), id };
  }
  return { kind: e.group === 'fault' ? 'fault' : glossaryKindId(e.group), id };
}
