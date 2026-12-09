import { EXERCISE_FILES } from '../../content';
import * as K from '../../kernel/biomech';
import { SEGMENTS } from '../../kernel/biomech';
import { TUNABLES } from '../../analyser/tunables';
import { GLOSSARY } from '../../analysis/glossary';
import { TECHNIQUES, type Technique } from '../../analysis/techniques';
import { hypotheticalText, isHypothetical } from '../../biomech/evidence';
import { GROUP_NOTES, METRICS, type Metric } from '../../biomech/metrics';
import { GROUPS } from '../../biomech/panel';
import { GUIDES } from '../../guides/catalogue';
import { sourceUrl } from '../../landing/story';
import { CONSTANTS } from '../../ui/glossary';
import { cycleOf } from '../../ui/figure';
import { plural } from '../../ui/format';
import { EXERCISE_NAME } from '../../ui/labels';
import { href } from '../../ui/router';
import { EXERCISES } from '../../vision/types';
import { demoSeries } from '../demo';
import {
  cap, constantMetric, constantNames, constantText, decimal, faultConstants, faultExercises,
  groupsOf, isConstant, sourceOf, unitOf,
} from '../derive';
import {
  boxingExercises, constantChart, exerciseOfFile, exercisesOfFile, metricChart, metricExercises,
  motionOfConstant,
} from '../live';
import type { Entity, Kind } from '../types';
import { entity } from './make';
import { techniqueKindOf } from './refs';
import { laboratory } from './training';

/**
 * The biomechanics side: every row of the metric table (ADR 0009), de Leva's body segments the
 * energies are computed over, and every exported threshold of the analysers with its source line.
 */

const ANCHOR_TEXT: Record<Metric['anchor'], string> = {
  joint: 'u kloubu v obraze kamery',
  com: 'u těžiště v obraze kamery',
  meter: 'jako sloupec špičky v rohu obrazu',
  spark: 'jako křivka energie v obrazu',
  panel: 'v panelu vedle obrazu',
  none: 'jen v panelu měření, grafech a dokumentaci',
};

const CONTEXT_TEXT: Record<Metric['context'], string> = {
  standing: 'vestoje (údery, kroužení)',
  plank: 'v planku (kliky); polohu pozná jádro samo z pózy',
  any: 'vždy',
};

const ESTIMATE_TEXT = {
  estimate: 'Odhad: model toho, co kamera nevidí (hmotnosti, síly).',
  crude: 'Hrubý odhad: model postavený na jiném odhadu (metabolický výdej).',
} as const;

const groupTitle = (g: Metric['group']): string => GROUPS.find(([x]) => x === g)?.[1] ?? g;

/** A metric's chart on the motion that moves it most. */
const chartOf = (m: Metric) => metricChart(cap(m.label), [m.id]);

/** Why a metric has no chart, read from the demo athlete: not the kernel's, never measured, or
 *  settled (a mass, a range once it is reached). */
function stillText(m: Metric): string {
  if (m.source !== 'kernel') return 'bez grafu: měří se až v tréninku s kamerou';
  const exs = metricExercises(m);
  const [, v] = demoSeries(GUIDES[exs[0]].motion, boxingExercises().includes(exs[0]), m.id, 0, 12)
    .at(-1)!;
  return v === null ? 'bez grafu: v jeho pohybu se nikdy nezměří'
    : `bez grafu: po chvíli se už nemění (${decimal(v, m.digits)}${m.unit ? ` ${m.unit}` : ''})`;
}

const DIGITS = (n: number): string => (n ? plural(n, 'desetinné místo', 'desetinná místa',
  'desetinných míst') : 'celá čísla');

/** A metric's page; its live chart plays a motion that moves it, or the page says why none. */
function metricEntity(m: Metric): Entity {
  const exs = metricExercises(m);
  const seg = SEGMENTS.find((s) => `ke_${s.name}` === m.id);
  const note = GROUP_NOTES[m.group];
  return entity({
    kind: 'metric',
    id: m.id,
    title: `${cap(m.label)} (${m.symbol})`,
    en: m.name,
    summary: `${cap(m.label)} ${m.unit ? `v jednotkách ${m.unit}` : 'bez jednotky'}, ${m.sided
      ? 'zvlášť pro levou a pravou stranu' : 'jedna hodnota'}; platí ${CONTEXT_TEXT[m.context]}.`
      + `${m.estimate ? ` ${ESTIMATE_TEXT[m.estimate]}` : ''}`
      + `${isHypothetical(m) ? ` ${hypotheticalText().cs}.` : ''}`,
    badges: [{ text: groupTitle(m.group), tone: 'gray' },
      // A model of an assumed mass carries the dossier's label beside every number of its page.
      ...(isHypothetical(m) ? [{ text: hypotheticalText().cs, tone: 'yellow' as const }] : []),
      ...(m.estimate ? [{ text: m.estimate === 'crude' ? 'hrubý odhad' : 'odhad',
        tone: 'yellow' as const }] : [])],
    facet: groupTitle(m.group),
    sections: () => [
      { id: 'formula', title: 'Vzorec', blocks: [
        { t: 'p', parts: ['Vzorec je zapsaný v tabulce veličin anglicky a čísla v něm jsou '
          + 'konstanty jádra, se kterými aplikace běží:'] },
        { t: 'code', text: m.formula(K) },
      ] },
      { id: 'reading', title: 'Jak číst hodnotu', blocks: [{ t: 'facts', rows: [
        ['Symbol', [m.symbol]],
        ['Jednotka', [m.unit || '–']],
        ['Přesnost', [DIGITS(m.digits)]],
        ['Strany', [m.sided ? 'levá a pravá zvlášť' : 'jedna hodnota']],
        ['Kdy platí', [CONTEXT_TEXT[m.context]]],
        ['Kde ji uvidíš', [ANCHOR_TEXT[m.anchor]]],
        ['Zdroj', [m.source === 'kernel' ? `výstup jádra (pozice ${m.slot})`
          : 'měření stránky (telemetrie)']],
        ...(chartOf(m).length ? [] : [['Na ukázkovém sportovci', [stillText(m)]] as
          [string, string[]]]),
      ] }] },
      { id: 'limits', title: 'Předpoklady a meze', blocks: [
        { t: 'p', parts: [`Skupina ${groupTitle(m.group)} předpokládá (anglicky z tabulky):`] },
        { t: 'code', text: note.assumes },
        { t: 'p', parts: ['Kde to přestává platit:'] },
        { t: 'code', text: note.limits },
      ] },
    ],
    rels: [
      ...exs.map((ex) => ({ kind: 'exercise', id: ex, via: 'platí při' })),
      ...groupsOf(m.joints).map((j) => ({ kind: 'joint', id: j, via: 'počítá z kloubu' })),
      ...(seg ? [{ kind: 'segment', id: seg.name, via: 'energie segmentu' }] : []),
      ...constantNames().filter((n) => constantMetric(n) === m.id)
        .map((n) => ({ kind: 'constant', id: n, via: 'práh na grafu' })),
    ],
    charts: () => chartOf(m),
    hook: { key: `metric:${m.id}`, joints: m.joints },
    pages: [{ label: 'Živě v tréninku (panel grafů)', href: href('/trenink', { mode: 'auto',
      src: 'demo', panel: 'charts', go: '1' }) }],
    keywords: [m.id, m.name, m.symbol, m.unit, m.group],
  });
}

export const metricKind: Kind = {
  id: 'metric',
  title: 'Veličiny',
  one: 'Veličina',
  source: 'src/biomech/metrics.ts',
  intro: 'Každá veličina biomechaniky, kterou jádro z bodů těla počítá: rychlosti, úhly, síly, '
    + 'energie, kliky a detekce. Stránka ukazuje vzorec, jednotku, kdy veličina platí, kde ji '
    + 'v tréninku uvidíš, a tam, kde ji ukázkový sportovec rozhýbe, i živý graf.',
  howTo: [
    'Přečti si shrnutí: jednotka, strany a kdy veličina platí.',
    { needs: 'demo', text: 'Sleduj živý graf: jádro ji právě počítá z pohybu ukázkového sportovce; '
      + 'najeď na křivku pro přesnou hodnotu.' },
    'Rozbal „Vzorec“ a „Předpoklady a meze“, než z čísla vyvodíš závěr.',
  ],
  method: 'Řádky jsou tabulka METRICS (src/biomech/metrics.ts, ADR 0009); z ní se generuje i '
    + 'překryv kamery, panely a dokumentace. Graf počítá TypeScriptové dvojče jádra v Rustu nad '
    + 'syntetickým sportovcem, stejnými kroky jako trénink nad kamerou.',
  mistakes: [
    ['V tréninku ukazuje pomlčku nebo nulu.', 'Veličina v tomto pohybu nic neznamená (třeba údery '
      + 'při klicích) nebo ještě neproběhla celá perioda; počkej pár sekund.'],
    ['Síla úderu je nízká.', 'Je to síla, která pohne paží ve vzduchu, ne náraz do pytle; '
      + 'porovnávej průměry, ne jednotlivé údery.'],
  ],
  list: () => METRICS.map(metricEntity),
};

export const segmentKind: Kind = {
  id: 'segment',
  title: 'Segmenty těla',
  one: 'Segment',
  source: 'src/kernel/biomech.ts',
  intro: 'Části těla podle tabulky de Leva (1996), ze kterých jádro skládá hmotnost, těžiště a '
    + 'kinetickou energii. Stránka segmentu říká jeho podíl hmotnosti a kde leží jeho těžiště.',
  howTo: [
    'Přečti si podíl hmotnosti a polohu těžiště segmentu.',
    { needs: 'demo', text: 'Na živém grafu sleduj kinetickou energii segmentu na ukázkovém '
      + 'sportovci.' },
    'Otevři klouby, mezi kterými segment leží.',
  ],
  method: 'Řádky jsou tabulka SEGMENTS jádra; hmotnost segmentu je podíl tvé hmotnosti z '
    + 'Nastavení (bez ní výchozí hmotnost jádra).',
  mistakes: [['Energie je odhad.', 'Segmenty jsou průměrné mužské proporce; skutečná stavba '
    + 'těla se liší.']],
  list: () => SEGMENTS.map((s): Entity => entity({
    kind: 'segment',
    id: s.name,
    title: cap(s.label),
    en: s.name,
    summary: `${cap(s.label)}: ${decimal(s.massPct)} % hmotnosti těla, těžiště ${
      decimal(s.comPct)} % od začátku `
      + `segmentu; při výchozí hmotnosti ${K.DEFAULT_MASS_KG} kg je to ${
        decimal((s.massPct * K.DEFAULT_MASS_KG) / 100, 2)} kg.`,
    facet: /Left$/.test(s.name) ? 'Levá strana' : /Right$/.test(s.name) ? 'Pravá strana'
      : 'Osa těla',
    badges: [{ text: 'odhad', tone: 'yellow' }],
    sections: [{ id: 'table', title: 'Řádek tabulky de Leva', blocks: [{ t: 'facts', rows: [
      ['Podíl hmotnosti', [`${decimal(s.massPct)} %`]],
      ['Těžiště od začátku', [`${decimal(s.comPct)} %`]],
      ['Od bodů', [s.from.join(', ')]],
      ['Do bodů', [s.to.join(', ')]],
    ] }] }],
    rels: [
      ...groupsOf([...s.from, ...s.to]).map((j) => ({ kind: 'joint', id: j, via: 'leží mezi' })),
      ...METRICS.filter((m) => m.id === `ke_${s.name}`)
        .map((m) => ({ kind: 'metric', id: m.id, via: 'energie' })),
    ],
    charts: () => metricChart(`${cap(s.label)}: kinetická energie`, [`ke_${s.name}`]),
    hook: { key: `segment:${s.name}`, joints: [...new Set([...s.from, ...s.to])] },
    keywords: [s.name],
  })),
};

const fileName = (p: string) => p.replace(/^src\//, '');

/** What the thresholds of a file that is no exercise's analyser are for. */
const FILE_ROLE: Record<string, string> = {
  'src/analysis/body.ts': 'Počítají s ním analyzátory výpadů, panáků a planku',
  'src/analysis/coach.ts': 'Podle něj trenér pozná, který cvik právě děláš a kdy skončil',
  'src/analysis/defence.ts': 'Patří k rozpoznání obrany',
  'src/analysis/footwork.ts': 'Patří k rozpoznání práce nohou',
  'src/analysis/gate.ts': 'Hlídá, jestli je vstup z kamery dost dobrý na počítání a opravy',
  'src/analysis/grading.ts': 'Patří k hodnocení úderů',
  'src/analysis/quality.ts': 'Hlídá, jestli je signál kamery dost dobrý na hodnocení',
  'src/analysis/stance.ts': 'Patří k rozpoznání postoje',
  'src/vision/framing.ts': 'Podle něj aplikace posuzuje záběr kamery',
};

/** A threshold file no script reads: the app reads it to download the kernel with the scripts. */
const isDownload = (path: string): boolean =>
  path.startsWith('content/thresholds/KERNEL_');

/** What a constant decides, in Czech, from the rows that use it: its knob in the laboratory, the
 *  faults, techniques and glossary entries that name it, else its file's role. */
export function roleOf(name: string): string {
  const knob = EXERCISES.flatMap((ex) => TUNABLES[ex]).find((t) => t.name === name);
  const named = (lead: string, names: string[]) => (names.length
    ? [`${lead}: ${names.join(', ')}`] : []);
  const uses = [
    ...named('Rozhoduje o chybě', [...faultExercises().keys()]
      .filter((f) => faultConstants(f).includes(name))
      .map((f) => GLOSSARY.find((e) => e.id === f)?.name ?? f)),
    ...named('Podle něj aplikace pozná', TECHNIQUES.filter((t) => t.constants.includes(name))
      .map((t) => t.name)),
    ...named('Stojí na něm heslo', GLOSSARY.filter((e) => !['fault', 'technique'].includes(e.group)
      && e.constants.includes(name)).map((e) => e.name)),
  ];
  const { path } = sourceOf(name);
  const ex = exerciseOfFile(path);
  return [...(knob ? [`${knob.label} ${constantText(name)}`] : []), ...(uses.length ? uses
    : [ex ? `Počítá s ním analyzátor cviku ${EXERCISE_NAME[ex]}` : FILE_ROLE[path]
      ?? (isDownload(path) ? 'Řídí stahování jádra, ve kterém běží skripty cviků'
        : `Konstanta z ${fileName(path)}`)])].map((x) => `${x}.`).join(' ');
}

/** For a constant no technique names: the techniques read with other constants of its file. */
function techniquesBeside(name: string): Technique[] {
  if (TECHNIQUES.some((t) => t.constants.includes(name))) return [];
  const { path } = sourceOf(name);
  return TECHNIQUES.filter((t) => t.constants.some((c) => isConstant(c)
    && sourceOf(c).path === path));
}

function constantEntity(name: string): Entity {
  const src = sourceOf(name);
  const ex = exerciseOfFile(src.path);
  const motion = motionOfConstant(name);
  const technique = TECHNIQUES.find((t) => t.constants.includes(name));
  return entity({
    kind: 'constant',
    id: name,
    title: name,
    summary: `Hodnota ${constantText(name)}. ${roleOf(name)}`,
    facet: fileName(src.path),
    badges: [{ text: fileName(src.path), tone: 'gray' }],
    sections: [
      { id: 'value', title: 'Hodnota', blocks: [{ t: 'facts', rows: [
        ['Hodnota v kódu', [String(CONSTANTS[name])]],
        ['Čte se jako', [constantText(name)]],
        ['Jednotka', [unitOf(name)]],
        ['Soubor a řádek', [`${src.path}:${src.line}`]],
      ] }] },
      { id: 'doc', title: 'Komentář v kódu', blocks: [{ t: 'code', text: src.doc }] },
      { id: 'code', title: 'Kód', blocks: [{ t: 'links', links: [{
        label: `${fileName(src.path)}, řádek ${src.line}`,
        href: `${sourceUrl(src.path)}#L${src.line}`, external: true }] }] },
    ],
    rels: [
      ...exercisesOfFile(src.path)
        .map((id) => ({ kind: 'exercise', id, via: 'práh analyzátoru cviku' })),
      ...(isDownload(src.path) ? Object.keys(EXERCISE_FILES)
        .map((id) => ({ kind: 'exercise', id, via: 'čeká na skript cviku' })) : []),
      ...GLOSSARY.filter((e) => e.group === 'term' && e.source === src.path)
        .map((e) => ({ kind: 'term', id: e.id, via: 've stejném souboru' })),
      ...(ex ? [] : techniquesBeside(name)
        .map((t) => ({ kind: techniqueKindOf(t), id: t.id, via: 'patří k rozpoznání' }))),
    ],
    charts: () => constantChart(`${name} na ukázkovém sportovci`, [name]),
    ...(motion ? { figure: technique?.figure ?? { motion, from: 0, to: cycleOf(ex!), hand: null },
      figureNote: technique ? `Práh rozhoduje tady: ${technique.name}.`
        : `Práh rozhoduje v tomto pohybu: ${EXERCISE_NAME[ex!]}.` } : {}),
    hook: { key: `constant:${name}`, ...(motion ? { motion } : {}) },
    pages: ex && TUNABLES[ex].some((t) => t.name === name) ? [laboratory(ex)] : [],
    keywords: [fileName(src.path), src.doc],
  });
}

export const constantKind: Kind = {
  id: 'constant',
  title: 'Prahy a konstanty',
  one: 'Práh',
  source: 'src/guides/sources.json',
  intro: 'Každé číslo, se kterým rozpoznávání běží: úhly, časy, podíly a vzdálenosti, které '
    + 'rozhodují, jestli se cvik počítá a jestli je chyba. Stránka ukazuje hodnotu, jednotku, '
    + 'komentář z kódu, řádek, kde je definováno, a vše, co na něm závisí.',
  howTo: [
    'Přečti si hodnotu, jednotku a o čem práh rozhoduje.',
    { needs: 'demo', text: 'Na živém grafu sleduj, kdy pohyb čárkovanou čáru prahu překročí.' },
    'Rozbal komentář z kódu: říká, co číslo znamená, slovy autora (anglicky).',
    'Otevři řádek v kódu na GitHubu, chceš-li vidět, jak se používá.',
    'Projdi „Souvisí“ a „Odkazují sem“: techniky, chyby a návody, které na prahu stojí.',
  ],
  method: 'Řádky jsou soubor src/guides/sources.json, který generátor dokumentace odvozuje z '
    + 'exportovaných konstant analyzátorů a záběru a ze souborů content/thresholds/; hodnota je '
    + 'načtená z nich, ne opsaná.',
  mistakes: [['Změnil jsem práh a stránka ukazuje starou hodnotu.', 'Spusť node '
    + 'scripts/readme.mjs: odvodí znovu řádky a komentáře; hodnota se bere z kódu vždy.']],
  list: () => constantNames().map(constantEntity),
};
