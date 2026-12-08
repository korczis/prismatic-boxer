import { GLOSSARY } from '../../analysis/glossary';
import { GAUGE_OF } from '../../biomech/evidence';
import {
  BUDGET_FILES, QUALITY_FILES, SOURCE_FILES, shownFrom, type BudgetFile, type Tier,
} from '../../content';
import { refsOf } from '../derive';
import type { Entity, Kind, Rel } from '../types';
import { entity } from './make';
import { glossaryRef } from './refs';

/** What each tier of a budget drives, in Czech. */
const TIER: Record<Tier, string> = {
  count: 'počet (pod svou frekvencí se nepočítá)',
  cues: 'opravy techniky (pod svou frekvencí se neopravuje)',
  biomech: 'biomechanické číslo (pod svou frekvencí se skryje)',
};
const FACET: Record<Tier, string> = { count: 'Počet', cues: 'Opravy', biomech: 'Biomechanika' };

/** The largest error a budget allows, as a reader says it. */
const limitOf = (b: BudgetFile) => (b.mode === 'relative'
  ? `±${Math.round(b.value * 100)} % hodnoty` : `±${b.value} ${b.unit}`);

function budgetEntity(b: BudgetFile): Entity {
  const gauges = Object.entries(QUALITY_FILES).filter(([, q]) => q.budget === b.name);
  const exercises = gauges.map(([id]) => id.split('.')[0]);
  const metrics = Object.entries(GAUGE_OF).filter(([, g]) => gauges.some(([id]) => id === g))
    .map(([m]) => m);
  const rels: Rel[] = [
    ...refsOf('exercise', exercises, 'drží se rozpočtu'),
    ...refsOf('metric', metrics, 'ověřeno proti rozpočtu'),
    ...GLOSSARY.filter((e) => e.budgets?.includes(b.name)).map((e) => glossaryRef(e.id))
      .filter((r): r is NonNullable<typeof r> => r !== null).map((r) => ({ ...r, via: 'heslo' })),
  ];
  const sources = b.sources.map((id) => SOURCE_FILES[id]);
  return entity({
    kind: 'budget',
    id: b.name,
    title: b.name,
    summary: `${limitOf(b)}: ${b.doc}`,
    facet: FACET[b.tier],
    badges: [{ text: FACET[b.tier], tone: b.tier === 'biomech' ? 'yellow' : 'lime' }],
    sections: [
      { id: 'limit', title: 'Mez chyby', blocks: [
        { t: 'facts', rows: [['Veličina', [b.quantity]], ['Drží', [TIER[b.tier]]],
          ['Mez', [limitOf(b)]], ['Soubor', [`content/budgets/${b.name}.json`]]] },
        { t: 'p', parts: [b.doc] },
      ] },
      { id: 'sources', title: 'Zdroje', blocks: [
        { t: 'list', items: sources.map((s) => [`${s.authors} (${s.year}): ${s.title}. `
          + `${s.venue}.`]) },
        { t: 'links', links: sources.filter((s) => /^https?:/.test(s.url)).map((s) => ({
          label: s.id, href: s.url, external: true })) },
      ] },
      { id: 'gauges', title: 'Měřidla a od kolika snímků za sekundu platí', blocks: [
        { t: 'list', items: gauges.map(([id, q]) => {
          const from = shownFrom(q);
          return [`${id}: ${from.fps === null ? 'žádná změřená frekvence ho neudrží'
            : `od ${from.fps} snímků/s, ${from.measured ? 'změřeno' : 'odhad'}`}`];
        }) },
      ] },
    ],
    rels,
    keywords: [b.name, b.quantity, ...b.sources],
  });
}

export const budgetKind: Kind = {
  id: 'budget',
  title: 'Rozpočty chyby',
  one: 'Rozpočet chyby',
  source: 'content/budgets',
  intro: 'Kolik se smí každé číslo aplikace mýlit, podle literatury: počet opakování, hloubka, '
    + 'časy a rychlosti. Stránka říká mez, odkud je, a od kolika snímků za sekundu ji aplikace '
    + 'změřeně drží.',
  howTo: [
    'Přečti si mez a co drží: počet, opravy, nebo biomechanické číslo.',
    'Rozbal „Zdroje“: studie, ze kterých mez je.',
    'V „Měřidlech“ uvidíš, od jaké frekvence aplikace mez drží proti syntetické pravdě.',
  ],
  method: 'Řádky jsou soubory content/budgets/ (hodnoty z dokumentu '
    + 'docs/evidence/forensic-biomechanics.md, oddíl 8a); měřidla a frekvence jsou soubory '
    + 'content/quality/, které píše scripts/quality.mjs proti syntetickému sportovci, ne proti '
    + 'lidem.',
  mistakes: [['Frekvence je „odhad“.', 'Žádná změřená frekvence chybu do meze nedostala; číslo se '
    + 'ukazuje od frekvence, kde chyba přestane růst, a nese štítek Odhad.']],
  list: () => Object.values(BUDGET_FILES).map(budgetEntity),
};
