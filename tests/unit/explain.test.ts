import { describe, expect, it } from 'vitest';
import { explainer, SECTION_TITLE, SECTIONS, type PageExplanation } from '../../src/ui/explain';
import { exercisesUsed, plansExplanation, workMinutes } from '../../src/ui/plans-explain';
import { dayTotals, PLANS, planCamera } from '../../src/workout/plans';

const page: PageExplanation = {
  id: 'x',
  intro: 'Úvod <b>',
  howTo: ['krok'],
  elements: [{ term: 'Číslo', meaning: 'význam' }],
  method: 'metoda',
  limits: ['mez'],
  mistakes: [{ mistake: 'chyba', fix: 'oprava' }],
  links: [{ label: 'Odkaz', href: '#/a?b=1&c=2' }],
  example: { text: 'zkus', label: 'Spustit', href: '#/trenink' },
};

describe('the page explainer', () => {
  it('shows the lead and folds every section, escaped', () => {
    const html = explainer(page);
    expect(html).toContain('Úvod &lt;b&gt;');
    expect(html).toContain('#/a?b=1&amp;c=2');
    for (const s of SECTIONS) {
      expect(html).toContain(`data-testid="explain-x-${s}"`);
      expect(html).toContain(SECTION_TITLE[s]);
    }
    expect(html.match(/<details/g)).toHaveLength(SECTIONS.length);
    expect(html).not.toMatch(/<details[^>]*open/);
    expect(html).toContain('Oprava: oprava');
    expect(html).toContain('data-testid="explain-x-run"');
  });
});

describe('the plans explained', () => {
  it('counts what the catalogue holds, not what a sentence says', () => {
    const e = plansExplanation();
    const days = PLANS.reduce((s, p) => s + p.days.length, 0);
    expect(e.intro).toContain(`${days} tréninků`);
    const mins = PLANS.flatMap((p) => p.days.map((_, d) => Math.round(dayTotals(p, d).workS
      / 60)));
    expect(workMinutes(PLANS)).toEqual({ lo: Math.min(...mins), hi: Math.max(...mins) });
    const desk = PLANS.filter((p) => planCamera(p) === 'desk').length;
    expect(e.elements.find((x) => x.term.startsWith('Stůl'))!.meaning)
      .toContain(`${desk} z ${PLANS.length}`);
    expect(exercisesUsed(PLANS).length).toBeGreaterThan(1);
    expect(e.example.href).toContain(`plan=${PLANS[0].id}`);
    expect(e.example.href).toContain('src=demo');
  });

  it('explains one plan with its own numbers', () => {
    const plan = PLANS[PLANS.length - 1];
    const e = plansExplanation(plan);
    expect(e.id).toBe('plan');
    expect(e.intro.startsWith(`${plan.name}:`)).toBe(true);
    expect(e.example.href).toContain(`plan=${plan.id}`);
    const one = { ...plan, days: [plan.days[0]] };
    const m = Math.round(dayTotals(one, 0).workS / 60);
    expect(plansExplanation(one).intro).toContain(`práce ${m} min`);
  });
});

describe('the glossary explained', () => {
  it('counts the glossary itself', async () => {
    const { GLOSSARY } = await import('../../src/analysis/glossary');
    const { glossaryExplanation, groupCounts } = await import('../../src/ui/glossary-explain');
    const e = glossaryExplanation(42);
    expect(groupCounts().reduce((s, [, n]) => s + n, 0)).toBe(GLOSSARY.length);
    expect(e.intro).toContain(`${GLOSSARY.length} hesel v ${groupCounts().length} skupinách`);
    expect(e.intro).toContain('z 42 čísel');
    expect(e.intro).toContain(`${GLOSSARY.filter((x) => x.figure).length} má pohyblivý obrázek`);
    expect(e.example.href).toMatch(/term=.*max=1/);
  });
});

describe('the home page explained', () => {
  it('quotes the goal, the plans, the exercises and the first rank from the code', async () => {
    const { RANKS } = await import('../../src/analysis/grading');
    const { EXERCISES } = await import('../../src/vision/types');
    const { overviewExplanation } = await import('../../src/ui/overview-explain');
    const e = overviewExplanation(4);
    expect(e.intro).toContain('Cíl je 4 dny');
    expect(overviewExplanation(5).intro).toContain('Cíl je 5 dní');
    expect(overviewExplanation(1).intro).toContain('Cíl je 1 den');
    expect(e.intro).toContain(`všech ${EXERCISES.length} cviků`);
    const rank = e.elements.find((x) => x.term === 'Hodnost')!.meaning;
    expect(rank).toContain(`${RANKS[0].name}, chce ${RANKS[0].punches}`);
    expect(rank).toContain(`Hodností je ${RANKS.length}`);
    expect(e.example.href).toContain('src=demo');
  });
});

describe('the settings explained', () => {
  it('quotes every exercise default, the goal and the mass ranges from the code', async () => {
    const { settingsExplanation } = await import('../../src/ui/settings-explain');
    const { settingsLine } = await import('../../src/ui/overview');
    const { EXERCISES } = await import('../../src/vision/types');
    const { DEFAULT_SETTINGS } = await import('../../src/workout/types');
    const { GOAL_DAYS } = await import('../../src/store/journal');
    const { MAX_MASS_KG, MIN_MASS_KG } = await import('../../src/kernel/biomech');
    expect(settingsLine('plank', DEFAULT_SETTINGS))
      .toMatch(/^\d+ séri\S+ · \d+ s · pauza \d+ s$/);
    expect(settingsLine('shadowbox', DEFAULT_SETTINGS)).toMatch(/ kol/);
    const e = settingsExplanation(6);
    expect(e.intro).toContain('6 zvukových signálů');
    for (const ex of EXERCISES) {
      expect(e.elements.some((x) => x.meaning.includes(settingsLine(ex, DEFAULT_SETTINGS))))
        .toBe(true);
    }
    const text = e.elements.map((x) => x.meaning).join(' ');
    expect(text).toContain(`${GOAL_DAYS.min} až ${GOAL_DAYS.max} dní`);
    expect(text).toContain(`${MIN_MASS_KG} až ${MAX_MASS_KG} kg`);
  });
});
