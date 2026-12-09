import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { localized as tr } from '../../src/i18n/t';
import {
  dayLength, FORBIDDEN, isCleared, movesInUse, POSTPARTUM_KEY, postpartumHref, PROGRAMME,
  programmeErrors, recognised, setCleared, statusOf, textsOf, type Programme,
} from '../../src/postpartum/programme';
import {
  DayTimer, minuteRange, playerPhase, postpartumExplanation,
} from '../../src/ui/postpartum';
import { ROUTES } from '../../src/ui/routes';
import { EXERCISES } from '../../src/vision/types';

/** The ids phase 2 builds as Rhai scripts (plan I052, I053), shown as coming until then. */
const PHASE_2 = ['gluteBridge', 'catCow', 'birdDog', 'deadBug', 'clamshell', 'pelvicTilt',
  'sideLegLift', 'childsPose', 'warriorTwo', 'tree'];

const copy = (): Programme => JSON.parse(JSON.stringify(PROGRAMME));

describe('the Po porodu programme data', () => {
  it('is sound: every text a {cs, en} pair, every day of known moves', () => {
    expect(programmeErrors(PROGRAMME)).toEqual([]);
    expect(textsOf(PROGRAMME).length).toBeGreaterThan(100);
  });

  it('refuses a bare string, a half pair, an unknown move and a move left out on purpose', () => {
    const p = copy();
    (p.safety as Record<string, unknown>).confirm = 'jen česky';
    p.lead = { cs: 'x', en: ' ' };
    p.days[0].blocks.push({ move: 'nope', seconds: 0 });
    p.moves.crunch = { ...p.moves.breathing, name: { cs: 'Zkracovačky', en: 'Crunches' } };
    p.moves.odd = { ...p.moves.breathing, kind: 'other' as 'guided', style: 'x', steps: [],
      guide: 'nope' };
    p.leftOut.moves = [];
    p.sources[0].url = 'http://x';
    p.rules.push({ text: { cs: 'a', en: 'b' }, source: 'gone' });
    p.days.push({ ...p.days[0], blocks: [] }, { ...p.days[0] });
    const errors = programmeErrors(p);
    for (const e of ['confirm: a bare string, not a {cs, en} pair', 'lead: not a {cs, en} pair',
      `day ${p.days[0].id}: no move nope`, `day ${p.days[0].id}: nope lasts 0 s`,
      'move crunch: left out on purpose', 'move odd: kind other', 'move odd: no style x',
      'move odd: no steps', 'move odd: no guide nope', 'leftOut must name crunches and sit-ups',
      'source acog-804: not https', 'rule "a": no source gone', `day ${p.days[0].id}: twice`,
      `day ${p.days[0].id}: no blocks`]) {
      expect(errors, e).toContain(e);
    }
    expect(programmeErrors({ ...copy(), days: [] })).toContain('no days');
  });

  it('puts in no crunches or sit-ups, and names them as left out', () => {
    for (const [id, m] of Object.entries(PROGRAMME.moves)) {
      expect(FORBIDDEN.test(`${id} ${m.name.cs} ${m.name.en}`), id).toBe(false);
    }
    const left = PROGRAMME.leftOut.moves.map((m) => m.en).join(' ');
    expect(left).toMatch(/sit-ups/);
    expect(left).toMatch(/crunches/);
  });

  it('links a rule to a source only where a public guideline is named', () => {
    const sourced = PROGRAMME.rules.filter((r) => r.source);
    expect(sourced.length).toBeGreaterThan(0);
    for (const s of PROGRAMME.sources) expect(s.url).toMatch(/^https:\/\/www\.acog\.org\//);
  });

  it('times kalanetika and says why', () => {
    const k = PROGRAMME.moves.kalanetika;
    expect(statusOf(k, 'kalanetika')).toBe('timed');
    expect(k.note!.cs).toMatch(/nespočítá/);
    expect(k.note!.en).toMatch(/cannot count/);
  });
});

describe('what is counted, derived from the scripts', () => {
  it('shows every phase 2 exercise as coming while it has no script', () => {
    for (const id of PHASE_2) {
      expect(PROGRAMME.moves[id], id).toBeDefined();
      expect(existsSync(`content/exercises/${id}.rhai`), id).toBe(false);
      expect(statusOf(PROGRAMME.moves[id], id), id).toBe('coming');
    }
  });

  it('counts an exercise the day its script lands, with no other edit', () => {
    const withScript = recognised({ pushups: {}, gluteBridge: {} });
    expect(statusOf(PROGRAMME.moves.gluteBridge, 'gluteBridge', withScript)).toBe('counted');
    expect(statusOf(PROGRAMME.moves.catCow, 'catCow', withScript)).toBe('coming');
    const counted = movesInUse(PROGRAMME, withScript).filter((m) => m.status === 'counted')
      .map((m) => m.id);
    expect(counted).toContain('gluteBridge');
  });

  it('counts the analysers\' exercises and the scripted ones of today', () => {
    expect(statusOf(PROGRAMME.moves.squats, 'squats')).toBe('counted');
    expect([...recognised()]).toEqual(expect.arrayContaining([...EXERCISES]));
    const uses = movesInUse();
    expect(uses.map((m) => m.status)).toEqual(expect.arrayContaining(['timed', 'counted',
      'coming']));
  });
});

describe('the confirmation', () => {
  it('is one word on this device, taken back by removing it', () => {
    const store = new Map<string, string>();
    const s = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    };
    expect(isCleared(s)).toBe(false);
    setCleared(true, s);
    expect([...store]).toEqual([[POSTPARTUM_KEY, 'cleared']]);
    expect(isCleared(s)).toBe(true);
    setCleared(false, s);
    expect(isCleared(s)).toBe(false);
    expect(POSTPARTUM_KEY.startsWith('boxer.')).toBe(true);
  });
});

describe('the page', () => {
  it('has its route, named by the data, and a link that opens it in pink', () => {
    const r = ROUTES.find((x) => x.path === '/po-porodu')!;
    expect(r.label).toBe(tr(PROGRAMME.title));
    expect(r.blurb).toBe(tr(PROGRAMME.lead));
    expect(postpartumHref('/b/app/')).toBe('/b/app/?theme=ruzova#/po-porodu');
  });

  it('keeps the programme out of the app\'s main bundle: the route table reads only its label',
    () => {
      const routes = readFileSync('src/ui/routes.ts', 'utf8');
      expect(routes).toContain("from '../../content/postpartum/label.json'");
      expect(routes).not.toMatch(/postpartum\/programme/);
      const label = JSON.parse(readFileSync('content/postpartum/label.json', 'utf8'));
      expect(Object.keys(label)).toEqual(['title', 'lead']);
      expect(PROGRAMME.title).toEqual(label.title);
      expect(PROGRAMME.lead).toEqual(label.lead);
      // The programme's own file no longer carries them: one place for each text.
      const data = JSON.parse(readFileSync('content/postpartum/programme.json', 'utf8'));
      expect(data).not.toHaveProperty('title');
      expect(data).not.toHaveProperty('lead');
    });

  it('explains itself with the programme\'s own numbers', () => {
    const e = postpartumExplanation();
    expect(e.intro).toContain(`${PROGRAMME.days.length} dní`);
    expect(e.intro).toContain(minuteRange());
    expect(e.example.href).toBe(`#/po-porodu?day=${PROGRAMME.days[0].id}`);
    const one = { ...copy(), days: [copy().days[0]] };
    expect(minuteRange(one)).toBe(String(Math.round(dayLength(one.days[0]) / 60)));
  });

  it('times a day block by block, skips, and ends', () => {
    const day = PROGRAMME.days[0];
    const t = new DayTimer(day);
    t.tick();
    expect(t.left).toBe(day.blocks[0].seconds);
    t.running = true;
    for (let i = 0; i < day.blocks[0].seconds; i++) t.tick();
    expect(t.index).toBe(1);
    expect(t.left).toBe(day.blocks[1].seconds);
    while (!t.done) t.next();
    expect(t.running).toBe(false);
    expect(t.left).toBe(0);
    t.tick();
    expect(t.done).toBe(true);
  });

  it('changes the player\'s phase on a press or the day\'s end, never on a tick', () => {
    const day = PROGRAMME.days[0];
    expect(playerPhase(null)).toBe('idle');
    const t = new DayTimer(day);
    t.running = true;
    expect(playerPhase(t)).toBe('running');
    t.tick();
    t.next();
    expect(playerPhase(t)).toBe('running');
    t.running = false;
    expect(playerPhase(t)).toBe('paused');
    while (!t.done) t.next();
    expect(playerPhase(t)).toBe('done');
  });
});
