import { describe, expect, it } from 'vitest';
import { GRADES } from '../../src/analysis/grading';
import { COMBOS, TECHNIQUES, type Technique } from '../../src/analysis/techniques';
import { DRILLS, programmeOf, PROGRAMMES } from '../../src/demo/synth';
import { buildWorld } from '../../src/entities/registry';
import { techniqueKindOf } from '../../src/entities/kinds/refs';
import { formatThreshold, quoted, THRESHOLDS } from '../../src/guides/catalogue';
import { COACHING, type Coaching } from '../../src/guides/coaching';
import {
  buildGuide, GROUP_ORDER, GROUP_TITLE, guideOf, guideTexts, stepTechnique, TECHNIQUE_GUIDES,
  validateTechniqueGuides,
} from '../../src/guides/techniques';
import { inSpan, marks, TIMELINE_SPAN } from '../../src/ui/footwork-timeline';
import { library } from '../../src/ui/library';
import { guideBody, numbering } from '../../src/ui/technique-guides';

describe('the technique guides', () => {
  it('give every technique and every combination its own guide, in the table\'s order', () => {
    expect(validateTechniqueGuides()).toEqual([]);
    expect(TECHNIQUE_GUIDES.map((g) => g.id)).toEqual(TECHNIQUES.map((t) => t.id));
    for (const c of COMBOS) expect(guideOf(c.id)?.group).toBe('combo');
    for (const g of TECHNIQUE_GUIDES) {
      expect(GROUP_ORDER).toContain(g.group);
      expect(GROUP_TITLE[g.group]).toBeTruthy();
      expect(g.intro.length).toBeGreaterThan(60);
      expect(g.chain.length).toBeGreaterThan(40);
      expect(g.steps.length).toBeGreaterThanOrEqual(2);
      expect(g.faults.length).toBeGreaterThanOrEqual(2);
      expect(g.drills.length).toBeGreaterThanOrEqual(2);
      expect(g.progression.map((p) => p.level)).toEqual(['beginner', 'intermediate', 'advanced']);
      expect(g.sides.map((s) => s.stance)).toEqual(['orthodox', 'southpaw']);
      expect(g.demo in DRILLS).toBe(true);
    }
    expect(guideOf('nothing')).toBeUndefined();
  });

  it('derive a guide for a new row by itself, and refuse coaching that matches no row', () => {
    const row: Technique = { ...TECHNIQUES.find((t) => t.id === 'jab')!, id: 'superJab',
      name: 'Superdirekt' };
    const guide = buildGuide(row, { ...COACHING, superJab: COACHING.jab });
    expect(guide).toMatchObject({ id: 'superJab', name: 'Superdirekt', numbers: { lead: 1 } });
    expect(guide.steps).toEqual(guideOf('jab')!.steps);
    const coaching: Record<string, Coaching> = { ...COACHING, ghost: COACHING.jab };
    const { slip: _gone, ...missing } = coaching;
    expect(validateTechniqueGuides(missing).sort()).toEqual(['coaching of ghost',
      'no coaching for slip']);
  });

  it('resolve every quoted number to a constant the analysers run with', () => {
    for (const g of TECHNIQUE_GUIDES) {
      for (const name of guideTexts(g).flatMap(quoted)) {
        expect(THRESHOLDS[name], `${g.id}: ${name}`).toBeDefined();
        expect(() => formatThreshold(name)).not.toThrow();
      }
    }
    const broken = { ...COACHING, jab: { ...COACHING.jab, chain: 'pod {NO_SUCH}',
      variants: [{ name: 'x', text: 'y', see: 'nowhere' }] } };
    expect(validateTechniqueGuides(broken).sort()).toEqual([
      'jab: unknown threshold NO_SUCH', 'jab: variant leads to nowhere',
    ]);
    const { FOOT_STILL: _gone, ...rest } = THRESHOLDS;
    expect(validateTechniqueGuides(COACHING, rest))
      .toContain('leadPivot: constant FOOT_STILL is no threshold');
  });

  it('name the hand of each punch in both stances, by its boxing number', () => {
    const jab = guideOf('jab')!;
    expect(jab.numbers).toEqual({ lead: 1 });
    expect(jab.sides[0].text).toContain('přední levou rukou (1)');
    expect(jab.sides[1].text).toContain('přední pravou rukou (1)');
    expect(guideOf('hook')!.sides[0].text)
      .toMatch(/přední levou rukou \(3\), zadní pravou rukou \(4\)/);
    expect(guideOf('overhand')!.sides[0].text).toContain('zadní pravou rukou');
    expect(guideOf('leadPivot')!.sides[1].text).toContain('osou je přední, pravá noha');
    expect(guideOf('rearPivot')!.sides[0].text).toContain('osou je zadní, pravá noha');
    expect(guideOf('stepForward')!.sides[0].text).toContain('přední, levá');
    expect(guideOf('stepBack')!.sides[1].text).toContain('zadní, levá');
    expect(guideOf('stepLeft')!.sides[0].text).toContain('levá noha');
    expect(guideOf('stepRight')!.sides[0].text).toContain('pravá noha');
    expect(guideOf('checkHook')!.sides[0].text).toContain('hák levou rukou');
    expect(guideOf('switchStance')!.sides[1].text).toContain('southpaw do ortodoxního');
    expect(guideOf('southpaw')!.sides[1].text).toContain('tvůj postoj');
    expect(guideOf('southpaw')!.sides[0].text).toContain('zrcadlový');
    expect(guideOf('parry')!.sides[0].text).toContain('přední rukou: levá');
    expect(guideOf('shuffle')!.sides[0].text).toContain('stejně v obou');
  });

  it('spell a combination out punch by punch, linked to each punch\'s guide', () => {
    const g = guideOf('1-2-3')!;
    expect(g.steps.map((s) => s.see)).toEqual(['jab', 'cross', 'hook']);
    expect(g.steps[0].label).toBe('1. 1: direkt přední rukou');
    expect(g.steps[2].label).toMatch(/^3\. 3: přední hák/);
    expect(g.sides[1].text).toContain('1 pravá · 2 levá · 3 pravá');
    expect(guideOf('1-back')!.steps.map((s) => s.see)).toEqual(['jab', 'stepBack']);
    expect(guideOf('1-2-pivot')!.opens).toEqual(['jab', 'cross', 'leadPivot']);
    expect(stepTechnique(6).id).toBe('uppercut');
    expect(stepTechnique('leadPivot').id).toBe('leadPivot');
  });

  it('list the combinations a technique opens, and its steps body part by body part', () => {
    expect(guideOf('jab')!.opens).toEqual(COMBOS.filter((c) => c.seq.includes(1)).map((c) => c.id));
    expect(guideOf('stepBack')!.opens).toEqual(['1-back']);
    expect(guideOf('slip')!.opens).toEqual([]);
    expect(guideOf('cross')!.steps.map((s) => s.label)).toContain('Nohy');
  });

  it('tie the ladder to the grading of punches, and to the combo gap elsewhere', () => {
    const jab = guideOf('jab')!;
    expect(jab.graded).toBe(true);
    expect(jab.progression[2].criteria).toContain(`známka ${GRADES[0].grade}`);
    expect(jab.progression[2].criteria).toContain('{ROTATION_FULL}');
    expect(guideOf('1-2')!.progression[1].criteria).toContain('{COMBO_GAP}');
    expect(guideOf('pendulum')!.progression[1].criteria).toContain('{COMBO_GAP}');
    expect(guideOf('slip')!.graded).toBe(false);
    expect(guideOf('slip')!.progression[0].criteria).toContain('rukama v gardě');
  });

  it('carry what a skeleton needs to play the drill, and a demo that runs it', () => {
    const g = guideOf('leadPivot')!;
    expect(g.motion).toMatchObject({ motion: 'pivots', foot: 'right', feet: true });
    expect(guideOf('southpaw')!.motion.stance).toBe('southpaw');
    expect(guideOf('jab')!.motion).toMatchObject({ stance: 'orthodox', hand: 'left', foot: null, feet: false });
    expect(programmeOf('pivots')).toEqual([{ motion: 'pivots', ms: DRILLS.pivots.cycle * 4 }]);
    expect(programmeOf('footwork')).toBe(PROGRAMMES.footwork);
    expect(programmeOf('nothing')).toBe(PROGRAMMES.demo);
  });

  it('render every step, fault, drill, level and link of every guide', () => {
    const count = (html: string, id: string) => html.split(`data-testid="${id}"`).length - 1;
    for (const g of TECHNIQUE_GUIDES) {
      const html = guideBody(g, 0);
      expect({ id: g.id, steps: count(html, 'tg-step'), faults: count(html, 'tg-fault'),
        drills: count(html, 'tg-drill'), levels: count(html, 'tg-level'),
        variants: count(html, 'tg-variant'), opens: count(html, 'tg-open') })
        .toEqual({ id: g.id, steps: g.steps.length, faults: g.faults.length,
          drills: g.drills.length, levels: g.progression.length, variants: g.variants.length,
          opens: g.opens.length });
      expect(html).not.toMatch(/undefined|NaN|\[object/);
    }
  });

  it('explain the boxing numbers from the table', () => {
    expect(numbering()).toBe('1 direkt přední rukou, 2 direkt zadní rukou, 3 přední hák, '
      + '4 zadní hák, 5 přední zvedák, 6 zadní zvedák');
  });

  it('a move drifts along the live timeline and drops off after its span', () => {
    const moves = [{ t: 1000, move: 'stepLeft' as const }, { t: 9000, move: 'leadPivot' as const }];
    expect(marks(moves, 11_000, ['a', 'b'])).toMatchObject([
      { value: [-10, 0], itemStyle: { color: 'a' } }, { value: [-2, 1], itemStyle: { color: 'b' } },
    ]);
    expect(inSpan(moves, 1000 + TIMELINE_SPAN)).toHaveLength(2);
    expect(inSpan(moves, 1001 + TIMELINE_SPAN)).toEqual([moves[1]]);
    expect(inSpan(moves, 9001 + TIMELINE_SPAN)).toEqual([]);
  });

  it('are one link from every technique\'s page, where the library sends', () => {
    expect(library().find((i) => i.id === 'jab')!.href).toBe('#/k/technique/jab');
    const w = buildWorld({ sessions: [] });
    for (const t of TECHNIQUES) {
      const page = w.rows(techniqueKindOf(t)).find((e) => e.id === t.id)!;
      expect(page.pages?.map((p) => p.href), t.id).toContain(`#/navody?t=${t.id}`);
    }
  });
});
