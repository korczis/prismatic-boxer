import { GLOSSARY } from '../../analysis/glossary';
import { GAUGE_OF } from '../../biomech/evidence';
import {
  BUDGET_FILES, QUALITY_FILES, SOURCE_FILES, shownFrom, type BudgetFile, type Tier,
} from '../../content';
import { t } from '../../i18n/t';
import { refsOf } from '../derive';
import type { Entity, Kind, Rel } from '../types';
import { entity } from './make';
import { glossaryRef } from './refs';

/** What each tier of a budget drives (content/i18n/budgets.json). */
const TIER = (tier: Tier): string => t(`budgets.tier.${tier}`);
const FACET = (tier: Tier): string => t(`budgets.facet.${tier}`);

/** The largest error a budget allows, as a reader says it. */
const limitOf = (b: BudgetFile) => (b.mode === 'relative'
  ? t('budgets.limit.relative', { pct: Math.round(b.value * 100) }) : `±${b.value} ${b.unit}`);

function budgetEntity(b: BudgetFile): Entity {
  const gauges = Object.entries(QUALITY_FILES).filter(([, q]) => q.budget === b.name);
  const exercises = gauges.map(([id]) => id.split('.')[0]);
  const metrics = Object.entries(GAUGE_OF).filter(([, g]) => gauges.some(([id]) => id === g))
    .map(([m]) => m);
  const rels: Rel[] = [
    ...refsOf('exercise', exercises, t('budgets.via.exercise')),
    ...refsOf('metric', metrics, t('budgets.via.metric')),
    ...GLOSSARY.filter((e) => e.budgets?.includes(b.name)).map((e) => glossaryRef(e.id))
      .filter((r): r is NonNullable<typeof r> => r !== null).map((r) => ({ ...r, via: t('budgets.via.glossary') })),
  ];
  const sources = b.sources.map((id) => SOURCE_FILES[id]);
  return entity({
    kind: 'budget',
    id: b.name,
    title: b.name,
    summary: `${limitOf(b)}: ${b.doc}`,
    facet: FACET(b.tier),
    badges: [{ text: FACET(b.tier), tone: b.tier === 'biomech' ? 'yellow' : 'lime' }],
    sections: [
      { id: 'limit', title: t('budgets.section.limit'), blocks: [
        { t: 'facts', rows: [[t('budgets.fact.quantity'), [b.quantity]],
          [t('budgets.fact.holds'), [TIER(b.tier)]], [t('budgets.fact.limit'), [limitOf(b)]],
          [t('budgets.fact.file'), [`content/budgets/${b.name}.json`]]] },
        { t: 'p', parts: [b.doc] },
      ] },
      { id: 'sources', title: t('budgets.section.sources'), blocks: [
        { t: 'list', items: sources.map((s) => [`${s.authors} (${s.year}): ${s.title}. `
          + `${s.venue}.`]) },
        { t: 'links', links: sources.filter((s) => /^https?:/.test(s.url)).map((s) => ({
          label: s.id, href: s.url, external: true })) },
      ] },
      { id: 'gauges', title: t('budgets.section.gauges'), blocks: [
        { t: 'list', items: gauges.map(([id, q]) => {
          const from = shownFrom(q);
          return [`${id}: ${from.fps === null ? t('budgets.gauge.none')
            : t(from.measured ? 'budgets.gauge.measured' : 'budgets.gauge.estimate',
              { fps: from.fps })}`];
        }) },
      ] },
    ],
    rels,
    keywords: [b.name, b.quantity, ...b.sources],
  });
}

export const budgetKind: Kind = {
  id: 'budget',
  title: t('budgets.title'),
  one: t('budgets.one'),
  source: 'content/budgets',
  intro: t('budgets.intro'),
  howTo: [t('budgets.howTo.limit'), t('budgets.howTo.sources'), t('budgets.howTo.gauges')],
  method: t('budgets.method'),
  mistakes: [[t('budgets.mistake.estimate'), t('budgets.mistake.estimateFix')]],
  list: () => Object.values(BUDGET_FILES).map(budgetEntity),
};
