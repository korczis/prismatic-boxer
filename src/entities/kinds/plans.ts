import type { Session } from '../../store/types';
import { duration, longDate, parseDay, timeOf } from '../../ui/format';
import {
  CAMERA_TEXT, counted, countOf, EXERCISE_NAME, FAULT_TEXT, LEVEL_TEXT, PUNCH_TEXT, SOURCE_TEXT,
} from '../../ui/labels';
import { href } from '../../ui/router';
import {
  dayResult, dayTotals, parsePlanRoutineId, planCamera, planRoutineId, PLANS, stepTarget,
  type Plan,
} from '../../workout/plans';
import { decimal, refsOf } from '../derive';
import { blockPoints, series, techniquesOf, trainingGrade, trainingScore } from '../journal';
import type { Context, Entity, Kind, Piece, Rel } from '../types';
import { entity } from './make';
import { techniqueKindOf } from './refs';

/**
 * Plans, their days and the person's trainings. A plan's page wraps the plans view (#/plany),
 * a training's page the history's record (#/historie?session=); they add the relations: which
 * exercises a day holds, which trainings followed it, which faults and techniques a training saw.
 */

/** A plan day's id: the plan's id and the day, 1-based. */
export const planDayId = (plan: Plan, day: number): string => `${plan.id}-${day + 1}`;

const start = (plan: Plan, day: number) =>
  href('/trenink', { mode: 'routine', plan: plan.id, day: String(day + 1) });

const minutes = (s: number) => `${decimal(Math.round(s / 6) / 10)} min`;

function stepLine(plan: Plan, day: number): Piece[][] {
  return plan.days[day].steps.map((s) => {
    const t = stepTarget(s);
    return [{ ref: { kind: 'exercise', id: s.exercise }, text: EXERCISE_NAME[s.exercise] },
      `: ${counted(s.exercise === 'shadowbox' ? 'round' : 'set', t.sets)}${t.reps === null ? ''
        : `, ${countOf(s.exercise, t.reps)}`}`];
  });
}

const PLAN_HOW = [
  'Přečti si, pro koho plán je a jakou kameru potřebuje.',
  'Projdi dny: každý má své zaměření, cviky a cíle.',
  'Spusť trénink dne, nebo otevři plán ve stránce Plány, kde vidíš svůj postup.',
  'Graf z deníku ukazuje, kolik cílů dne jsi v každém tréninku splnil.',
];

export const planKind: Kind = {
  id: 'plan',
  title: 'Plány',
  one: 'Plán',
  source: 'src/workout/plans.json',
  intro: 'Tréninkové plány: krátké řady tréninků, které rostou den po dni. Stránka plánu shrne '
    + 'úroveň, kameru, dny a cíle a vede k tréninku i k tvému postupu.',
  howTo: PLAN_HOW,
  method: 'Plány jsou katalog src/workout/plans.json, ověřený při načtení; součty práce a pauz '
    + 'počítá skutečný sestavovač programu. Postup se čte jen z deníku: trénink plánu nese v '
    + 'záznamu plán a den.',
  mistakes: [['Den se neodškrtl.', 'Den je splněný, až trénink dosáhne všech sérií a opakování; '
    + 'ruční zápis bez plánu se nepočítá.']],
  list: () => PLANS.map((p): Entity => {
    const totals = p.days.map((_, d) => dayTotals(p, d));
    const exercises = [...new Set(p.days.flatMap((d) => d.steps.map((s) => s.exercise)))];
    return entity({
      kind: 'plan',
      id: p.id,
      title: p.name,
      summary: p.summary,
      badges: [{ text: LEVEL_TEXT[p.level], tone: 'lime' },
        { text: CAMERA_TEXT[planCamera(p)], tone: 'gray' }],
      facet: LEVEL_TEXT[p.level],
      sections: [
        { id: 'days', title: 'Dny plánu', blocks: [{ t: 'list', ordered: true, items: p.days
          .map((d, i) => [{ ref: { kind: 'planDay', id: planDayId(p, i) }, text: `Den ${i + 1}` },
            `: ${d.focus} (${minutes(totals[i].workS)} práce)`]) }] },
        { id: 'facts', title: 'Plán v číslech', blocks: [{ t: 'facts', rows: [
          ['Úroveň', [LEVEL_TEXT[p.level]]],
          ['Kamera', [CAMERA_TEXT[planCamera(p)]]],
          ['Dny', [counted('training', p.days.length)]],
          ['Práce celkem', [minutes(totals.reduce((s, t) => s + t.workS, 0))]],
          ['Mezi cviky', [p.confirmBetween ? 'čeká na tvé „připraven“ (rukavice)'
            : 'plyne bez čekání']],
        ] }] },
      ],
      rels: [
        ...p.days.map((_, i) => ({ kind: 'planDay', id: planDayId(p, i), via: 'den plánu' })),
        ...refsOf('exercise', exercises, 'obsahuje cvik'),
      ],
      charts: [{ type: 'journal', title: 'Tréninky podle plánu', unit: 'splněných cílů',
        points: (s) => series(s, (x) => {
          const at = parsePlanRoutineId(x.routineId);
          return at?.plan.id === p.id
            ? dayResult(p, at.day, x).steps.filter((r) => r.met).length : 0;
        }) }],
      pages: [{ label: 'Plán a můj postup', href: href('/plany', { plan: p.id }) },
        { label: 'Začít první den', href: start(p, 0) }],
      keywords: [p.id, p.level, ...p.days.map((d) => d.focus)],
    });
  }),
};

export const planDayKind: Kind = {
  id: 'planDay',
  title: 'Dny plánů',
  one: 'Den plánu',
  source: 'src/workout/plans.json',
  intro: 'Jednotlivé tréninky plánů: zaměření dne, cviky s cíli, kolik je práce a pauz a které '
    + 'tvé tréninky ho plnily.',
  howTo: [
    'Přečti si zaměření dne a cíle každého cviku.',
    'Spusť trénink: sestava dne poběží s odpočtem a zvuky.',
    'Graf z deníku ukazuje tvé tréninky tohoto dne; klepni na trénink v souvislostech.',
  ],
  method: 'Dny jsou dny plánů z katalogu; součty dne počítá sestavovač programu stejně jako '
    + 'trénink. Trénink patří ke dni podle identifikátoru sestavy v záznamu deníku.',
  mistakes: [['Trénink se ke dni nepřiřadil.', 'Spusť ho tlačítkem dne, ne jako vlastní '
    + 'sestavu: jen tak nese záznam plán a den.']],
  list: (ctx: Context) => PLANS.flatMap((p) => p.days.map((d, i): Entity => {
    const t = dayTotals(p, i);
    const mine = ctx.sessions.filter((s) => s.routineId === planRoutineId(p, i));
    return entity({
      kind: 'planDay',
      id: planDayId(p, i),
      title: `${p.name} · den ${i + 1}`,
      summary: d.focus,
      badges: [{ text: LEVEL_TEXT[p.level], tone: 'lime' }],
      facet: p.name,
      sections: [
        { id: 'steps', title: 'Cviky a cíle', blocks: [{ t: 'list', ordered: true,
          items: stepLine(p, i) }] },
        { id: 'totals', title: 'Den v číslech', blocks: [{ t: 'facts', rows: [
          ['Práce', [minutes(t.workS)]],
          ['Pauzy', [minutes(t.restS)]],
          ...(t.reps ? [['Kliky', [countOf('pushups', t.reps)]] as [string, Piece[]]] : []),
          ...(t.squats ? [['Dřepy', [countOf('squats', t.squats)]] as [string, Piece[]]] : []),
        ] }] },
      ],
      rels: [
        { kind: 'plan', id: p.id, via: 'patří do plánu' },
        ...refsOf('exercise', d.steps.map((s) => s.exercise), 'obsahuje cvik'),
        ...mine.map((s) => ({ kind: 'session', id: s.id, via: 'odtrénováno' })),
      ],
      charts: [{ type: 'journal', title: 'Splněné cíle v tréninku dne', unit: 'cílů',
        points: (s) => series(s.filter((x) => x.routineId === planRoutineId(p, i)),
          (x) => dayResult(p, i, x).steps.filter((r) => r.met).length) }],
      pages: [{ label: 'Plán a můj postup', href: href('/plany', { plan: p.id }) }],
      demo: { label: 'Začít trénink dne', href: start(p, i) },
      keywords: [p.id, p.name, d.focus],
    });
  })),
};

/** The techniques a block's recognition details name; a straight punch leads to both it may be. */
const detailRefs = (s: Session): Rel[] => s.blocks.flatMap((b) => Object.entries(b.detail ?? {})
  .filter(([, v]) => v > 0).flatMap(([k]) => techniquesOf(k))
  .map((t) => ({ kind: techniqueKindOf(t), id: t.id, via: 'rozpoznáno' })));

export const sessionKind: Kind = {
  id: 'session',
  title: 'Tréninky',
  one: 'Trénink',
  source: 'src/store/journal.ts',
  personal: true,
  intro: 'Tvoje tréninky z deníku v tomto prohlížeči. Stránka tréninku spojí každý blok s '
    + 'cvikem, chyby s jejich stránkami, rozpoznané techniky, známku a den plánu, ke kterému '
    + 'trénink patří.',
  howTo: [
    'Přečti si souhrn: kdy, jak dlouho a z jakého zdroje.',
    'Graf ukazuje bloky tréninku: opakování, nebo série tam, kde se opakování neměří.',
    'Klepni na chybu nebo techniku v souvislostech a zjisti, jak ji zlepšit.',
    'Celý zápis s možností úprav je v Historii.',
  ],
  method: 'Tréninky jsou záznamy deníku (src/store/journal.ts), uložené jen v tomto prohlížeči; '
    + 'nic se neodesílá. Souvislosti se čtou z bloků záznamu: cvik, chyby, detaily rozpoznání.',
  mistakes: [['Trénink tu chybí.', 'Deník je v každém prohlížeči zvlášť; přenes ho zálohou v '
    + 'Historii.']],
  list: (ctx: Context) => [...ctx.sessions].sort((a, b) => b.startedAt.localeCompare(a.startedAt))
    .map((s): Entity => {
      const plan = parsePlanRoutineId(s.routineId);
      const grade = trainingGrade(s);
      const faults = [...new Set(s.blocks.flatMap((b) => Object.entries(b.faults ?? {})
        .filter(([, v]) => v > 0).map(([f]) => f)))];
      const date = longDate(parseDay(s.day));
      return entity({
        kind: 'session',
        id: s.id,
        title: `${date}, ${timeOf(s.startedAt)}`,
        summary: `${SOURCE_TEXT[s.source] ?? s.source}: ${s.blocks.map((b) => EXERCISE_NAME[
          b.exercise]).join(', ')}; práce ${duration(s.totals.workMs)}${s.totals.workIncomplete
          ? ' (část neměřena)' : ''}, ${counted('set', s.totals.sets)}.`,
        badges: [{ text: SOURCE_TEXT[s.source] ?? s.source, tone: 'gray' },
          ...(grade ? [{ text: `Známka ${grade}`, tone: 'lime' as const }] : [])],
        facet: s.day.slice(0, 7),
        sections: [{ id: 'blocks', title: 'Bloky tréninku', blocks: [{ t: 'list', items:
          s.blocks.map((b) => [{ ref: { kind: 'exercise', id: b.exercise },
            text: EXERCISE_NAME[b.exercise] }, `: ${counted(b.exercise === 'shadowbox' ? 'round'
            : 'set', b.sets)}${b.reps === null ? '' : `, ${b.reps} opakování`}${b.workMs === null
            ? '' : `, práce ${duration(b.workMs)}`}${Object.entries(b.detail ?? {})
            .filter(([k, v]) => v > 0 && PUNCH_TEXT[k]).map(([k, v]) => `, ${PUNCH_TEXT[k]} ${v}`)
            .join('')}${Object.entries(b.faults ?? {}).filter(([, v]) => v > 0)
            .map(([f, v]) => `, ${FAULT_TEXT[f as keyof typeof FAULT_TEXT] ?? f}: ${v}×`)
            .join('')}`]) }] },
          ...(grade !== null ? [{ id: 'grade', title: 'Hodnocení úderů',
            blocks: [{ t: 'facts' as const, rows: [['Průměrné skóre', [`${trainingScore(s)} b`]],
              ['Známka', [{ ref: { kind: 'grade', id: `grade-${grade}` },
                text: String(grade) }]]] as Array<[string, Piece[]]> }] }] : []),
        ],
        rels: [
          ...refsOf('exercise', s.blocks.map((b) => b.exercise), 'cvik v tréninku'),
          ...refsOf('fault', faults, 'chyba v tréninku'),
          ...detailRefs(s),
          ...(plan ? [{ kind: 'planDay', id: planDayId(plan.plan, plan.day), via: 'den plánu' }]
            : []),
          ...(grade ? [{ kind: 'grade', id: `grade-${grade}`, via: 'známka' }] : []),
        ],
        charts: [{ type: 'journal', title: 'Bloky tréninku', unit: 'opakování nebo sérií',
          blocks: true, points: () => blockPoints(s, (b) => EXERCISE_NAME[b.exercise]) }],
        pages: [{ label: 'Zápis v Historii', href: href('/historie', { session: s.id }) },
          { label: 'Den v Historii', href: href('/historie', { day: s.day }) }],
        keywords: [s.day, s.source, ...faults],
      });
    }),
};
