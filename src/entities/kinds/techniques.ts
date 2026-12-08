import { entryById } from '../../analysis/glossary';
import { TECHNIQUES, type Technique } from '../../analysis/techniques';
import { METRICS } from '../../biomech/metrics';
import { DRILLS, type Drill } from '../../demo/synth';
import { stepTechnique } from '../../guides/techniques';
import { EXERCISE_NAME, PUNCH_TEXT } from '../../ui/labels';
import { href } from '../../ui/router';
import { JOINT_GROUPS } from '../../vision/framing';
import { LM } from '../../vision/types';
import {
  constantMetric, constantPiece, decimal, exerciseOfMotion, faultConstants, faultExercises, groupsOf, isConstant,
  namedPieces, refsOf,
} from '../derive';
import { series, techniqueCount, techniquesOf } from '../journal';
import { chartMetrics, demoChart } from '../live';
import type { ChartSpec, Entity, Kind, Rel, Step } from '../types';
import { commas, entity } from './make';
import { glossaryRef, techniqueKindOf } from './refs';
import { demoOf } from './training';

/**
 * The technique kinds, all from TECHNIQUES: a combination, a defence and a stance have a kind of
 * their own; every other group (punches, footwork and pivots) is a technique. How to do it, step
 * by step, is the technique's guide (src/guides/techniques.ts): the page links to
 * `#/navody?t=<id>` instead of describing the technique a second time.
 */

const ROLE = { lead: 'přední ruka', rear: 'zadní ruka' } as const;

/** The techniques a combination is made of: its punches and the footwork that closes it. */
const partsOf = (t: Technique): Technique[] => [...new Set((t.seq ?? []).map(stepTechnique))];

/** The landmark a technique's figure follows: the moving ankle, the working wrist, or the nose. */
const tipOf = ({ figure: { foot, hand } }: Technique): number => {
  if (foot) return foot === 'left' ? LM.lAnkle : LM.rAnkle;
  return hand === 'left' ? LM.lWrist : hand === 'right' ? LM.rWrist : LM.nose;
};

/** How often the journal saw a technique. A stance is not stored; a straight punch is stored
 *  without its hand, so the jab and the cross share one series and say so. */
function journalOf(t: Technique): ChartSpec[] {
  if (t.group === 'stance') return [];
  const same = techniquesOf(t.kind ?? t.id);
  const shared = same.length > 1;
  return [{
    type: 'journal',
    title: shared ? `Údery v deníku: ${PUNCH_TEXT[t.kind!].toLowerCase()}` : `${t.name} v deníku`,
    unit: 'krát',
    points: (s) => series(s, (x) => techniqueCount(x, t)),
    ...(shared ? { note: `Deník je ukládá dohromady a nerozliší: ${same.map((x) => x.name)
      .join(', ')}.` } : {}),
  }];
}

function techniqueEntity(t: Technique): Entity {
  const kind = techniqueKindOf(t);
  const ex = exerciseOfMotion(t.figure.motion);
  const faults = [...faultExercises().keys()]
    .filter((f) => faultConstants(f).some((c) => t.constants.includes(c)));
  const glossary = entryById(t.id);
  const related = (glossary?.related ?? []).map(glossaryRef)
    .filter((r): r is NonNullable<typeof r> => r !== null)
    .map((r): Rel => ({ ...r, via: r.kind === 'fault' ? 'hlídá chybu' : 'souvisí' }));
  const tip = tipOf(t);
  // A sided metric's row names the left joints; its value covers the right hand too.
  const pair = Object.values(JOINT_GROUPS).find((g) => g.includes(tip))!;
  const metrics = METRICS.filter((m) => m.source === 'kernel'
    && m.joints.some((i) => (m.sided ? pair.includes(i) : i === tip))
    && (t.group === 'punch' || m.group !== 'punch'));
  const drill = (DRILLS as Record<string, { cycle: number }>)[t.figure.motion as Drill];
  const numbers = Object.entries(t.numbers ?? {}) as Array<[keyof typeof ROLE, number]>;
  return entity({
    kind,
    id: t.id,
    title: t.name,
    en: t.en,
    summary: t.text,
    badges: [{ text: t.reliability === 'stable' ? 'spolehlivé' : 'experimentální',
      tone: t.reliability === 'stable' ? 'lime' : 'yellow' }],
    facet: t.reliability === 'stable' ? 'Spolehlivé' : 'Experimentální',
    sections: [
      { id: 'signal', title: 'Jak to aplikace pozná', blocks: [
        { t: 'p', parts: namedPieces(t.signal, t.constants) },
        { t: 'facts', rows: [
          ['Prahy', commas(t.constants.filter(isConstant).map(constantPiece))],
          ...(numbers.length ? [['Číslo v boxu', [numbers.map(([r, n]) => `${n} (${ROLE[r]})`)
            .join(', ')]] as [string, string[]]] : []),
          ...(t.seq ? [['Skládá se z', commas(partsOf(t).map((p) => ({
            ref: { kind: techniqueKindOf(p), id: p.id }, text: p.name })))] as [string, never[]]]
            : []),
          ['Cvik', ex ? [{ ref: { kind: 'exercise', id: ex }, text: EXERCISE_NAME[ex] }]
            : ['žádný']],
          ...(drill ? [['Ukázkový dril', [`${t.figure.motion}, opakuje se po ${
            decimal(drill.cycle / 1000)} s`]
          ] as [string, string[]]] : []),
        ] },
      ] },
      { id: 'limits', title: 'Co aplikace nerozliší', blocks: [
        { t: 'note', tone: 'warn', parts: [t.limits] }] },
    ],
    rels: [
      ...(ex ? [{ kind: 'exercise', id: ex, via: 'patří ke cviku' }] : []),
      ...partsOf(t).map((p) => ({ kind: techniqueKindOf(p), id: p.id, via: 'skládá se z' })),
      ...refsOf('constant', t.constants.filter(isConstant), 'rozhoduje práh'),
      ...refsOf('fault', faults, 'sdílí práh s chybou'),
      ...refsOf('joint', groupsOf([tip]), 'sleduje kloub'),
      ...refsOf('metric', metrics.map((m) => m.id), 'měří'),
      ...related.filter((r) => !(r.kind === 'fault' && faults.includes(r.id))),
    ],
    charts: () => [
      ...(ex ? demoChart(`${t.name}: ukázkový sportovec živě`, t.figure.motion,
        chartMetrics(ex).filter((m) => t.group === 'combo' || t.group === 'stance'
          || metrics.some((x) => x.id === m) || t.constants.some((c) => constantMetric(c) === m)),
        t.constants, t.figure.hand === 'right' ? 1 : 0) : []),
      ...journalOf(t),
    ],
    figure: t.figure,
    hook: { key: `${kind}:${t.id}`, technique: t.id, motion: t.figure.motion, joints: [tip] },
    pages: [
      { label: 'Návod krok za krokem', href: href('/navody', { t: t.id }) },
      { label: 'Heslo ve slovníku', href: href('/slovnik', { term: t.id }) },
    ],
    demo: demoOf(t.figure.motion),
    keywords: [t.id, t.en, t.group, ...t.constants],
  });
}

const KIND_TEXT: Record<string, Pick<Kind, 'title' | 'one' | 'intro'>> = {
  technique: { title: 'Techniky', one: 'Technika', intro: 'Údery, kroky a otočky, které '
    + 'shadowbox pozná z bodů těla: jak je provést, podle čeho je aplikace pozná, s jakými '
    + 'prahy, co nerozliší a jak je vidí ukázkový sportovec.' },
  combo: { title: 'Kombinace', one: 'Kombinace', intro: 'Sledy úderů a kroků, které aplikace '
    + 'pojmenuje, když po sobě přijdou dost rychle. Stránka ukazuje, z čeho se kombinace '
    + 'skládá a jak často ji děláš.' },
  defence: { title: 'Obrana', one: 'Obrana', intro: 'Úhyby, krytí a odrazy, které aplikace '
    + 'pozná podle hlavy a rukou. Obrana se nepočítá jako úder, ale zapíše se do deníku.' },
  stance: { title: 'Postoje', one: 'Postoj', intro: 'Boxerské postoje: podle nich aplikace '
    + 'určí, která ruka je přední a která zadní.' },
};

const HOW_TO: Step[] = [
  'Pusť si obrázek: šedě celý pohyb, zeleně dráha ruky, nohy nebo hlavy, posuvníkem projdeš okamžik.',
  { needs: 'demo', text: 'Na živém grafu sleduj, jak techniku čte jádro (rychlost zápěstí, úhel '
    + 'lokte …).' },
  'Rozbal „Jak to aplikace pozná“: pravidlo s prahy, na které klepnutím otevřeš jejich stránku.',
  { needs: 'run', text: 'Spusť ukázku v tréninku a pak to zkus sám před kamerou.' },
];

/** One kind per technique group the table holds, in the table's order. */
export function techniqueKinds(): Kind[] {
  const kinds = [...new Set(TECHNIQUES.map(techniqueKindOf))];
  return kinds.map((id): Kind => ({
    id,
    ...(KIND_TEXT[id] ?? KIND_TEXT.technique),
    source: 'src/analysis/techniques.ts',
    howTo: HOW_TO,
    method: 'Řádky jsou tabulka TECHNIQUES; tu čte i analyzátor shadowboxu, takže stránka '
      + 'popisuje přesně to, co běží. Cvik určí skutečný trenér na ukázkovém pohybu techniky; '
      + 'chyby jsou ty, které sdílejí s technikou práh; veličiny ty, které jádro počítá z '
      + 'kloubu, jehož dráhu obrázek kreslí.',
    mistakes: [
      ['Technika se nepozná.', 'Přečti si „Co aplikace nerozliší“: experimentální techniky stojí '
        + 'na hloubce obrazu a potřebují kameru čelem a celé ruce v záběru.'],
      ['Direkt a direkt zadní rukou se prohazují.', 'Dokud aplikace nepozná postoj, bere levou '
        + 'ruku jako přední. Postav se na chvíli do gardy bokem.'],
    ],
    list: () => TECHNIQUES.filter((t) => techniqueKindOf(t) === id).map(techniqueEntity),
  }));
}
