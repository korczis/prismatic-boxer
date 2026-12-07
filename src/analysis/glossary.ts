import type { Fault } from './coach';
import { GRADES, RANKS, RANK_RECENT, SCORE_PARTS } from './grading';
import { TECHNIQUES, type Reliability, type Technique } from './techniques';

/**
 * The glossary: one entry per technique, fault, metric, grade and rank, built from the tables
 * the analysers run on (TECHNIQUES, SCORE_PARTS, GRADES, RANKS) and the faults below. The app's
 * glossary view, its labels and docs/glossary.md (scripts/readme.mjs) all read this list, so a
 * name or an explanation exists once.
 */
export type GlossaryGroup = 'technique' | 'fault' | 'metric' | 'grade' | 'rank';

export interface GlossaryEntry {
  /** The anchor: #/slovnik?term=<id> in the app, #<id> in docs/glossary.md. */
  id: string;
  group: GlossaryGroup;
  name: string;
  en?: string;
  text: string;
  /** How the app measures or recognises it. */
  signal?: string;
  reliability?: Reliability;
  /** What it cannot tell apart, and why. */
  limits?: string;
  /** Exported thresholds it depends on. */
  constants: readonly string[];
  /** The file that implements it. */
  source: string;
  /** Repository documents (path#anchor) that explain it. */
  docs: readonly string[];
  figure?: Technique['figure'];
  /** Other entries it leads to. */
  related: readonly string[];
}

export const GROUP_NAME: Record<GlossaryGroup, string> = {
  technique: 'Techniky',
  fault: 'Chyby',
  metric: 'Měření',
  grade: 'Známky',
  rank: 'Hodnosti',
};

const REC = 'docs/recognition.md';
const DOC = {
  shadowbox: `${REC}#shadowboxing-shadowboxts`,
  techniques: `${REC}#boxing-techniques-techniquests`,
  defence: `${REC}#defence-defencets`,
  footwork: `${REC}#footwork-and-pivots-footworkts`,
  stance: `${REC}#stance-stancets`,
  grading: `${REC}#grading-gradingts`,
  pushups: `${REC}#push-ups-pushupsts`,
  circles: `${REC}#arm-circles-armcirclests`,
} as const;

/** Form faults: what each one means, and where it is decided. */
export const FAULTS: ReadonlyArray<{ id: Fault; name: string; text: string; source: string;
  constants: readonly string[]; doc: string }> = [
  { id: 'shallow', name: 'Mělký klik', text: 'Loket se v dolní fázi kliku neohnul dost.',
    source: 'src/analysis/pushups.ts', constants: ['PUSHUP_SHALLOW', 'PUSHUP_DOWN'],
    doc: DOC.pushups },
  { id: 'hipsSag', name: 'Propadlá záda', text: 'Boky klesly pod linii ramena–kotníky.',
    source: 'src/analysis/pushups.ts', constants: ['PUSHUP_LINE', 'LINE_VISIBILITY'],
    doc: DOC.pushups },
  { id: 'hipsPike', name: 'Zvednutý zadek', text: 'Boky jsou nad linií ramena–kotníky.',
    source: 'src/analysis/pushups.ts', constants: ['PUSHUP_LINE', 'LINE_VISIBILITY'],
    doc: DOC.pushups },
  { id: 'bentArms', name: 'Pokrčené paže', text: 'Při točení rukama se lokty ohýbají.',
    source: 'src/analysis/armCircles.ts', constants: ['ARMS_STRAIGHT'], doc: DOC.circles },
  { id: 'smallCircles', name: 'Malé kruhy', text: 'Zápěstí opisuje menší kruh, než paže dovolí.',
    source: 'src/analysis/armCircles.ts', constants: ['CIRCLE_RADIUS'], doc: DOC.circles },
  { id: 'guardDown', name: 'Spadlý kryt', text: 'Mezi údery nejsou obě ruce u brady déle, než '
      + 'je tolerance.',
    source: 'src/analysis/shadowbox.ts', constants: ['GUARD_GRACE', 'GUARD_REACH'],
    doc: DOC.shadowbox },
  { id: 'bentPunch', name: 'Nedopnutý úder', text: 'Přímý úder na plném dosahu s lokty pod '
      + 'hranicí propnutí.',
    source: 'src/analysis/shadowbox.ts', constants: ['STRAIGHT_ELBOW'], doc: DOC.shadowbox },
];

const FEET = (t: Technique) => t.group === 'footwork' || t.group === 'pivot';

const sourceOf = (t: Technique): string => (t.group === 'defence'
  ? 'src/analysis/defence.ts'
  : t.group === 'stance' ? 'src/analysis/stance.ts'
    : FEET(t) ? 'src/analysis/footwork.ts' : 'src/analysis/shadowbox.ts');

const docOf = (t: Technique): string => (t.group === 'defence'
  ? DOC.defence : t.group === 'stance' ? DOC.stance : FEET(t) ? DOC.footwork : DOC.techniques);

const relatedOf = (t: Technique): string[] => {
  if (t.seq) {
    // A number is the first technique that carries it (1 is the jab); footwork is its own entry.
    return [...new Set(t.seq.map((n) => (typeof n === 'string' ? n : TECHNIQUES
      .find((x) => Object.values(x.numbers ?? {}).includes(n))!.id)))];
  }
  if (t.group === 'punch') {
    return ['score', ...(t.kind === 'straight' || t.kind === 'bodyStraight' ? ['bentPunch'] : [])];
  }
  if (t.group === 'stance') return TECHNIQUES.filter((x) => x.numbers).map((x) => x.id);
  if (t.footwork === 'switchStance') return ['orthodox', 'southpaw'];
  if (t.footwork === 'checkHook') return ['hook', 'leadPivot'];
  if (FEET(t)) return TECHNIQUES.filter((x) => x.seq?.includes(t.footwork!)).map((x) => x.id);
  return ['guardDown'];
};

export const GLOSSARY: readonly GlossaryEntry[] = [
  ...TECHNIQUES.map((t): GlossaryEntry => ({
    id: t.id,
    group: 'technique',
    name: t.name,
    en: t.en,
    text: t.text,
    signal: t.signal,
    reliability: t.reliability,
    limits: t.limits,
    constants: t.constants,
    source: sourceOf(t),
    docs: [docOf(t), DOC.shadowbox],
    figure: t.figure,
    related: relatedOf(t),
  })),
  ...FAULTS.map((f): GlossaryEntry => ({
    id: f.id,
    group: 'fault',
    name: f.name,
    text: f.text,
    constants: f.constants,
    source: f.source,
    docs: [f.doc],
    related: f.source.endsWith('shadowbox.ts') ? ['score'] : [],
  })),
  {
    id: 'score',
    group: 'metric',
    name: 'Technické skóre',
    en: 'technique score',
    text: 'Body 0 až 100 za každý úder, vážený součet pěti částí. Úder se hodnotí, až se pěst '
      + 'vrátí do gardy.',
    signal: SCORE_PARTS.map((p) => `${p.name} ${Math.round(p.weight * 100)} %`).join(', '),
    limits: 'Měří formu, jak ji vidí kamera, ne sílu ani zásah. Při nízké snímkové frekvenci, '
      + 'pomalé odezvě nebo úderu přímo do kamery se úder počítá, ale nehodnotí.',
    constants: ['SCORE_MIN_FPS', 'SCORE_MAX_LATENCY', 'FORESHORTENED'],
    source: 'src/analysis/grading.ts',
    docs: [DOC.grading],
    related: [...SCORE_PARTS.map((p) => p.id), 'grade-1'],
  },
  ...SCORE_PARTS.map((p): GlossaryEntry => ({
    id: p.id,
    group: 'metric',
    name: p.name,
    text: p.text,
    signal: `Váha ${Math.round(p.weight * 100)} % technického skóre.`,
    reliability: p.experimental ? 'experimental' : 'stable',
    limits: p.experimental,
    constants: p.constants,
    source: p.id === 'cover' ? 'src/analysis/shadowbox.ts' : 'src/analysis/grading.ts',
    docs: [DOC.grading],
    related: ['score'],
  })),
  {
    id: 'ppm',
    group: 'metric',
    name: 'Údery za minutu',
    en: 'punches per minute',
    text: 'Tempo z posledních deseti úderů.',
    constants: [],
    source: 'src/analysis/shadowbox.ts',
    docs: [DOC.shadowbox],
    related: ['score'],
  },
  {
    id: 'guardShare',
    group: 'metric',
    name: 'Čas v gardě',
    en: 'guard share',
    text: 'Podíl času mezi údery, kdy jsou obě ruce u brady.',
    constants: ['GUARD_REACH', 'GUARD_GRACE'],
    source: 'src/analysis/shadowbox.ts',
    docs: [DOC.shadowbox],
    related: ['guardDown', 'cover'],
  },
  ...GRADES.map((g, i): GlossaryEntry => ({
    id: `grade-${g.grade}`,
    group: 'grade',
    name: `Známka ${g.grade}: ${g.name}`,
    text: i === 0
      ? `Průměrné technické skóre kola aspoň ${g.min} bodů.`
      : `Průměrné technické skóre kola od ${g.min} do ${GRADES[i - 1].min - 1} bodů.`,
    constants: [],
    source: 'src/analysis/grading.ts',
    docs: [DOC.grading],
    related: ['score'],
  })),
  ...RANKS.map((r, i): GlossaryEntry => ({
    id: `rank-${r.id}`,
    group: 'rank',
    name: r.name,
    text: `${r.text} ${i === 0 ? '' : `Aspoň ${r.punches} hodnocených úderů za `
      + `celou historii a průměrné skóre aspoň ${r.form} v posledních ${RANK_RECENT} `
      + 'hodnocených trénincích.'}`.trim(),
    constants: ['RANK_RECENT'],
    source: 'src/analysis/grading.ts',
    docs: [DOC.grading],
    related: ['score', ...(RANKS[i + 1] ? [`rank-${RANKS[i + 1].id}`] : [])],
  })),
];

export const entryById = (id: string): GlossaryEntry | undefined =>
  GLOSSARY.find((e) => e.id === id);

/**
 * The glossary entry for a journal detail key or an event label: an entry id itself, or a punch
 * kind (a straight punch is explained by the jab, which names the cross too).
 */
export function termOf(key: string): GlossaryEntry | undefined {
  return entryById(key) ?? entryById(TECHNIQUES.find((t) => t.kind === key)?.id ?? '');
}
