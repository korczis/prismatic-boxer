import { EXERCISES } from '../vision/types';
import type { RunState } from './runner';

/** The subset of Web Storage the app uses; tests pass an in-memory one. */
export interface KeyValue {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const DRAFT_KEY = 'boxer.draft.v1';

const store = (s?: KeyValue): KeyValue => s ?? globalThis.localStorage;

/** Keeps the run in progress, so a reload or a closed tab continues where it was. */
export function saveDraft(state: RunState, storage?: KeyValue): void {
  store(storage).setItem(DRAFT_KEY, JSON.stringify(state));
}

/** The saved run, or null when there is none or it is not a run this version understands. */
export function loadDraft(storage?: KeyValue): RunState | null {
  const raw = store(storage).getItem(DRAFT_KEY);
  if (raw === null) return null;
  try {
    const s = JSON.parse(raw) as unknown;
    return isRunState(s) ? s : null;
  } catch {
    return null;
  }
}

export function clearDraft(storage?: KeyValue): void {
  store(storage).removeItem(DRAFT_KEY);
}

const finite = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const KINDS = ['countdown', 'work', 'rest', 'ready'];
const STATUSES = ['running', 'paused', 'finished', 'abandoned'];

export function isRunState(x: unknown): x is RunState {
  if (typeof x !== 'object' || x === null) return false;
  const s = x as Record<string, unknown>;
  const phases = s.phases;
  return s.version === 1
    && typeof s.runId === 'string' && s.runId.length > 0
    && Array.isArray(phases) && phases.length > 0
    && phases.every((p, i) => isPhase(p, i))
    && finite(s.index) && s.index >= 0 && s.index <= phases.length
    && finite(s.startedAt) && finite(s.phaseStartedAt) && finite(s.pausedMs)
    && (s.pausedAt === null || finite(s.pausedAt))
    && Array.isArray(s.log) && Array.isArray(s.confirmed)
    && typeof s.reps === 'object' && s.reps !== null
    && STATUSES.includes(s.status as string);
}

function isPhase(x: unknown, i: number): boolean {
  if (typeof x !== 'object' || x === null) return false;
  const p = x as Record<string, unknown>;
  return p.index === i
    && EXERCISES.includes(p.exercise as never)
    && KINDS.includes(p.kind as string)
    && (p.durationS === null || (finite(p.durationS) && p.durationS >= 0));
}
