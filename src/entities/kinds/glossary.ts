import {
  GLOSSARY, GROUP_NAME, type GlossaryEntry, type GlossaryGroup,
} from '../../analysis/glossary';
import { GRADES, RANKS } from '../../analysis/grading';
import { METRICS } from '../../biomech/metrics';
import { t } from '../../i18n/t';
import { docUrl } from '../../ui/glossary';
import { href } from '../../ui/router';
import { journalRank } from '../../ui/stats';
import { constantPiece, isConstant, namedPieces, refsOf } from '../derive';
import { gradedRunning, series, TERM_SERIES, trainingGrade, trainingScore } from '../journal';
import { constantChart, metricChart } from '../live';
import type { ChartSpec, Context, Entity, Kind, Rel, Section } from '../types';
import { commas, entity } from './make';
import { glossaryKindId, glossaryRef } from './refs';

/**
 * The glossary's own groups as kinds: measures (the technique score and its parts), grades,
 * ranks, the words of training (Pojmy), and any group the glossary gains later. Techniques and
 * faults have richer kinds of their own; their glossary entries resolve to those.
 */
const RICHER: readonly GlossaryGroup[] = ['technique', 'fault'];

const ONE: Partial<Record<string, string>> = {
  measure: 'Měření', grade: 'Známka', rank: 'Hodnost', term: 'Pojem',
};

const INTRO: Partial<Record<string, string>> = {
  measure: 'Jak aplikace hodnotí údery: technické skóre a jeho části, tempo a čas v gardě. '
    + 'U každého měření najdeš, jak se počítá, jeho prahy a kde přestává platit.',
  grade: 'Školní známky kola podle průměrného technického skóre úderů. Stránka říká, kolik '
    + 'bodů známka chce a kdy jsi ji dostal.',
  rank: 'Hodnosti podle počtu hodnocených úderů a formy posledních tréninků. Stránka říká, '
    + 'co hodnost chce a kolik ti chybí.',
  term: 'Slova tréninku a měření, která aplikace používá všude: opakování, série, kolo, bod '
    + 'těla, odezva. Každý pojem s tím, jak ho aplikace počítá.',
};

/** Journal series by glossary entry: what the journal can say about it. */
function chartsOf(e: GlossaryEntry): ChartSpec[] {
  if (e.id === 'score') {
    return [{ type: 'journal', title: 'Technické skóre po trénincích', unit: 'bodů',
      points: (s) => series(s, trainingScore) }];
  }
  const grade = GRADES.find((g) => `grade-${g.grade}` === e.id);
  if (grade) {
    return [{ type: 'journal', title: `Tréninky se známkou ${grade.grade}`, unit: 'bodů',
      points: (s) => series(s.filter((x) => trainingGrade(x) === grade.grade), trainingScore) }];
  }
  const rank = RANKS.find((r) => `rank-${r.id}` === e.id);
  if (rank) {
    return [{ type: 'journal', title: `Hodnocené údery na cestě k hodnosti ${rank.name}`,
      unit: 'úderů', points: gradedRunning }];
  }
  const term = TERM_SERIES[e.id];
  const same = METRICS.some((m) => m.id === e.id && m.source === 'kernel');
  return [
    ...(same ? metricChart(e.name, [e.id]) : []),
    ...constantChart(`${e.name}: prahy na ukázkovém sportovci`, e.constants.filter(isConstant)),
    ...(term ? [{ type: 'journal' as const, title: `${e.name}: tvoje tréninky`, unit: term.unit,
      points: (s: Context['sessions']) => series(s, term.value) }] : []),
  ];
}

/** What the journal still lacks for a rank: the same count the overview's rank card makes. */
function rankSections(e: GlossaryEntry, ctx: Context): Section[] {
  const rank = RANKS.find((r) => `rank-${r.id}` === e.id);
  if (!rank) return [];
  const { punches, form } = journalRank([...ctx.sessions]);
  const left = (need: number, have: number, unit: string) => [need > have
    ? `máš ${have} z ${need}, chybí ${need - have} ${unit}` : `splněno (${have} z ${need})`];
  return [{ id: 'missing', title: 'Kolik ti chybí', blocks: [
    { t: 'facts', rows: [
      ['Hodnocené údery', left(rank.punches, punches, 'úderů')],
      ['Forma', left(rank.form, form ?? 0, 'bodů')],
    ] },
    { t: 'p', parts: ['Počítá se z deníku v tomto prohlížeči; tréninky ukázkového sportovce ne.'] },
  ] }];
}

function glossaryEntity(e: GlossaryEntry, ctx: Context): Entity {
  const kind = glossaryKindId(e.group);
  const rels: Rel[] = [
    ...e.related.map((id) => glossaryRef(id)).filter((r): r is NonNullable<typeof r> => r !== null)
      .map((r) => ({ ...r, via: 'souvisí' })),
    ...refsOf('constant', e.constants.filter(isConstant), 'rozhoduje práh'),
    ...refsOf('budget', e.budgets ?? [], t('budgets.via.budget')),
  ];
  return entity({
    kind,
    id: e.id,
    title: e.name,
    ...(e.en ? { en: e.en } : {}),
    summary: e.text,
    badges: e.reliability ? [{ text: e.reliability === 'stable' ? 'spolehlivé'
      : 'experimentální', tone: e.reliability === 'stable' ? 'lime' : 'yellow' }] : [],
    facet: e.reliability === 'experimental' ? 'Experimentální'
      : e.constants.length ? 'S prahy z kódu' : 'Bez prahů',
    sections: [
      ...rankSections(e, ctx),
      ...(e.signal ? [{ id: 'signal', title: 'Jak to aplikace počítá', blocks: [
        { t: 'p' as const, parts: namedPieces(e.signal, e.constants) }] }] : []),
      ...(e.limits ? [{ id: 'limits', title: 'Kde to přestává platit', blocks: [
        { t: 'note' as const, tone: 'warn' as const, parts: [e.limits] }] }] : []),
      { id: 'source', title: 'Odkud to je', blocks: [
        { t: 'facts', rows: [
          ['Soubor', [e.source]],
          ...(e.constants.length ? [['Prahy', commas(e.constants.filter(isConstant)
            .map(constantPiece))]] as Array<[string, ReturnType<typeof commas>]> : []),
        ] },
        { t: 'links', links: e.docs.map((d) => ({ label: d.replace(/^docs\//, '')
          .replace('#', ' § '), href: docUrl(d), external: true })) },
      ] },
    ],
    rels,
    charts: () => chartsOf(e),
    ...(e.figure ? { figure: e.figure, hook: { key: `${kind}:${e.id}`, motion: e.figure.motion } }
      : {}),
    pages: [{ label: 'Heslo ve slovníku', href: href('/slovnik', { term: e.id }) }],
    keywords: [e.id, ...e.constants],
  });
}

/** One kind per glossary group that no richer kind holds, in the glossary's order. */
export function glossaryKinds(): Kind[] {
  const groups = (Object.keys(GROUP_NAME) as GlossaryGroup[]).filter((g) => !RICHER.includes(g));
  return groups.map((g): Kind => {
    const id = glossaryKindId(g);
    return {
      id,
      title: GROUP_NAME[g],
      one: ONE[id] ?? GROUP_NAME[g],
      source: 'src/analysis/glossary.ts',
      intro: INTRO[id] ?? `Hesla skupiny ${GROUP_NAME[g]} ze slovníku aplikace.`,
      howTo: [
        'Přečti si shrnutí: co heslo znamená a k čemu ho aplikace potřebuje.',
        'Rozbal „Jak to aplikace počítá“ a „Kde to přestává platit“.',
        'Klepni na práh a uvidíš jeho hodnotu i řádek v kódu.',
        { needs: 'demo', text: 'Na živém grafu sleduj, kde prahy hesla leží v pohybu.' },
        { needs: 'journal', text: 'Podívej se do grafu z deníku, jak se ti daří.' },
      ],
      method: 'Hesla jsou slovník aplikace (src/analysis/glossary.ts), sestavený z tabulek, na '
        + 'kterých běží rozpoznávání; souvislosti jsou slovníkové odkazy a prahy, které heslo '
        + 'jmenuje.',
      mistakes: [['Číslo v deníku nesedí s tím, co jsem viděl v tréninku.', 'Deník ukládá '
        + 'souhrn za blok tréninku; živá čísla během cviku se neukládají.']],
      list: (ctx) => GLOSSARY.filter((e) => e.group === g).map((e) => glossaryEntity(e, ctx)),
    };
  });
}
