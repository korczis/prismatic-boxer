import { dayKey, type NewSession } from '../store/journal';
import { totalsOf } from '../workout/totals';
import type { Block } from '../workout/types';
import type { ArSummary } from './judge';

/**
 * A pad drill as one journal record: a shadowboxing block whose detail holds the punches by
 * kind and the drill's score. Its id is the drill's run id, so saving it again is a duplicate,
 * never a second record (ADR 0002).
 */
export function sessionFromPads(
  s: ArSummary,
  meta: { id: string; source: 'camera' | 'demo'; startedAt: Date },
): NewSession {
  const detail: Record<string, number> = {};
  for (const [k, v] of Object.entries(s.byKind)) if (v) detail[k] = v;
  detail.padTargets = s.targets;
  detail.padHits = s.hits;
  detail.padMisses = s.misses;
  if (s.meanReactionMs !== null) detail.padReactionMs = s.meanReactionMs;
  detail.padAccuracy = Math.round(s.accuracy * 100);
  const block: Block = {
    exercise: 'shadowbox',
    sets: 1,
    workMs: Math.round(s.durationMs),
    restMs: 0,
    reps: null,
    detail,
  };
  return {
    id: meta.id,
    startedAt: meta.startedAt.toISOString(),
    day: dayKey(meta.startedAt),
    source: meta.source,
    blocks: [block],
    totals: totalsOf([block]),
  };
}
