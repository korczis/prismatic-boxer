import type { Block, Totals } from '../workout/types';

/** One journal record: one training. Its id is the run's idempotency key. */
export interface Session {
  id: string;
  /** Wall-clock ISO time of the start. */
  startedAt: string;
  /** Local calendar day, YYYY-MM-DD, the day the training counts for. */
  day: string;
  source: 'routine' | 'single' | 'camera' | 'demo' | 'manual';
  routineId?: string;
  blocks: Block[];
  totals: Totals;
  /** Content hash: a retry with the same id and hash is the same record. */
  hash: string;
}

export type SaveResult =
  | { status: 'saved'; session: Session }
  | { status: 'duplicate'; session: Session }
  | { status: 'conflict'; existing: Session; incoming: Session };

export interface WeekGoal {
  daysPerWeek: number;
}
