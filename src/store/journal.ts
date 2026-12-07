import { EXERCISES } from '../vision/types';
import type { KeyValue } from '../workout/draft';
import type { Runner } from '../workout/runner';
import { totalsOf } from '../workout/totals';
import {
  DEFAULT_SETTINGS, withDefaults, type ExerciseSettings, type Routine,
} from '../workout/types';
import type { SaveResult, Session, WeekGoal } from './types';

export const JOURNAL_KEY = 'boxer.journal.v1';
/** A record holds at most this many blocks; more is not a training, it is a bug. */
export const MAX_BLOCKS = 50;
export const DEFAULT_GOAL: WeekGoal = { daysPerWeek: 3 };
/** The weekly goal the settings accept, in training days. */
export const GOAL_DAYS = { min: 1, max: 7 } as const;
export const DEFAULT_ROUTINE_ID = 'default';
const SOURCES: ReadonlyArray<Session['source']> = ['routine', 'single', 'camera', 'demo', 'manual'];

interface Data {
  version: 1;
  sessions: Session[];
  goal: WeekGoal;
  settings: ExerciseSettings;
  routines: Routine[];
}

export type NewSession = Omit<Session, 'hash'>;

/** Local calendar day of a date, YYYY-MM-DD. */
export function dayKey(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** JSON with sorted keys, so equal content always serialises the same. */
function stable(x: unknown): string {
  if (Array.isArray(x)) return `[${x.map(stable).join(',')}]`;
  if (x && typeof x === 'object') {
    const o = x as Record<string, unknown>;
    const keys = Object.keys(o).filter((k) => o[k] !== undefined).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${stable(o[k])}`).join(',')}}`;
  }
  return JSON.stringify(x);
}

/** FNV-1a over the record's content: a retry of the same training has the same hash. */
export function hashSession(s: NewSession): string {
  const text = stable({ day: s.day, source: s.source, blocks: s.blocks, totals: s.totals });
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

const nonNegative = (x: unknown): boolean => typeof x === 'number' && Number.isFinite(x) && x >= 0;
const isCounts = (x: unknown): boolean => typeof x === 'object' && x !== null && !Array.isArray(x)
  && Object.values(x).every(nonNegative);
/** Biomechanics readings may be negative (a fatigue trend), never NaN or text. */
const isReadings = (x: unknown): boolean => typeof x === 'object' && x !== null
  && !Array.isArray(x)
  && Object.values(x).every((v) => typeof v === 'number' && Number.isFinite(v));

/** Every reason a record is not a valid training; empty when it is. Totals must be derived. */
export function validateSession(x: unknown): string[] {
  if (typeof x !== 'object' || x === null) return ['not an object'];
  const s = x as Record<string, unknown>;
  const errors: string[] = [];
  if (typeof s.id !== 'string' || !s.id) errors.push('id missing');
  if (typeof s.startedAt !== 'string' || Number.isNaN(Date.parse(s.startedAt))) {
    errors.push('startedAt is not a time');
  }
  if (typeof s.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s.day)) {
    errors.push('day is not YYYY-MM-DD');
  }
  if (!SOURCES.includes(s.source as Session['source'])) {
    errors.push(`unknown source ${String(s.source)}`);
  }
  if (!Array.isArray(s.blocks)) return [...errors, 'blocks missing'];
  if (s.blocks.length > MAX_BLOCKS) errors.push(`more than ${MAX_BLOCKS} blocks`);
  s.blocks.forEach((b: Record<string, unknown>, i) => {
    if (!EXERCISES.includes(b?.exercise as never)) errors.push(`block ${i}: unknown exercise`);
    if (!Number.isInteger(b?.sets) || !nonNegative(b?.sets)) errors.push(`block ${i}: bad sets`);
    if (b?.workMs !== null && !nonNegative(b?.workMs)) errors.push(`block ${i}: bad workMs`);
    if (!nonNegative(b?.restMs)) errors.push(`block ${i}: bad restMs`);
    if (b?.reps !== null && !(Number.isInteger(b?.reps) && nonNegative(b?.reps))) {
      errors.push(`block ${i}: bad reps`);
    }
    // Recognition details and faults are counts: an imported string or NaN would poison every
    // total the history derives from them.
    for (const key of ['detail', 'faults'] as const) {
      if (b?.[key] !== undefined && !isCounts(b[key])) errors.push(`block ${i}: bad ${key}`);
    }
    if (b?.biomech !== undefined && !isReadings(b.biomech)) errors.push(`block ${i}: bad biomech`);
  });
  if (errors.length) return errors;
  if (stable(s.totals) !== stable(totalsOf(s.blocks as Session['blocks']))) {
    errors.push('totals do not match the blocks');
  }
  return errors;
}

/** The routine everyone starts with: arm circles, push-ups, shadowboxing, gloves on between. */
export function defaultRoutine(settings: ExerciseSettings): Routine {
  return {
    id: DEFAULT_ROUTINE_ID,
    name: 'Točení rukama → Kliky → Shadowboxing',
    order: ['armCircles', 'pushups', 'shadowbox'],
    settings,
    confirmBetween: true,
  };
}

/** The training a runner recorded, ready to save. */
export function sessionFromRun(
  runner: Runner,
  meta: { source: Session['source']; now?: number },
): NewSession {
  const st = runner.state;
  const blocks = runner.blocks(meta.now);
  const start = new Date(st.startedAt);
  return {
    id: st.runId,
    startedAt: start.toISOString(),
    day: dayKey(start),
    source: meta.source,
    ...(st.routineId ? { routineId: st.routineId } : {}),
    blocks,
    totals: totalsOf(blocks),
  };
}

/**
 * The training journal in the browser's storage. Saving is idempotent by record id: a retry
 * after a lost response finds its own record and adds nothing; the same id with other
 * content is a conflict the caller resolves, never a silent overwrite.
 */
export class Journal {
  constructor(private readonly storage: KeyValue = globalThis.localStorage) {}

  private read(): Data {
    const empty: Data = {
      version: 1,
      sessions: [],
      goal: DEFAULT_GOAL,
      settings: DEFAULT_SETTINGS,
      routines: [],
    };
    const raw = this.storage.getItem(JOURNAL_KEY);
    if (!raw) return empty;
    try {
      const d = JSON.parse(raw) as Partial<Data>;
      if (d.version !== 1) return empty;
      const sessions = (d.sessions ?? []).filter((s) => !validateSession(s).length);
      // Settings saved before an exercise existed get its defaults, so every routine can run.
      const settings = withDefaults(d.settings);
      const routines = (d.routines ?? [])
        .map((r) => ({ ...r, settings: withDefaults(r.settings) }));
      return { ...empty, ...d, sessions, settings, routines };
    } catch {
      return empty;
    }
  }

  private write(d: Data): void {
    this.storage.setItem(JOURNAL_KEY, JSON.stringify(d));
  }

  list(): Session[] {
    return [...this.read().sessions].sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  }

  get(id: string): Session | undefined {
    return this.read().sessions.find((s) => s.id === id);
  }

  save(s: NewSession): SaveResult {
    const errors = validateSession(s);
    if (errors.length) throw new Error(`Invalid training record: ${errors.join('; ')}`);
    const session: Session = { ...s, hash: hashSession(s) };
    const d = this.read();
    const existing = d.sessions.find((x) => x.id === s.id);
    if (existing) {
      return existing.hash === session.hash
        ? { status: 'duplicate', session: existing }
        : { status: 'conflict', existing, incoming: session };
    }
    d.sessions.push(session);
    this.write(d);
    return { status: 'saved', session };
  }

  /** Resolves a conflict by keeping the incoming record. */
  replace(s: NewSession): Session {
    const errors = validateSession(s);
    if (errors.length) throw new Error(`Invalid training record: ${errors.join('; ')}`);
    const session: Session = { ...s, hash: hashSession(s) };
    const d = this.read();
    d.sessions = [...d.sessions.filter((x) => x.id !== s.id), session];
    this.write(d);
    return session;
  }

  remove(id: string): boolean {
    const d = this.read();
    const before = d.sessions.length;
    d.sessions = d.sessions.filter((s) => s.id !== id);
    this.write(d);
    return d.sessions.length < before;
  }

  /** Records by local day. */
  days(): Map<string, Session[]> {
    const m = new Map<string, Session[]>();
    for (const s of this.list()) m.set(s.day, [...(m.get(s.day) ?? []), s]);
    return m;
  }

  /** Monday to Sunday of today's week: which days have a training, against the goal. */
  weekProgress(goal: WeekGoal, today: Date): {
    done: number;
    goal: number;
    days: Array<{ day: string; trained: boolean }>;
  } {
    const trained = this.days();
    const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
    const days = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
      const day = dayKey(d);
      return { day, trained: trained.has(day) };
    });
    return { done: days.filter((d) => d.trained).length, goal: goal.daysPerWeek, days };
  }

  get goal(): WeekGoal {
    return this.read().goal;
  }

  setGoal(goal: WeekGoal): void {
    const n = Math.round(goal.daysPerWeek);
    if (!(n >= 1 && n <= 7)) throw new Error('A week has between 1 and 7 training days');
    this.write({ ...this.read(), goal: { daysPerWeek: n } });
  }

  get settings(): ExerciseSettings {
    return this.read().settings;
  }

  setSettings(settings: ExerciseSettings): void {
    this.write({ ...this.read(), settings });
  }

  /** Saved routines; the default one, built from the current settings, when none is saved. */
  routines(): Routine[] {
    const d = this.read();
    return d.routines.length ? d.routines : [defaultRoutine(d.settings)];
  }

  saveRoutine(r: Routine): void {
    const d = this.read();
    d.routines = [...d.routines.filter((x) => x.id !== r.id), r];
    this.write(d);
  }

  exportJson(): string {
    const d = this.read();
    return JSON.stringify({ ...d, sessions: this.list() }, null, 2);
  }

  /** Adds the records of an export; refuses the whole file if any record is invalid. */
  importJson(text: string): { added: number; duplicates: number; conflicts: number } {
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new Error('Not a BoxER export: the file is not JSON');
    }
    const list = Array.isArray(parsed) ? parsed : (parsed as { sessions?: unknown })?.sessions;
    if (!Array.isArray(list)) throw new Error('Not a BoxER export: no trainings in it');
    const bad = list.flatMap((s, i) => validateSession(s).map((e) => `record ${i}: ${e}`));
    if (bad.length) throw new Error(`Import refused: ${bad.join('; ')}`);
    const counts = { added: 0, duplicates: 0, conflicts: 0 };
    for (const raw of list as Session[]) {
      const { hash: _ignored, ...s } = raw;
      const r = this.save(s);
      if (r.status === 'saved') counts.added++;
      else if (r.status === 'duplicate') counts.duplicates++;
      else counts.conflicts++;
    }
    return counts;
  }
}
