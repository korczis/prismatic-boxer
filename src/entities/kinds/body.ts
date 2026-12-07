import * as K from '../../kernel/biomech';
import { SEGMENTS } from '../../kernel/biomech';
import { GLOSSARY } from '../../analysis/glossary';
import { GROUP_NOTES, METRICS, type Metric } from '../../biomech/metrics';
import { GROUPS } from '../../biomech/panel';
import { GUIDES, SOURCES, THRESHOLDS } from '../../guides/catalogue';
import { sourceUrl } from '../../landing/story';
import { CONSTANTS } from '../../ui/glossary';
import { EXERCISE_NAME } from '../../ui/labels';
import { href } from '../../ui/router';
import { EXERCISES, type Exercise } from '../../vision/types';
import {
  cap, constantNames, constantText, groupsOf, linesFor, metricFits,
} from '../derive';
import type { Entity, Kind } from '../types';
import { entity } from './make';
import { boxingExercises } from './training';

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

/** The exercises during which a metric means something. */
export function metricExercises(m: Metric): Exercise[] {
  return EXERCISES.filter((ex) => metricFits(m, ex)
    && (m.group !== 'punch' || boxingExercises().includes(ex)));
}

/** A metric's page; its live chart plays the guide motion of the first exercise it fits. */
function metricEntity(m: Metric): Entity {
  const exs = metricExercises(m);
  const seg = SEGMENTS.find((s) => `ke_${s.name}` === m.id);
  const note = GROUP_NOTES[m.group];
  return entity({
    kind: 'metric',
    id: m.id,
    title: `${cap(m.label)} (${m.symbol})`,
    en: m.name,
    summary: `${cap(m.label)} v jednotkách ${m.unit || 'bez jednotky'}, ${m.sided
      ? 'zvlášť pro levou a pravou stranu' : 'jedna hodnota'}; platí ${CONTEXT_TEXT[m.context]}.`
      + `${m.estimate ? ` ${ESTIMATE_TEXT[m.estimate]}` : ''}`,
    badges: [{ text: groupTitle(m.group), tone: 'gray' },
      ...(m.estimate ? [{ text: m.estimate === 'crude' ? 'hrubý odhad' : 'odhad',
        tone: 'yellow' as const }] : [])],
    facet: groupTitle(m.group),
    sections: [
      { id: 'formula', title: 'Vzorec', blocks: [
        { t: 'p', parts: ['Vzorec je zapsaný v tabulce veličin anglicky a čísla v něm jsou '
          + 'konstanty jádra, se kterými aplikace běží:'] },
        { t: 'code', text: m.formula(K) },
      ] },
      { id: 'reading', title: 'Jak číst hodnotu', blocks: [{ t: 'facts', rows: [
        ['Symbol', [m.symbol]],
        ['Jednotka', [m.unit || '–']],
        ['Přesnost', [`${m.digits} desetinných míst`]],
        ['Strany', [m.sided ? 'levá a pravá zvlášť' : 'jedna hodnota']],
        ['Kdy platí', [CONTEXT_TEXT[m.context]]],
        ['Kde ji uvidíš', [ANCHOR_TEXT[m.anchor]]],
        ['Zdroj', [m.source === 'kernel' ? `výstup jádra (pozice ${m.slot})`
          : 'měření stránky (telemetrie)']],
      ] }] },
      { id: 'limits', title: 'Předpoklady a meze', blocks: [
        { t: 'p', parts: [`Skupina ${groupTitle(m.group)} předpokládá (anglicky z tabulky):`] },
        { t: 'code', text: note.assumes },
        { t: 'note', tone: 'warn', parts: ['Meze: ', note.limits] },
      ] },
    ],
    rels: [
      ...exs.map((ex) => ({ kind: 'exercise', id: ex, via: 'platí při' })),
      ...groupsOf(m.joints).map((j) => ({ kind: 'joint', id: j, via: 'počítá z kloubu' })),
      ...(seg ? [{ kind: 'segment', id: seg.name, via: 'energie segmentu' }] : []),
      ...linesFor(m.id).map((l) => ({ kind: 'constant', id: l.name, via: 'práh chyby' })),
    ],
    charts: m.source === 'kernel' && exs.length ? [{
      type: 'demo',
      title: `${cap(m.label)} na ukázce: ${EXERCISE_NAME[exs[0]]}`,
      motion: GUIDES[exs[0]].motion,
      metrics: [m.id],
      lines: { [m.id]: linesFor(m.id) },
      boxing: boxingExercises().includes(exs[0]),
    }] : [],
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
    + 'v tréninku uvidíš a jak se mění na ukázkovém sportovci.',
  howTo: [
    'Přečti si shrnutí: jednotka, strany a kdy veličina platí.',
    'Sleduj živý graf: jádro ji právě počítá z pohybu ukázkového sportovce.',
    'Přepni stranu (levá, pravá) a najeď na křivku pro přesnou hodnotu.',
    'Rozbal „Vzorec“ a „Předpoklady a meze“, než z čísla vyvodíš závěr.',
  ],
  method: 'Řádky jsou tabulka METRICS (src/biomech/metrics.ts, ADR 0009); z ní se generuje i '
    + 'překryv kamery, panely a dokumentace. Graf počítá TypeScriptové dvojče jádra v Rustu nad '
    + 'syntetickým sportovcem, stejnými kroky jako trénink nad kamerou.',
  mistakes: [
    ['Graf ukazuje pomlčku nebo nulu.', 'Veličina v tomto pohybu nic neznamená (třeba údery při '
      + 'klicích) nebo ještě neproběhla celá perioda; počkej pár sekund.'],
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
    'Na živém grafu sleduj kinetickou energii segmentu na ukázkovém sportovci.',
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
    summary: `${cap(s.label)}: ${s.massPct} % hmotnosti těla, těžiště ${s.comPct} % od začátku `
      + `segmentu; při výchozí hmotnosti ${K.DEFAULT_MASS_KG} kg je to ${
        Math.round(s.massPct * K.DEFAULT_MASS_KG * 10) / 1000} kg.`,
    facet: /Left$/.test(s.name) ? 'Levá strana' : /Right$/.test(s.name) ? 'Pravá strana'
      : 'Osa těla',
    badges: [{ text: 'odhad', tone: 'yellow' }],
    sections: [{ id: 'table', title: 'Řádek tabulky de Leva', blocks: [{ t: 'facts', rows: [
      ['Podíl hmotnosti', [`${s.massPct} %`]],
      ['Těžiště od začátku', [`${s.comPct} %`]],
      ['Od bodů', [s.from.join(', ')]],
      ['Do bodů', [s.to.join(', ')]],
    ] }] }],
    rels: [
      ...groupsOf([...s.from, ...s.to]).map((j) => ({ kind: 'joint', id: j, via: 'leží mezi' })),
      ...METRICS.filter((m) => m.id === `ke_${s.name}`)
        .map((m) => ({ kind: 'metric', id: m.id, via: 'energie' })),
    ],
    hook: { key: `segment:${s.name}`, joints: [...new Set([...s.from, ...s.to])] },
    keywords: [s.name],
  })),
};

/** A constant's unit: the guides' own, else the one its comment names in brackets. */
export function unitOf(name: string): string {
  const known = THRESHOLDS[name]?.unit;
  if (known) return { deg: '°', share: 'podíl', ms: 'ms', m: 'm', 'rad/s': 'rad/s' }[known];
  const doc = (SOURCES[name] as { doc?: string } | undefined)?.doc ?? '';
  const m = /\((degrees|ms|m\/s|m|fps|frames)\b/.exec(doc);
  return m ? ({ degrees: '°', frames: 'snímků' } as Record<string, string>)[m[1]] ?? m[1] : '';
}

const fileName = (p: string) => p.replace(/^src\//, '');

export const constantKind: Kind = {
  id: 'constant',
  title: 'Prahy a konstanty',
  one: 'Práh',
  source: 'src/guides/sources.json',
  intro: 'Každé číslo, se kterým rozpoznávání běží: úhly, časy, podíly a vzdálenosti, které '
    + 'rozhodují, jestli se cvik počítá a jestli je chyba. Stránka ukazuje hodnotu, jednotku, '
    + 'komentář z kódu, řádek, kde je definováno, a vše, co na něm závisí.',
  howTo: [
    'Přečti si hodnotu a jednotku.',
    'Rozbal komentář z kódu: říká, co číslo znamená, slovy autora.',
    'Otevři řádek v kódu na GitHubu, chceš-li vidět, jak se používá.',
    'Projdi „Odkazují sem“: techniky, chyby a návody, které na prahu stojí.',
  ],
  method: 'Řádky jsou soubor src/guides/sources.json, který generátor dokumentace odvozuje z '
    + 'exportovaných konstant analyzátorů a záběru; hodnota je načtená z modulu, ne opsaná.',
  mistakes: [['Změnil jsem práh a stránka ukazuje starou hodnotu.', 'Spusť node '
    + 'scripts/readme.mjs: odvodí znovu řádky a komentáře; hodnota se bere z kódu vždy.']],
  list: () => constantNames().map((name): Entity => {
    const src = SOURCES[name] as { path: string; line: number; doc?: string };
    const unit = unitOf(name);
    return entity({
      kind: 'constant',
      id: name,
      title: name,
      summary: `${constantText(name)}${unit && !THRESHOLDS[name] ? ` ${unit}` : ''}: ${
        src.doc || `konstanta z ${fileName(src.path)}`}`,
      facet: fileName(src.path),
      badges: [{ text: fileName(src.path), tone: 'gray' }],
      sections: [
        { id: 'value', title: 'Hodnota', blocks: [{ t: 'facts', rows: [
          ['Hodnota v kódu', [String(CONSTANTS[name])]],
          ['Čte se jako', [constantText(name)]],
          ['Jednotka', [unit || 'bez jednotky (podíl nebo počet)']],
          ['Soubor a řádek', [`${src.path}:${src.line}`]],
        ] }] },
        ...(src.doc ? [{ id: 'doc', title: 'Komentář v kódu', blocks: [
          { t: 'code' as const, text: src.doc }] }] : []),
        { id: 'code', title: 'Kód', blocks: [{ t: 'links', links: [{
          label: `${fileName(src.path)}, řádek ${src.line}`,
          href: `${sourceUrl(src.path)}#L${src.line}`, external: true }] }] },
      ],
      rels: [
        ...EXERCISES.filter((ex) => src.path === `src/analysis/${ex}.ts`)
          .map((ex) => ({ kind: 'exercise', id: ex, via: 'práh analyzátoru cviku' })),
        ...GLOSSARY.filter((e) => e.group === 'term' && e.source === src.path)
          .map((e) => ({ kind: 'term', id: e.id, via: 've stejném souboru' })),
      ],
      keywords: [fileName(src.path), src.doc ?? ''],
    });
  }),
};
