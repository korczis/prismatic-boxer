import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Fault } from '../../src/analysis/coach';
import { LUNGE_DOWN } from '../../src/analysis/lunges';
import { PLANK_LINE } from '../../src/analysis/plank';
import { PUSHUP_DOWN } from '../../src/analysis/pushups';
import { SQUAT_DOWN } from '../../src/analysis/squats';
import { entryById, GLOSSARY, TERMS, termOf } from '../../src/analysis/glossary';
import {
  gradeOf, GRADES, RANKS, rankOf, SCORE_PARTS, scorePunch, sessionScore,
} from '../../src/analysis/grading';
import { ShadowboxAnalyzer } from '../../src/analysis/shadowbox';
import { DEFENCE_KINDS, PUNCH_KINDS, TECHNIQUES } from '../../src/analysis/techniques';
import type { Drill } from '../../src/demo/synth';
import type { Session } from '../../src/store/types';
import { figureSvg } from '../../src/ui/figure';
import { CONSTANTS, detail, docUrl, search } from '../../src/ui/glossary';
import { FAULT_TEXT, PUNCH_TEXT } from '../../src/ui/labels';
import { rankCard } from '../../src/ui/rank';
import { journalRank } from '../../src/ui/stats';
import { detailChips } from '../../src/ui/technique';
import { feed, frames } from './helpers';

const best = { kind: 'straight', elbow: 175, returnMs: 100, rotation: 30, cover: 1, speed: 5 } as const;

describe('technique score', () => {
  it('is 100 for full form, and each part takes away exactly its weight', () => {
    expect(scorePunch(best).score).toBe(100);
    expect(SCORE_PARTS.reduce((s, p) => s + p.weight, 0)).toBeCloseTo(1);
    expect(scorePunch({ ...best, elbow: 110 }).score).toBe(75);
    expect(scorePunch({ ...best, returnMs: null }).score).toBe(80);
    expect(scorePunch({ ...best, rotation: 0 }).score).toBe(80);
    expect(scorePunch({ ...best, cover: 0 }).score).toBe(80);
    expect(scorePunch({ ...best, speed: 1 }).score).toBe(85);
    expect(scorePunch({ ...best, kind: 'hook', elbow: 90 }).parts.extension).toBe(1);
    expect(scorePunch({ ...best, kind: 'hook', elbow: 175 }).parts.extension).toBe(0);
  });

  it('tells a clean athlete from a sloppy one', () => {
    const mean = (d: Drill) => {
      const a = new ShadowboxAnalyzer();
      feed(a, frames(d, 12000));
      const s = a.snapshot();
      expect(s.graded).toBeGreaterThan(5);
      return s.formPoints / s.graded;
    };
    expect(mean('boxOrthodox')).toBeGreaterThan(80);
    expect(Math.abs(mean('boxOrthodox') - mean('boxSouthpaw'))).toBeLessThan(3);
    expect(mean('sloppy')).toBeLessThan(40);
  });

  it('grades a session on the school scale', () => {
    expect([100, 85, 84, 70, 55, 40, 39, 0].map((s) => gradeOf(s).grade))
      .toEqual([1, 1, 2, 2, 3, 4, 5, 5]);
    expect(sessionScore({ graded: 4, formPoints: 310 })).toBe(78);
    expect(sessionScore({ straight: 4 })).toBeNull();
    expect(sessionScore(undefined)).toBeNull();
  });
});

describe('rank', () => {
  const h = (graded: number, score: number) => ({ graded, formPoints: graded * score });

  it('needs both volume and recent form, and nothing without a graded punch', () => {
    expect(rankOf([]).rank).toBeNull();
    expect(rankOf([h(0, 0)]).form).toBeNull();
    expect(rankOf([h(1, 90)]).rank!.id).toBe('novacek');
    expect(rankOf([h(200, 50)]).rank!.id).toBe('ucen');
    expect(rankOf([h(5000, 49)])).toMatchObject({ rank: { id: 'novacek' }, missing: { punches: 0, form: 1 } });
    expect(rankOf([h(9000, 90)])).toMatchObject({ rank: { id: 'mistr' }, next: null, missing: null });
    // Five recent poor sessions outweigh an old good one.
    expect(rankOf([h(9000, 90), ...Array(5).fill(h(100, 60))]).rank!.id).toBe('amater');
  });

  it('is earned by the person, never by the demo athlete', () => {
    const s = (source: Session['source'], graded: number) => ({
      id: source, startedAt: '2026-12-06T08:00:00.000Z', day: '2026-12-06', source, hash: 'x',
      blocks: [{ exercise: 'shadowbox', sets: 1, workMs: 1, restMs: 0, reps: null,
        detail: { graded, formPoints: graded * 90 } }],
      totals: { workMs: 1, restMs: 0, reps: 0, sets: 1, workIncomplete: false },
    }) as Session;
    expect(journalRank([s('demo', 900)]).rank).toBeNull();
    expect(rankCard([s('demo', 900)])).toContain('rank-none');
    expect(journalRank([s('demo', 900), s('camera', 300)])).toMatchObject({ punches: 300, rank: { id: 'ucen' } });
    expect(rankCard([s('camera', 9000)])).toContain('Nejvyšší hodnost');
  });
});

describe('glossary', () => {
  const slug = (x: string) => x.toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, '').replace(/\s/g, '-');

  it('has one entry per technique, fault, metric, grade and rank', () => {
    const ids = GLOSSARY.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const f of Object.keys(FAULT_TEXT) as Fault[]) expect(ids).toContain(f);
    for (const k of [...PUNCH_KINDS, ...DEFENCE_KINDS]) {
      expect(termOf(k), k).toBeDefined();
      expect(PUNCH_TEXT[k], k).toBeTruthy();
    }
    expect(ids.length).toBe(TECHNIQUES.length + Object.keys(FAULT_TEXT).length
      + SCORE_PARTS.length + 4 + GRADES.length + RANKS.length + TERMS.length);
    expect(termOf('nothing')).toBeUndefined();
  });

  it('links only to what exists: files, headings, thresholds and other entries', () => {
    for (const e of GLOSSARY) {
      expect(existsSync(e.source), e.source).toBe(true);
      for (const c of e.constants) expect(CONSTANTS[c], `${e.id}: ${c}`).toBeTypeOf('number');
      for (const r of e.related) expect(entryById(r), `${e.id}: ${r}`).toBeDefined();
      for (const d of e.docs) {
        const [file, anchor] = d.split('#');
        const heads = [...readFileSync(file, 'utf8').matchAll(/^#+ (.+)$/gm)].map((m) => slug(m[1]));
        expect(heads, d).toContain(anchor);
      }
    }
    expect(docUrl('docs/a.md')).toMatch(/docs\/a\.md$/);
    expect(docUrl('docs/a.md#b')).toMatch(/docs\/a\.md#b$/);
  });

  it('explains the words of training and of measuring it, in Czech with the English term', () => {
    expect(TERMS.map((t) => t.id)).toEqual(expect.arrayContaining(['rep', 'set', 'round', 'rest',
      'guard', 'landmark', 'visibility', 'fps', 'latency', 'oneEuro']));
    for (const t of TERMS) {
      expect(t.group).toBe('term');
      expect(t.en, t.id).toBeTruthy();
      expect(t.text.length, t.id).toBeGreaterThan(60);
      expect(t.related.length, t.id).toBeGreaterThan(0);
    }
    expect(search('snimkova', 'term').map((e) => e.id)).toEqual(['fps']);
    expect(search('round', 'term').map((e) => e.id)).toEqual(['round']);
    expect(entryById('hold')!.signal).toContain(`${PLANK_LINE}°`);
    expect(entryById('range')!.signal).toMatch(new RegExp(`${PUSHUP_DOWN}°.*${SQUAT_DOWN}°.*${
      LUNGE_DOWN}°`));
    expect(entryById('rep')!.signal).toMatch(/^Loket pod \d+° a potom znovu nad \d+°\.$/);
  });

  it('says what every technique cannot tell apart', () => {
    for (const t of TECHNIQUES) expect(t.limits.length, t.id).toBeGreaterThan(40);
  });

  it('renders every entry with its limits, thresholds and related entries', () => {
    for (const e of GLOSSARY) {
      const html = detail(e, 0.5, false);
      expect(html).toContain(`data-term="${e.id}"`);
      expect(html.includes('term-limits'), e.id).toBe(Boolean(e.limits));
      for (const r of e.related) expect(html).toContain(`#/slovnik?term=${r}"`);
      expect(html).not.toContain('undefined');
    }
  });

  it('searches without accents, in every word, inside a group', () => {
    expect(search('hak telo', null).map((e) => e.id)).toContain('bodyHook');
    expect(search('SLIP', 'technique').map((e) => e.id)).toContain('slip');
    expect(search('slip', 'rank')).toEqual([]);
    expect(search('', 'grade')).toHaveLength(GRADES.length);
  });

  it('draws each technique from the athlete, and links details to their entry', () => {
    for (const t of TECHNIQUES) {
      const svg = figureSvg(t.figure, { title: t.name });
      expect(svg).toContain('fig-trail');
      expect(svg).not.toContain('NaN');
      expect(figureSvg(t.figure, { title: t.name, at: 0 })).not.toBe(svg);
    }
    const html = detailChips({ straight: 3, left: 3, slip: 0, graded: 2, formPoints: 180, odd: 1 });
    expect(html).toContain('Známka 1 · výborně · 90 b');
    expect(html).toContain('data-term="jab"');
    expect(html).toContain('odd 1');
    expect(html).not.toContain('formPoints');
    expect(detailChips(undefined)).toBe('');
  });
});
