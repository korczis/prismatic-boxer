import { FAULTS } from '../../analysis/glossary';
import { TECHNIQUES } from '../../analysis/techniques';
import { METRICS } from '../../biomech/metrics';
import { CIRCLE_MS, COMBO_MS, PUSHUP_MS, PROGRAMMES, SQUAT_MS } from '../../demo/synth';
import { FAULT_GUIDES, GUIDES } from '../../guides/catalogue';
import {
  BODY_TEXT, COUNT_WORDS, counted, EXERCISE_NAME, EXERCISE_TAG, FACING_TEXT, FAULT_TEXT,
  JOINT_TEXT,
} from '../../ui/labels';
import { plural } from '../../ui/format';
import { href } from '../../ui/router';
import { JOINT_GROUPS, NEEDS, type JointGroup } from '../../vision/framing';
import { EXERCISES, type Exercise } from '../../vision/types';
import {
  constantPiece, exerciseOfMotion, faultConstants, faultExercises, faultMetric, groupsOf,
  isConstant, isPlank, landmarksOf, metricFits, quotedPieces, refsOf,
} from '../derive';
import { exerciseCount, faultCount, series } from '../journal';
import { chartMetrics, demoChart, metricChart } from '../live';
import type { Entity, Kind, Link, Rel } from '../types';
import { commas, entity } from './make';
import { techniqueKindOf } from './refs';

/** The trainer's demo programmes that play a motion: the reader runs the row's own movement. */
export function demoOf(motion: string, label = 'Spustit ukázku v tréninku'): Link | undefined {
  const name = Object.entries(PROGRAMMES).find(([, p]) => p.some((s) => s.motion === motion))?.[0];
  return name ? {
    label,
    href: href('/trenink', { mode: 'auto', src: 'demo', demo: name, go: '1' }),
  } : undefined;
}

/** One cycle of an exercise's movement (ms): the figure's window; the synthetic athlete's own
 *  periods, two seconds for an exercise it has none for. */
const CYCLE: Partial<Record<Exercise, number>> = {
  pushups: PUSHUP_MS, armCircles: CIRCLE_MS, shadowbox: COMBO_MS, squats: SQUAT_MS,
};
export const cycleOf = (ex: Exercise): number => CYCLE[ex] ?? PUSHUP_MS;

/** The page where the exercise's thresholds can be turned and the analyser watched. */
export const laboratory = (ex: Exercise): Link =>
  ({ label: 'Laboratoř analyzátoru', href: href('/analyzator', { ex }) });

const GROUP_OF_NEED = (ex: Exercise): JointGroup[] => NEEDS[ex].map(([g]) => g);

export const exerciseKind: Kind = {
  id: 'exercise',
  title: 'Cviky',
  one: 'Cvik',
  source: 'src/vision/types.ts',
  intro: 'Cviky, které aplikace pozná kamerou a počítá. Každá stránka shrne, jak postavit '
    + 'kameru, jak cvik provést, podle čeho ho aplikace pozná, které chyby hlídá a jak se ti '
    + 'daří podle deníku.',
  howTo: [
    'Přečti si shrnutí a podívej se na živý graf: ukázkový sportovec cvik právě dělá.',
    'Přepni v grafu veličinu (úhel, rychlost zápěstí …) a sleduj, kde leží prahy chyb.',
    'Rozbal oddíly Kamera, Provedení a Rozpoznání, až budeš cvik zkoušet.',
    'Spusť ukázku v tréninku, nebo otevři celý návod a zapni kameru.',
  ],
  method: 'Seznam cviků je tabulka EXERCISES; ke každému patří návod z katalogu návodů. Chyby '
    + 'se čtou přímo z analyzátoru cviku, techniky podle toho, který cvik trenér pozná v jejich '
    + 'ukázkovém pohybu, a veličiny podle polohy těla (vestoje nebo v planku).',
  mistakes: [
    ['Graf ukazuje jiná čísla než můj trénink.', 'Graf běží na syntetickém sportovci; tvoje čísla '
      + 'jsou v deníku a ve druhém grafu.'],
    ['Cvik se nepočítá.', 'Zkontroluj záběr podle oddílu Kamera: chybí-li kloub, který cvik '
      + 'potřebuje, aplikace nesoudí.'],
  ],
  list: () => EXERCISES.map((ex): Entity => {
    const g = GUIDES[ex];
    const faults = faultExercises();
    const mine = [...faults].filter(([, exs]) => exs.includes(ex)).map(([f]) => f);
    const quoted = [g.camera.place, ...g.form, ...g.recognition, ...g.ar]
      .flatMap((t) => quotedPieces(t)).flatMap((p) => (typeof p === 'object' && 'constant' in p
      ? [p.constant] : []));
    const techniques = TECHNIQUES.filter((t) => exerciseOfMotion(t.figure.motion) === ex);
    const metrics = METRICS.filter((m) => metricFits(m, ex)
      && !['detection', 'kernel'].includes(m.group)
      && (m.group !== 'punch' || techniques.length > 0));
    const rels: Rel[] = [
      ...refsOf('fault', mine, 'hlídá chybu'),
      ...techniques.map((t) => ({ kind: techniqueKindOf(t), id: t.id,
        via: 'pozná techniku' })),
      ...refsOf('joint', GROUP_OF_NEED(ex), 'potřebuje v záběru'),
      ...refsOf('metric', metrics.map((m) => m.id), 'měří'),
      ...refsOf('constant', quoted, 'návod cituje práh'),
    ];
    const word = COUNT_WORDS[ex][2];
    return entity({
      kind: 'exercise',
      id: ex,
      title: EXERCISE_NAME[ex],
      summary: `${BODY_TEXT[g.camera.body]}, ${FACING_TEXT[g.camera.facing]}. Aplikace hlídá `
        + `${counted('fault', mine.length)}${techniques.length ? ` a pozná ${plural(
          techniques.length, 'techniku', 'techniky', 'technik')}` : ''}.`,
      badges: [{ text: EXERCISE_TAG[ex], tone: 'lime' }],
      facet: EXERCISE_TAG[ex],
      sections: [
        { id: 'camera', title: 'Kamera a záběr', blocks: [
          { t: 'p', parts: quotedPieces(g.camera.place) },
          { t: 'facts', rows: [
            ['Záběr', [BODY_TEXT[g.camera.body]]],
            ['Natočení', [FACING_TEXT[g.camera.facing]]],
            ['Poloha těla', [isPlank(ex) ? 'v planku (vleže)' : 'vestoje']],
            ['Klouby v záběru', GROUP_OF_NEED(ex).map((j, i) => ({ ref: { kind: 'joint', id: j },
              text: `${i ? ', ' : ''}${JOINT_TEXT[j]}` }))],
          ] },
        ] },
        { id: 'form', title: 'Jak cvik provést', blocks: [
          { t: 'list', ordered: true, items: g.form.map(quotedPieces) }] },
        { id: 'recognition', title: 'Jak ho aplikace pozná', blocks: [
          { t: 'list', items: g.recognition.map(quotedPieces) }] },
        { id: 'overlay', title: 'Co ukazuje překryv kamery', blocks: [
          { t: 'list', items: g.ar.map(quotedPieces) }] },
        { id: 'faults', title: 'Chyby a jejich oprava', blocks: [
          { t: 'list', items: mine.map((f) => [{ ref: { kind: 'fault', id: f },
            text: FAULTS.find((x) => x.id === f)?.name ?? f }, ': ',
          ...quotedPieces(FAULT_GUIDES[f as keyof typeof FAULT_GUIDES]?.fix ?? '')]) }] },
      ],
      rels,
      charts: () => [
        ...demoChart(`${EXERCISE_NAME[ex]}: ukázkový sportovec živě`, g.motion, chartMetrics(ex)),
        { type: 'journal', title: `${EXERCISE_NAME[ex]} v deníku`, unit: word,
          points: (s) => series(s, (x) => exerciseCount(x, ex)) },
      ],
      figure: { motion: g.motion, from: 0, to: cycleOf(ex), hand: null },
      hook: { key: `exercise:${ex}`, motion: g.motion,
        joints: GROUP_OF_NEED(ex).flatMap((j) => JOINT_GROUPS[j]) },
      image: `guides/${ex}.svg`,
      pages: [{ label: 'Celý návod', href: href('/navody', { ex }) },
        { label: 'Trénink s kamerou', href: href('/trenink', { mode: 'single', ex }) },
        laboratory(ex)],
      demo: demoOf(g.motion),
      keywords: [ex, EXERCISE_TAG[ex], word],
    });
  }),
};

export const faultKind: Kind = {
  id: 'fault',
  title: 'Chyby',
  one: 'Chyba',
  source: 'src/analysis/glossary.ts',
  intro: 'Chyby formy, které analyzátory hlásí během cviku. Stránka chyby říká, co přesně ji '
    + 'spustí, s jakým prahem, jak ji opravit, jak vypadá pohyb na ukázkovém sportovci a kdy se '
    + 'ti naposledy stala.',
  howTo: [
    'Přečti si, proč aplikace chybu hlásí: pravidlo a práh s hodnotou z kódu.',
    { needs: 'demo', text: 'Na živém grafu sleduj veličinu, která chybu prozradí, a čáru prahu.' },
    'Pusť si obrázek; popisek říká, jestli ukazuje chybu, nebo správné provedení.',
    'Podívej se do grafu z deníku, jestli chyby ubývá, a zkus opravu v dalším tréninku.',
  ],
  method: 'Seznam chyb je tabulka FAULTS a návody FAULT_GUIDES; ke kterému cviku chyba patří, '
    + 'říká analyzátor sám. Veličina, která chybu měří, je úhel jádra se stejnými třemi '
    + 'klouby, jaké jmenuje návod chyby; když žádný úhel nesedí, chybu měří analyzátor přímo.',
  mistakes: [
    ['Chyba se hlásí, i když cvik dělám dobře.', 'Zkontroluj záběr: úhel ke kameře zkracuje '
      + 'klouby a práh pak sedí jinak. Kliky snímej z boku.'],
    ['Graf deníku je prázdný.', 'Chyba se ti zatím nestala, nebo jsi netrénoval s kamerou: '
      + 'ruční zápis chyby nezná.'],
  ],
  list: () => {
    const owners = faultExercises();
    return [...owners.keys()].map((id): Entity => {
      const row = FAULTS.find((f) => f.id === id);
      const guide = FAULT_GUIDES[id as keyof typeof FAULT_GUIDES];
      const exs = owners.get(id)!;
      const metric = faultMetric(id);
      const constants = faultConstants(id).filter(isConstant);
      const motion = guide?.motion ?? GUIDES[exs[0]].motion;
      const joints = guide ? landmarksOf(guide.joints) : [];
      return entity({
        kind: 'fault',
        id,
        title: row?.name ?? id,
        summary: row?.text ?? FAULT_TEXT[id as keyof typeof FAULT_TEXT] ?? id,
        badges: exs.map((e) => ({ text: EXERCISE_NAME[e], tone: 'gray' as const })),
        facet: EXERCISE_NAME[exs[0]],
        sections: [
          ...(guide ? [
            { id: 'why', title: 'Proč to aplikace hlásí', blocks: [
              { t: 'p' as const, parts: quotedPieces(guide.why) }] },
            { id: 'fix', title: 'Jak to opravit', blocks: [
              { t: 'p' as const, parts: quotedPieces(guide.fix) },
              { t: 'note' as const, tone: 'info' as const, parts: ['Během cviku to aplikace '
                + `řekne krátce: „${FAULT_TEXT[id as keyof typeof FAULT_TEXT]}“.`] }] },
          ] : []),
          { id: 'measure', title: 'Čím se měří', blocks: [
            { t: 'facts', rows: [
              ['Rozhoduje', [row?.source ?? '']],
              ['Prahy', commas(constants.map(constantPiece))],
              ['Veličina', metric ? [{ ref: { kind: 'metric', id: metric.id },
                text: `${metric.label} (${metric.symbol})` }]
                : ['Analyzátor ji počítá sám; žádný úhel jádra jí neodpovídá.']],
              ['Klouby', commas(groupsOf(joints).map((j) => ({ ref: { kind: 'joint', id: j },
                text: JOINT_TEXT[j] })))],
            ] }] },
        ],
        rels: [
          ...refsOf('exercise', exs, 'objevuje se při'),
          ...(metric ? [{ kind: 'metric', id: metric.id, via: 'měří ji' }] : []),
          ...refsOf('constant', constants, 'rozhoduje práh'),
          ...refsOf('joint', groupsOf(joints), 'týká se kloubu'),
        ],
        charts: () => [
          ...demoChart(`${guide?.motion ? row?.name ?? id : 'Správné provedení'}: ${
            metric?.label} na ukázce`, motion, metric ? [metric.id] : [], constants),
          { type: 'journal', title: 'Kolikrát se ti stala', unit: 'krát',
            points: (s) => series(s, (x) => faultCount(x, id)) },
        ],
        figure: { motion, from: 0, to: cycleOf(exs[0]), hand: null },
        ...(guide?.motion ? {} : { figureNote: 'Tuhle chybu ukázkový sportovec nehraje: obrázek '
          + 'ukazuje správné provedení, se kterým se porovnej.' }),
        hook: { key: `fault:${id}`, motion, joints },
        pages: [{ label: 'Chyba v návodu', href: `${href('/navody', { ex: exs[0] })}` },
          { label: 'Heslo ve slovníku', href: href('/slovnik', { term: id }) },
          laboratory(exs[0])],
        demo: demoOf(motion, guide?.motion ? 'Spustit ukázku chyby v tréninku'
          : 'Spustit správné provedení v tréninku'),
        keywords: [id, FAULT_TEXT[id as keyof typeof FAULT_TEXT] ?? ''],
      });
    });
  },
};

/** The angles, speeds, forces and energies the kernel reads at a joint group, those measured at
 *  the joint itself before those it only takes part in. */
function jointMetrics(j: JointGroup): string[] {
  const at = (joints: readonly number[]) => joints.some((i) => JOINT_GROUPS[j].includes(i));
  return METRICS.filter((m) => m.source === 'kernel' && at(m.joints)
    && (/Angle$/.test(m.id) || ['speed', 'force', 'energy'].includes(m.chart ?? '')))
    .sort((a, b) => Number(at(b.joints.slice(0, 2))) - Number(at(a.joints.slice(0, 2))))
    .map((m) => m.id);
}

export const jointKind: Kind = {
  id: 'joint',
  title: 'Klouby',
  one: 'Kloub',
  source: 'src/vision/framing.ts',
  intro: 'Skupiny bodů těla, které model pózy hledá a aplikace čte. U každé uvidíš, které '
    + 'cviky ji potřebují v záběru, které veličiny z ní počítají a kterých chyb se týká.',
  howTo: [
    'Zjisti, které cviky tento kloub potřebují v záběru kamery.',
    { needs: 'demo', text: 'Na živém grafu sleduj, co z něj jádro měří; veličinu můžeš přepnout.' },
    'Projdi veličiny, které z něj jádro počítá, a otevři tu, která tě zajímá.',
    'Když aplikace kloub nevidí, posuň kameru tak, aby byl v obraze celý pohyb.',
  ],
  method: 'Skupiny kloubů jsou tabulka JOINT_GROUPS ze záběru (framing.ts); vztahy se odvozují '
    + 'z bodů, které potřebuje každá veličina, chyba a cvik.',
  mistakes: [['Kloub je v obraze, a přesto se nepočítá.', 'Model mu musí věřit aspoň na '
    + 'polovinu (viditelnost); světlo zezadu a volné oblečení jistotu snižují.']],
  list: () => (Object.keys(JOINT_GROUPS) as JointGroup[]).map((j): Entity => entity({
    kind: 'joint',
    id: j,
    title: JOINT_TEXT[j],
    summary: `${JOINT_TEXT[j]}: ${JOINT_GROUPS[j].length === 2 ? 'levý a pravý bod'
      : 'jeden bod'} modelu pózy (${JOINT_GROUPS[j].join(', ')}).`,
    facet: JOINT_GROUPS[j].length === 2 ? 'Párové' : 'Jednotlivé',
    sections: [{ id: 'landmarks', title: 'Body modelu', blocks: [{ t: 'facts', rows:
      [['Indexy MediaPipe', [JOINT_GROUPS[j].join(', ')]]] }] }],
    charts: () => metricChart(JOINT_TEXT[j], jointMetrics(j)),
    hook: { key: `joint:${j}`, joints: JOINT_GROUPS[j] },
    keywords: [j],
  })),
};
