import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  dayKey, defaultRoutine, hashSession, Journal, JOURNAL_KEY, MAX_BLOCKS, validateSession,
  type NewSession,
} from '../../src/store/journal';
import type { KeyValue } from '../../src/workout/draft';
import { DEFAULT_SETTINGS } from '../../src/workout/types';

function memory(): KeyValue & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

function session(id: string, day: string, reps = 20, hour = 8): NewSession {
  return {
    id,
    startedAt: `${day}T${String(hour).padStart(2, '0')}:00:00.000Z`,
    day,
    source: 'routine',
    blocks: [{ exercise: 'pushups', sets: 2, workMs: null, restMs: 45000, reps }],
    totals: { workMs: 0, restMs: 45000, reps, sets: 2, workIncomplete: true },
  };
}

describe('Journal: idempotent saving', () => {
  it('a retry after a lost response finds its own record and adds nothing', () => {
    const j = new Journal(memory());
    const s = session('run-1', '2026-12-07');
    expect(j.save(s).status).toBe('saved');
    const retry = j.save(structuredClone(s));
    expect(retry.status).toBe('duplicate');
    expect(j.list()).toHaveLength(1);
    const week = j.weekProgress({ daysPerWeek: 3 }, new Date(2026, 11, 9));
    expect(week).toMatchObject({ done: 1, goal: 3 });
    expect(week.days.map((d) => d.day)).toEqual([
      '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10',
      '2026-12-11', '2026-12-12', '2026-12-13',
    ]);
    expect(week.days[0].trained).toBe(true);
  });

  it('the same id with other content is a conflict, resolved only on request', () => {
    const j = new Journal(memory());
    j.save(session('run-1', '2026-12-07'));
    const r = j.save(session('run-1', '2026-12-07', 19));
    expect(r.status).toBe('conflict');
    if (r.status !== 'conflict') return;
    expect(r.existing.totals.reps).toBe(20);
    expect(r.incoming.totals.reps).toBe(19);
    expect(j.get('run-1')?.totals.reps).toBe(20);
    expect(j.replace(session('run-1', '2026-12-07', 19)).totals.reps).toBe(19);
    expect(j.list()).toHaveLength(1);
    expect(j.get('run-1')?.totals.reps).toBe(19);
  });

  it('lists newest first, groups by day, removes', () => {
    const j = new Journal(memory());
    j.save(session('a', '2026-12-01'));
    j.save(session('b', '2026-12-03'));
    j.save(session('c', '2026-12-03', 20, 18));
    expect(j.list().map((s) => s.id)).toEqual(['c', 'b', 'a']);
    expect([...j.days().entries()].map(([d, s]) => [d, s.length]))
      .toEqual([['2026-12-03', 2], ['2026-12-01', 1]]);
    expect(j.remove('b')).toBe(true);
    expect(j.remove('b')).toBe(false);
    expect(j.get('b')).toBeUndefined();
    // A Sunday belongs to the week that began on the Monday before it.
    const sunday = j.weekProgress({ daysPerWeek: 2 }, new Date(2026, 11, 6));
    expect(sunday.days[0].day).toBe('2026-11-30');
  });

  it('refuses invalid records, including totals not derived from the blocks', () => {
    const j = new Journal(memory());
    const honest = session('x', '2026-12-07');
    const lying = { ...honest, totals: { ...honest.totals, reps: 99 } };
    expect(() => j.save(lying)).toThrow('totals do not match the blocks');
    expect(() => j.replace(lying)).toThrow('Invalid training record');
    expect(j.list()).toEqual([]);
  });
});

describe('validateSession', () => {
  const ok = session('ok', '2026-12-07');
  it('refuses recognition details and faults that are not counts', () => {
    const withNotes = (detail: unknown, faults: unknown) => ({
      ...ok, blocks: ok.blocks.map((b) => ({ ...b, detail, faults })),
    });
    expect(validateSession(withNotes({ hook: 2 }, { guardDown: 1 }))).toEqual([]);
    expect(validateSession(withNotes({ hook: 'two' }, { guardDown: -1 }))).toEqual([
      'block 0: bad detail', 'block 0: bad faults',
    ]);
    expect(validateSession(withNotes([3], { guardDown: Number.NaN }))).toEqual([
      'block 0: bad detail', 'block 0: bad faults',
    ]);
    expect(validateSession(withNotes(null, undefined))).toEqual(['block 0: bad detail']);
    const j = new Journal(memory());
    const poisoned = JSON.stringify({ version: 1, sessions: [withNotes({ hook: 'x' }, {})] });
    expect(() => j.importJson(poisoned)).toThrow();
  });

  it('accepts a good record and names every fault of a bad one', () => {
    expect(validateSession(ok)).toEqual([]);
    expect(validateSession(null)).toEqual(['not an object']);
    expect(validateSession({ ...ok, id: '', startedAt: 'never', day: '7.12.', source: 'fax' }))
      .toEqual([
        'id missing', 'startedAt is not a time', 'day is not YYYY-MM-DD', 'unknown source fax',
      ]);
    expect(validateSession({ ...ok, blocks: undefined })).toEqual(['blocks missing']);
    const bad = {
      exercise: 'yoga', sets: 1.5, workMs: -1, restMs: Number.NaN, reps: -2,
    };
    expect(validateSession({ ...ok, blocks: [bad] })).toEqual([
      'block 0: unknown exercise', 'block 0: bad sets', 'block 0: bad workMs',
      'block 0: bad restMs', 'block 0: bad reps',
    ]);
    const many = Array.from({ length: MAX_BLOCKS + 1 }, () => ok.blocks[0]);
    expect(validateSession({ ...ok, blocks: many })).toContain(`more than ${MAX_BLOCKS} blocks`);
  });

  it('hashes content, not key order, and ignores the id', () => {
    const reordered: NewSession = JSON.parse(JSON.stringify({
      totals: ok.totals, blocks: ok.blocks, source: ok.source, day: ok.day,
      startedAt: ok.startedAt, id: 'other',
    }));
    expect(hashSession(reordered)).toBe(hashSession(ok));
    expect(hashSession(session('ok', '2026-12-07', 19))).not.toBe(hashSession(ok));
    expect(hashSession(ok)).toMatch(/^[0-9a-f]{8}$/);
  });
});

describe('Journal: settings, goal, routines', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('keeps the goal within a week and the settings the person chose', () => {
    const j = new Journal(memory());
    expect(j.goal).toEqual({ daysPerWeek: 3 });
    j.setGoal({ daysPerWeek: 4.4 });
    expect(j.goal).toEqual({ daysPerWeek: 4 });
    expect(() => j.setGoal({ daysPerWeek: 0 })).toThrow('between 1 and 7');
    expect(() => j.setGoal({ daysPerWeek: Number.NaN })).toThrow();
    expect(j.settings).toEqual(DEFAULT_SETTINGS);
    const mine = { ...DEFAULT_SETTINGS, pushups: { sets: [15, 10, 5], restS: 60 } };
    j.setSettings(mine);
    expect(j.settings).toEqual(mine);
  });

  it('builds the default routine from the chosen settings until one is saved', () => {
    const j = new Journal(memory());
    expect(j.routines()).toEqual([defaultRoutine(DEFAULT_SETTINGS)]);
    expect(j.routines()[0]).toMatchObject({
      id: 'default', order: ['armCircles', 'pushups', 'shadowbox'], confirmBetween: true,
    });
    const base = defaultRoutine(DEFAULT_SETTINGS);
    const quick = { ...base, id: 'quick', order: ['shadowbox' as const] };
    j.saveRoutine(quick);
    j.saveRoutine({ ...quick, name: 'Rychlovka' });
    expect(j.routines()).toEqual([{ ...quick, name: 'Rychlovka' }]);
  });

  it('survives storage it does not understand, and uses localStorage by default', () => {
    const store = memory();
    vi.stubGlobal('localStorage', store);
    const j = new Journal();
    store.setItem(JOURNAL_KEY, '{broken');
    expect(j.list()).toEqual([]);
    const future = { version: 9, sessions: [session('a', '2026-12-01')] };
    store.setItem(JOURNAL_KEY, JSON.stringify(future));
    expect(j.list()).toEqual([]);
    store.setItem(JOURNAL_KEY, JSON.stringify({ version: 1 }));
    expect(j.list()).toEqual([]);
    const good = { ...session('g', '2026-12-01'), hash: 'h' };
    store.setItem(JOURNAL_KEY, JSON.stringify({ version: 1, sessions: [good, { id: 'junk' }] }));
    expect(j.list().map((s) => s.id)).toEqual(['g']);
  });

  it('formats local days', () => {
    expect(dayKey(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });
});

describe('Journal: export and import', () => {
  it('round-trips, counts duplicates and conflicts, refuses invalid files whole', () => {
    const a = new Journal(memory());
    a.save(session('one', '2026-12-01'));
    a.save(session('two', '2026-12-02'));
    const text = a.exportJson();
    expect(JSON.parse(text).sessions.map((s: { id: string }) => s.id)).toEqual(['two', 'one']);

    const b = new Journal(memory());
    b.save(session('two', '2026-12-02', 5));
    expect(b.importJson(text)).toEqual({ added: 1, duplicates: 0, conflicts: 1 });
    const again = b.importJson(JSON.stringify(a.list()));
    expect(again).toEqual({ added: 0, duplicates: 1, conflicts: 1 });
    expect(b.get('two')?.totals.reps).toBe(5);

    expect(() => b.importJson('nope')).toThrow('not JSON');
    expect(() => b.importJson('{}')).toThrow('no trainings');
    expect(() => b.importJson('null')).toThrow('no trainings');
    const invalid = JSON.stringify([session('three', '2026-12-03'), { id: 'bad' }]);
    expect(() => b.importJson(invalid)).toThrow('Import refused: record 1');
    expect(b.get('three')).toBeUndefined();
  });
});
