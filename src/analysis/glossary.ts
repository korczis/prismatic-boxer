import { BUDGET_FILES } from '../content';
import { DETECT_HOLD, END_IDLE, type Fault } from './coach';
import { COUNT_MIN_FPS, CUES_MIN_FPS, PROMPT_EVERY } from './gate';
import { GRADES, RANKS, RANK_RECENT, SCORE_PARTS } from './grading';
import { LUNGE_DOWN } from './lunges';
import { PLANK_LINE } from './plank';
import { PUSHUP_DOWN, PUSHUP_UP } from './pushups';
import { SCORE_MAX_LATENCY, SCORE_MIN_FPS } from './quality';
import { SQUAT_DOWN } from './squats';
import { TECHNIQUES, type Reliability, type Technique } from './techniques';
import { LM } from '../vision/types';

/**
 * The glossary: one entry per technique, fault, metric, grade and rank, built from the tables
 * the analysers run on (TECHNIQUES, SCORE_PARTS, GRADES, RANKS) and the faults below. The app's
 * glossary view, its labels and docs/glossary.md (scripts/readme.mjs) all read this list, so a
 * name or an explanation exists once.
 */
export type GlossaryGroup = 'technique' | 'fault' | 'metric' | 'grade' | 'rank' | 'term';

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
  /** The error budgets (content/budgets/) it is held to: each a page with its sources. */
  budgets?: readonly string[];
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
  term: 'Pojmy',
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
  squats: `${REC}#squats-squatsts`,
  lunges: `${REC}#lunges-lungests`,
  jacks: `${REC}#jumping-jacks-jumpingjacksts`,
  plank: `${REC}#plank-plankts`,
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
  { id: 'shallowSquat', name: 'Mělký dřep', text: 'Kolena se v dolní fázi dřepu neohnula, '
      + 'až by stehna byla zhruba vodorovně.',
    source: 'src/analysis/squats.ts', constants: ['SQUAT_SHALLOW', 'SQUAT_DOWN'],
    doc: DOC.squats },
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
  { id: 'lungeShallow', name: 'Mělký výpad', text: 'Přední koleno se ve výpadu neohnulo až '
      + 'k pravému úhlu, nebo zadní koleno nesjelo k zemi.',
    source: 'src/analysis/lunges.ts',
    constants: ['LUNGE_SHALLOW', 'LUNGE_DOWN', 'LUNGE_KNEE_DROP'], doc: DOC.lunges },
  { id: 'kneeForward', name: 'Koleno daleko před kotníkem', text: 'Ve spodní pozici výpadu je přední '
      + 'koleno daleko před kotníkem: krok byl krátký a váha jde na koleno.',
    source: 'src/analysis/lunges.ts', constants: ['LUNGE_KNEE_AHEAD'], doc: DOC.lunges },
  { id: 'kneeValgus', name: 'Koleno padá dovnitř', text: 'Přední koleno uhýbá ve spodní pozici '
      + 'dovnitř od spojnice kyčle a kotníku (valgozita). Posuzuje se jen čelem ke kameře.',
    source: 'src/analysis/lunges.ts', constants: ['LUNGE_VALGUS'], doc: DOC.lunges },
  { id: 'torsoLean', name: 'Náklon trupu ve výpadu', text: 'Trup se ve spodní pozici výpadu '
      + 'odklání od svislice, kterýmkoli směrem, víc, než je tolerance.',
    source: 'src/analysis/lunges.ts', constants: ['LUNGE_LEAN'], doc: DOC.lunges },
  { id: 'armsLow', name: 'Ruce nedošly nad hlavu', text: 'Panák, při kterém se ruce zvedly, '
      + 'ale nedostaly se nad hlavu: nepočítá se.',
    source: 'src/analysis/jumpingJacks.ts', constants: ['JACK_ARMS_UP', 'JACK_ARMS_HALF'],
    doc: DOC.jacks },
  { id: 'feetNarrow', name: 'Nohy zůstaly u sebe', text: 'Panák, při kterém se chodidla '
      + 'nerozjela do stran dost daleko: nepočítá se.',
    source: 'src/analysis/jumpingJacks.ts', constants: ['JACK_FEET_OPEN', 'JACK_FEET_CLOSED'],
    doc: DOC.jacks },
  { id: 'plankSag', name: 'Propadlé boky v planku', text: 'Boky klesly pod linii ramena–kotníky '
      + 'na déle, než je tolerance; výdrž se mezitím nepočítá.',
    source: 'src/analysis/plank.ts', constants: ['PLANK_LINE', 'PLANK_GRACE'], doc: DOC.plank },
  { id: 'plankPike', name: 'Zvednuté boky v planku', text: 'Boky jsou nad linií ramena–kotníky '
      + 'déle, než je tolerance; výdrž se mezitím nepočítá.',
    source: 'src/analysis/plank.ts', constants: ['PLANK_LINE', 'PLANK_GRACE'], doc: DOC.plank },
];

const FEET = (t: Technique) => t.group === 'footwork' || t.group === 'pivot';

const ROUTINE = 'docs/routine.md';

/**
 * The words of training and of measuring it that the app uses everywhere and the tables above
 * do not explain: what a rep, a set or a round is, and what the camera's numbers mean.
 */
export const TERMS: readonly GlossaryEntry[] = [
  { id: 'rep', group: 'term', name: 'Opakování', en: 'rep',
    text: 'Jeden klik: z horní polohy dolů, dokud loket dost neklesne, a zpátky nahoru do '
      + 'propnutí. Klik bez dolní polohy se nepočítá.',
    signal: `Loket pod ${PUSHUP_DOWN}° a potom znovu nad ${PUSHUP_UP}°.`,
    constants: ['PUSHUP_DOWN', 'PUSHUP_UP'], source: 'src/analysis/pushups.ts',
    docs: [DOC.pushups], related: ['shallow', 'set'] },
  { id: 'circle', group: 'term', name: 'Kruh', en: 'arm circle',
    text: 'Jedna celá otáčka natažené paže kolem ramene, dopředu nebo dozadu. Počítá se, až '
      + 'zápěstí oběhne celý kruh.',
    constants: ['CIRCLE_RADIUS', 'CIRCLING_SPEED', 'ARMS_STRAIGHT'],
    source: 'src/analysis/armCircles.ts', docs: [DOC.circles],
    related: ['bentArms', 'smallCircles', 'set'] },
  { id: 'set', group: 'term', name: 'Série', en: 'set',
    text: 'Opakování za sebou bez pauzy. Plán u kliků říká počet v každé sérii (6 + 6 + 5), '
      + 'u točení rukama délku dopředu a dozadu.',
    constants: [], source: 'src/workout/program.ts', docs: [`${ROUTINE}#phases`],
    related: ['rep', 'rest', 'progression'] },
  { id: 'round', group: 'term', name: 'Kolo', en: 'round',
    text: 'Časově vymezený úsek stínového boxu. V zápase trvá kolo tři minuty a po něm je '
      + 'minuta pauzy; plány začínají kratšími koly.',
    constants: [], source: 'src/workout/program.ts', docs: [`${ROUTINE}#phases`],
    related: ['rest', 'ppm', 'guard'] },
  { id: 'rest', group: 'term', name: 'Pauza', en: 'rest',
    text: 'Odpočinek mezi sériemi a koly. Počítá se zvlášť od práce; čekání na potvrzení mezi '
      + 'cviky (nasazení rukavic) se nepočítá do ničeho.',
    constants: [], source: 'src/workout/program.ts', docs: [`${ROUTINE}#phases`],
    related: ['set', 'round'] },
  { id: 'guard', group: 'term', name: 'Garda', en: 'guard',
    text: 'Krytý postoj: obě pěsti u brady, lokty u těla. Z gardy úder vychází a do ní se '
      + 'vrací; teprve návrat do gardy úder dokončí.',
    constants: ['GUARD_REACH', 'GUARD_GRACE'], source: 'src/analysis/shadowbox.ts',
    docs: [DOC.shadowbox], related: ['guardDown', 'guardShare', 'round'] },
  { id: 'recognition', group: 'term', name: 'Rozpoznání cviku', en: 'exercise recognition',
    text: 'Trenér pozná cvik sám: když důkaz pro jeden cvik chvíli vydrží, otevře záznam; když '
      + 'cvik ustane, záznam zavře a uloží do deníku.',
    signal: `Důkaz musí vydržet ${DETECT_HOLD} ms; ${END_IDLE / 1000} s bez cviku záznam `
      + 'zavře.',
    constants: ['DETECT_HOLD', 'END_IDLE'], source: 'src/analysis/coach.ts',
    docs: [`${REC}#which-exercise-coachts`], related: ['landmark', 'journal'] },
  { id: 'landmark', group: 'term', name: 'Bod těla', en: 'landmark',
    text: 'Jeden z 33 bodů, které model MediaPipe Pose najde na těle: nos, ramena, lokty, '
      + 'zápěstí, boky, kolena, kotníky, paty, špičky a další. Analyzátory čtou '
      + `${Object.keys(LM).length} z nich.`,
    constants: [], source: 'src/vision/types.ts', docs: [`${REC}#presence-bodyts`],
    related: ['visibility', 'framing', 'oneEuro'] },
  { id: 'visibility', group: 'term', name: 'Viditelnost', en: 'visibility',
    text: 'Jak moc si je model jistý, že bod opravdu vidí, od 0 do 1. Bod pod hranicí se bere '
      + 'jako neviděný a nic se z něj nesoudí.',
    constants: ['LINE_VISIBILITY', 'SEEN_VISIBILITY'], source: 'src/analysis/geometry.ts',
    docs: [`${REC}#presence-bodyts`], related: ['landmark', 'framing'] },
  { id: 'framing', group: 'term', name: 'Záběr', en: 'framing',
    text: 'Kontrola před tréninkem: kamera vidí celé tělo a klouby, které cvik potřebuje, a úhel '
      + 'pohledu cviku sedí, třeba kliky z boku. Když ne, řekne jednu opravu.',
    constants: ['EDGE', 'CENTRE_BAND', 'MIN_SHOULDERS'], source: 'src/vision/framing.ts',
    docs: [`${REC}#framing-srcvisionframingts`], related: ['landmark', 'visibility'] },
  { id: 'fps', group: 'term', name: 'Snímková frekvence', en: 'frame rate',
    text: 'Kolik snímků za sekundu model zpracuje. Rychlý úder trvá desetiny sekundy, takže '
      + 'při nízké frekvenci z něj kamera vidí jen pár snímků.',
    signal: `Pod ${COUNT_MIN_FPS.shadowbox} snímků za sekundu se údery nepočítají (počet by `
      + `ujel víc, než dovoluje rozpočet chyby) a pod ${CUES_MIN_FPS.shadowbox} se neopravuje `
      + `technika. Pod ${SCORE_MIN_FPS} se údery nehodnotí.`,
    constants: ['SCORE_MIN_FPS', 'SIGNAL_FRAMES'], source: 'src/analysis/quality.ts',
    // A biomechanical number is shown from the rate its budget holds at (src/biomech/evidence.ts).
    budgets: Object.values(BUDGET_FILES).filter((b) => b.tier === 'biomech').map((b) => b.name),
    docs: [DOC.grading], related: ['latency', 'score', 'inputGate'] },
  { id: 'inputGate', group: 'term', name: 'Pojistka vstupu', en: 'quality gate',
    text: 'Když kamera nevidí kloub, podle kterého se cvik počítá, nebo je na cvik moc pomalá, nic '
      + 'se nepočítá ani neopravuje. Když by byla špatně jen rada, počítá se dál a zastaví se jen '
      + 'opravy. Trénink ukazuje proč.',
    signal: `Co s tím, řekne nahlas nejvýš jednou za ${PROMPT_EVERY / 1000} sekund.`,
    constants: ['JITTER_MAX', 'JITTER_PUNCH', 'RATE_MS', 'RESUME_MS'],
    // The budgets its rate limits are derived from: those of the count and the cues.
    budgets: Object.values(BUDGET_FILES).filter((b) => b.tier !== 'biomech').map((b) => b.name),
    source: 'src/analysis/gate.ts',
    docs: [`${REC}#the-quality-gate-gatets`], related: ['visibility', 'fps', 'framing'] },
  { id: 'latency', group: 'term', name: 'Odezva', en: 'latency',
    text: 'Čas od snímku z kamery po hotovou pózu. Měří se 95. percentil z posledních snímků, '
      + 'aby jeden pomalý snímek nerozhodl.',
    signal: `Nad ${SCORE_MAX_LATENCY} ms se údery počítají, ale nehodnotí.`,
    constants: ['SCORE_MAX_LATENCY', 'SIGNAL_FRAMES'], source: 'src/analysis/quality.ts',
    docs: [DOC.grading], related: ['fps', 'score'] },
  { id: 'oneEuro', group: 'term', name: 'Filtr One Euro', en: 'One Euro filter',
    text: 'Vyhlazení polohy bodů: když se bod hýbe pomalu, filtr potlačí chvění; když rychle, '
      + 'pustí pohyb skoro bez zpoždění. Běží v jádře psaném v Rustu. Údery se čtou ještě před '
      + 'filtrem, protože úder přímo do kamery by zploštil.',
    constants: [], source: 'src/kernel/index.ts', docs: ['docs/wasm.md#the-filter'],
    related: ['landmark', 'latency'] },
  { id: 'progression', group: 'term', name: 'Progrese', en: 'progression',
    text: 'Plán roste den po dni: víc práce, víc kliků nebo kratší pauzy. Odlehčený den mezi '
      + 'těžšími je součást progrese, ne krok zpátky.',
    constants: [], source: 'src/workout/plans.ts', docs: [`${ROUTINE}#training-plans`],
    related: ['set', 'round', 'rest'] },
  { id: 'warmup', group: 'term', name: 'Rozcvička', en: 'warm-up',
    text: 'Lehký pohyb před hlavní prací: kruhy rukama nebo panáky. Rozhýbe ramena a kotníky a '
      + 'ukáže, jestli tě kamera vidí celého. Plány jí začínají.',
    constants: [], source: 'src/workout/plans.ts', docs: [`${ROUTINE}#training-plans`],
    related: ['circle', 'framing', 'round'] },
  { id: 'interval', group: 'term', name: 'Interval', en: 'interval',
    text: 'Úsek práce a úsek pauzy, které se střídají podle hodin, třeba 40 s práce a 20 s '
      + 'pauzy. Čím kratší pauza proti práci, tím těžší trénink při stejném počtu kol.',
    constants: [], source: 'src/workout/program.ts', docs: [`${ROUTINE}#phases`],
    related: ['round', 'rest', 'progression'] },
  { id: 'hold', group: 'term', name: 'Výdrž', en: 'isometric hold',
    text: 'Práce bez pohybu: svaly drží polohu, třeba plank. Nepočítají se opakování, ale '
      + 'sekundy, a jen ty, kdy je tělo rovné.',
    signal: `Linie ramena–boky–kotníky nad ${PLANK_LINE}°.`,
    constants: ['PLANK_LINE', 'PLANK_GRACE'], source: 'src/analysis/plank.ts',
    docs: [DOC.plank], related: ['plankSag', 'plankPike', 'set'] },
  { id: 'range', group: 'term', name: 'Rozsah pohybu', en: 'range of motion',
    text: 'Jak daleko se kloub v opakování ohne a zase natáhne. Aplikace počítá jen opakování, '
      + 'která dojdou až dolů; mělké ohlásí jako chybu.',
    signal: `Dole nejvýš: klik loket ${PUSHUP_DOWN}°, dřep koleno ${SQUAT_DOWN}°, výpad přední `
      + `koleno ${LUNGE_DOWN}°.`,
    constants: ['PUSHUP_DOWN', 'SQUAT_DOWN', 'LUNGE_DOWN'], source: 'src/analysis/squats.ts',
    docs: [DOC.squats, DOC.lunges, DOC.pushups],
    related: ['rep', 'shallow', 'shallowSquat', 'lungeShallow'] },
  { id: 'deload', group: 'term', name: 'Odlehčený den', en: 'deload',
    text: 'Den s menším objemem mezi těžšími. Tělo se přizpůsobuje při odpočinku, ne při práci; '
      + 'cvič čistě a nic nedoháněj.',
    constants: [], source: 'src/workout/plans.ts', docs: [`${ROUTINE}#training-plans`],
    related: ['progression', 'rest'] },
  { id: 'journal', group: 'term', name: 'Deník', en: 'journal',
    text: 'Každý trénink je jeden záznam v tomto prohlížeči. Uložení je idempotentní: '
      + 'opakované uložení téhož tréninku nic nezdvojí.',
    constants: [], source: 'src/store/journal.ts', docs: [`${ROUTINE}#one-record`],
    related: ['recognition', 'progression'] },
];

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
    related: f.source.endsWith('shadowbox.ts') ? ['score']
      : f.source.endsWith('plank.ts') ? ['heldS'] : [],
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
  {
    id: 'heldS',
    group: 'metric',
    name: 'Výdrž v planku',
    en: 'plank hold time',
    text: 'Sekundy, kdy ramena, boky a kotníky drží jednu linii. Když se linie zlomí, čas stojí '
      + 'a po toleranci padne chyba; s rovnou linií čas zase běží.',
    signal: 'Úhel rameno–bok–kotník na straně, kterou kamera vidí lépe.',
    limits: 'Mezera mezi snímky se započítá nejvýš do limitu; zaseklá kamera plank nedrží.',
    constants: ['PLANK_LINE', 'PLANK_PROOF'],
    source: 'src/analysis/plank.ts',
    docs: [DOC.plank],
    related: ['plankSag', 'plankPike'],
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
  ...TERMS,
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
