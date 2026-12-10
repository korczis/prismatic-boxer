// Every word the landing page says, in one module (Czech). DRAFT: the copy is refined after a
// review by the mesh; the structure (ids, order, links) is what the page and its tests rely on.
// No threshold is typed here: each is read from the analyser that uses it, and every claim
// links to the file or document that makes it true.
import { ARMS_STRAIGHT, CIRCLE_RADIUS } from '../analysis/armCircles';
import { DETECT_HOLD, END_IDLE } from '../analysis/coach';
import {
  PLANK_TILT, PUSHUP_DOWN, PUSHUP_LINE, PUSHUP_SHALLOW,
} from '../analysis/pushups';
import { GUARD_GRACE, STRAIGHT_ELBOW } from '../analysis/shadowbox';
import { EXERCISE_FILES } from '../content';
import { GUIDES } from '../guides/catalogue';
import { CHANNELS, ANGLES } from '../kernel/index';
import { plural } from '../ui/format';
import { ADVICE_TEXT, enumerate, EXERCISE_NAME, JOINT_TEXT } from '../ui/labels';
import {
  ARM_TO_SHOULDERS, CENTRE_BAND, EDGE, GROUPS, LYING_TILT, MIN_SHOULDERS, REACH_SLACK,
  SEEN_VISIBILITY,
} from '../vision/framing';
import { EXERCISES, LANDMARK_COUNT, type Exercise } from '../vision/types';
import { FAMILY } from './family';

export const STORY_STATUS = 'draft' as const;

export const REPO_URL = 'https://github.com/korczis/prismatic-boxer';
export const SITE_URL = 'https://korczis.github.io/prismatic-boxer/';

/** A file or document of the repository, optionally with a heading anchor. */
export interface SourceLink {
  label: string;
  path: string;
}

/** The address of a repository path on GitHub (main branch). */
export const sourceUrl = (path: string): string => `${REPO_URL}/blob/main/${path}`;

/** Czech number formatting (decimal comma). */
export const num = (n: number): string => n.toLocaleString('cs-CZ');

/** "cvik", "cviky" or "cviků": the word that agrees with how many exercises there are. */
export const exerciseWord = (n: number = EXERCISES.length): string =>
  plural(n, 'cvik', 'cviky', 'cviků').split(' ')[1];

/** Exercises in the page's words, as one list: "točení rukama, kliky … a plank". */
export const exerciseList = (xs: readonly Exercise[] = EXERCISES): string =>
  enumerate(xs.map((e) => EXERCISE_NAME[e].toLowerCase()));

const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** The exercises a Rhai script counts (content/exercises, ADR 0012), and those left in code. */
export const SCRIPTED = EXERCISES.filter((e) => e in EXERCISE_FILES);
export const CODED = EXERCISES.filter((e) => !(e in EXERCISE_FILES));

/** The exercises the triage names no rule of its own for: each has its script's. */
const OTHERS = EXERCISES.filter((e) => !['pushups', 'armCircles', 'shadowbox'].includes(e));

/** The exercises whose guide puts the camera at a side, or in front (src/guides/catalogue.ts). */
const facing = (f: 'front' | 'side') => EXERCISES.filter((e) => GUIDES[e].camera.facing === f);
/** The exercises the camera needs to see only from the waist up. */
const upper = EXERCISES.filter((e) => GUIDES[e].camera.body === 'upper');

/** What the default routine plans (src/landing/control.ts): the numbers a station quotes. */
export interface ControlTotals {
  workS: number;
  restS: number;
  sets: number;
  /** The counted reps in the page's words, "20 kliků". */
  reps: string;
  /** The routine's exercises, in order. */
  order: readonly Exercise[];
}

export interface ChartSection {
  /** Anchor id on the page. */
  id: string;
  /** "Příjem", "Triáž"... — the stations of an emergency visit. */
  station: string;
  title: string;
  /** Its text; a function where it quotes the numbers of the default routine. */
  body: string | ((t: ControlTotals) => string);
  /** The place in the app it describes (a route of the app, relative to its address). */
  app: string;
  /** The mechanism that does it, named plainly. */
  mechanism: string;
  points: string[];
  links: SourceLink[];
}

/** A paragraph of prose: text runs, some of them links to a repository path. */
export type Prose = Array<string | { text: string; path: string }>;

export interface Faq {
  q: string;
  a: string;
  link?: SourceLink;
  /** The answer names the family (FAMILY): each name links to its site. */
  family?: boolean;
}

/** App routes the page links to, relative to the app's own address. */
export const APP_ROUTES = {
  overview: '#/',
  camera: '#/trenink?mode=auto&src=camera',
  /** The camera starts at once with the framing overlay on: the framing check, on your camera. */
  framing: '#/trenink?mode=auto&src=camera&go=1',
  demo: '#/trenink?mode=auto&src=demo&demo=demo',
  routine: '#/trenink?mode=routine',
  plans: '#/plany',
  guides: '#/navody',
  glossary: '#/slovnik',
  /** The analyses on the demo athlete's journal; without `demo` on the visitor's own. */
  analyses: '#/analyza?demo=1',
  technique: '#/trenink?mode=auto&src=demo&demo=shadowbox',
  lab3d: '#/laborator',
  gallery: '#/galerie',
  analyser: '#/analyzator',
} as const;

export type AppRoute = keyof typeof APP_ROUTES;

const RULES = 'docs/recognition.md';


export const STORY = {
  brand: { name: 'Prismatic', box: 'Box', er: 'ER' },
  meta: {
    title: 'Prismatic BoxER — pohotovost pro tvou techniku',
    /** What the social card says: the image's alternative text and site name. */
    imageAlt: 'Prismatic BoxER: ukázkový sportovec při klicích, točení a shadowboxingu',
    siteName: 'Prismatic BoxER',
    description:
      `Zapni kameru a trénuj. BoxER v prohlížeči pozná ${exerciseList()}, `
      + 'počítá opakování, hlídá techniku a zapíše jeden záznam. Snímky neopustí zařízení.',
  },
  /** The social card's words; its numbers are added by the generator from the code. */
  card: {
    tagline: 'Kamera pozná cvik, spočítá ho a řekne, kde ti povoluje forma.',
    sub: 'Bez instalace a účtu. Obraz ani deník neopustí zařízení.',
  },
  hero: {
    kicker: 'Pohotovost pro tvou techniku',
    titleTop: 'Tréninkový',
    titleBottom: 'deník.',
    lead:
      'Telefon opřený o láhev, rukavice na rukou. Zapni kameru. BoxER pozná, co děláš, '
      + 'spočítá to a řekne, kde ti povoluje forma. Nic nevyplňuješ.',
    promise: 'Zkus to hned: bez instalace, bez účtu. Obraz, body těla ani deník neopustí tvoje '
      + 'zařízení.',
    /** Opens the training, where the app explains and the person starts the camera. */
    camera: 'Trénovat s kamerou',
    framing: 'Zkontrolovat záběr',
    demo: 'Ukázka bez kamery',
    routine: 'Spustit sestavu',
    /** The method and its sample in one line, under the calls to action. */
    method: (events: number, real: number, held: boolean) =>
      'Metoda: MediaPipe Pose v prohlížeči a pravidla '
      + `s prahy. Zkoušeno na syntetickém sportovci (n = ${events} označených opakování), `
      + `na lidech n = ${real} označených opakování${held ? ': přesnost proto neuvádíme' : ''}.`,
    methodLink: 'Metoda a vzorek',
  },
  /** The framing check: a virtual camera on the synthetic athlete, then the visitor's own. */
  framing: {
    title: 'Zkontroluj záběr dřív, než začneš',
    lead: 'Špatný záběr kazí rozpoznávání: ruce mimo obraz, postava moc '
      + 'malá, kamera bokem. Posuň virtuální kameru a sleduj, co řekne kontrola záběru. Je to '
      + 'tentýž kód, který aplikace pouští nad tvou kamerou.',
    motion: 'Pohyb',
    zoom: 'Přiblížení kamery',
    shift: 'Posun do strany',
    presets: 'Zkus situaci',
    label: 'Virtuální kamera: syntetický sportovec a kontrola záběru aplikace',
    fullscreen: 'Kontrola záběru přes celou obrazovku',
    exitFullscreen: 'Zavřít celou obrazovku',
    pause: 'Zastavit virtuálního sportovce',
    play: 'Spustit virtuálního sportovce',
    cta: 'Zkontrolovat záběr na mé kameře',
    ctaNote: 'Otevře automatický trénink, hned zapne kameru (prohlížeč se zeptá na svolení) a '
      + 'ukáže překryv záběru; snímky zůstanou v tvém prohlížeči. Když přitom začneš cvičit, '
      + 'trénink to pozná a zapíše do deníku; záznam jde smazat. '
      + 'Bez kamery, nebo když přístup zamítneš, ti zůstane virtuální kamera tady.',
    units: 'Přiblížení 2× ukáže postavu dvakrát větší než 1×, jako kamera v poloviční '
      + 'vzdálenosti. Posun říká, o kolik šířky obrazu stojí postava od středu; doprava je '
      + 'doprava i na obrazovce. Odkaz si pamatuje obě nastavení.',
    reads: 'Kontrola čte body těla z jednoho snímku: '
      + `${GROUPS.map((g) => JOINT_TEXT[g].toLowerCase()).join(', ')}. Hlavu zastupuje bod na `
      + 'nose. Kruhy kolem ramen ukazují dosah paží.',
    source: { label: 'src/vision/framing.ts', path: 'src/vision/framing.ts' },
    howTitle: 'Jak na to',
    how: [
      'Klepni na situaci, nebo nastav přiblížení a posun do strany.',
      'V obraze nahoře se objeví hláška kontroly záběru; pod ním, pro které cviky obraz stačí, '
        + 'a které části těla kamera vidí.',
      'Až víš, jak má záběr vypadat, otevři kontrolu na své kameře a postav se stejně.',
    ],
    adviceTitle: 'Co znamená každá hláška a co s ní',
    advice: [
      { text: ADVICE_TEXT.ok, why: 'Všechny podmínky níže platí: ramena v obraze, dosah paží '
        + 'se vejde, postava je dost velká a blízko středu. Vleže (kliky) stačí, že je v obraze '
        + 'hlava a kotník; velikost ani střed kontrola vleže nehodnotí.', fix: 'Můžeš začít.' },
      { text: ADVICE_TEXT.nobody, why: 'Kamera nevidí ani jedno rameno s jistotou aspoň '
        + `${num(SEEN_VISIBILITY)} a dál než ${num(EDGE * 100)} % šířky od okraje obrazu.`,
        fix: 'Postav se před kameru a dej světlo za kameru, ne za sebe.' },
      { text: ADVICE_TEXT.back, why: 'Kruh dosahu paže (rameno a délka paže, aspoň '
        + `${num(ARM_TO_SHOULDERS)}× šířka ramen) přečnívá nahoře nebo do strany o víc než `
        + `${num(REACH_SLACK * 100)} % svého poloměru. Vleže (trup víc než ${LYING_TILT}° od `
        + 'svislice) chybí v obraze hlava nebo oba kotníky; dosah paží se vleže nehodnotí.',
        fix: 'Ustup od kamery nebo ji postav výš a dál; na kliky celé tělo z boku.' },
      { text: ADVICE_TEXT.closer, why: 'Ramena zabírají méně než '
        + `${num(MIN_SHOULDERS * 100)} % šířky obrazu: body těla jsou pak nepřesné. Platí jen vestoje.`,
        fix: 'Pojď blíž, nebo kameru přibliž.' },
      { text: `${ADVICE_TEXT.left} / ${ADVICE_TEXT.right}`, why: 'Střed mezi rameny je víc než '
        + `${num(CENTRE_BAND * 100)} % šířky obrazu od středu. Obraz je zrcadlený jako v selfie, `
        + 'takže směr je tvůj vlastní. Platí jen vestoje.', fix: 'Posuň se, nebo otoč kameru.' },
    ],
    limitsTitle: 'Co kontrola neumí',
    limits: [
      'Čte jeden snímek: neví, jestli se za chvíli z obrazu nevychýlíš. Kontroluj záběr '
        + 'v nejširší poloze pohybu, třeba s rukama nahoře.',
      'Spodní část kruhu paží může zakrýt stůl; kontrola proto hlídá jen horní okraj a boky.',
      'Virtuální kamera ukazuje syntetického sportovce bez chyb měření. Na tvé kameře rozhoduje '
        + 'i světlo, oblečení a rukavice.',
    ],
  },
  /** Method and sample: what the page may claim, and on how much evidence. */
  method: {
    title: 'Metoda a vzorek',
    lead: 'Co BoxER měří, čím to měří a na kolika datech to víme. Číslo přesnosti tu není '
      + 'schválně: na lidech ho zatím nikdo nezměřil.',
    how: 'Metoda',
    steps: [
      'Kamera v prohlížeči; obraz nikam neodchází.',
      `MediaPipe Pose na tvém zařízení: ${LANDMARK_COUNT} bodů těla v každém snímku.`,
      `Jádro v Rustu (WebAssembly) vyhladí třes a změří ${ANGLES.length} úhlů kloubů.`,
      'Pravidla s prahy rozhodnou o cviku, počtu a chybě. Žádný naučený klasifikátor: každý '
        + 'práh je konstanta v kódu.',
    ],
    rules: { label: 'Pravidla a prahy', path: RULES },
    sample: 'Vzorek',
    synthetic: 'Syntetický sportovec',
    syntheticBody: (s: { events: number; seconds: number; negatives: number; parts: string }) =>
      `Jeden označený záznam, ${num(s.seconds)} s: n = ${s.events} opakování (${s.parts}); `
      + `úseků bez cviku: ${s.negatives}.`,
    real: 'Skuteční lidé',
    realBody: (r: { traces: number; reps: number; people: number }) =>
      `Záznamů: ${r.traces}. Označených opakování: ${r.reps}. Lidí: ${r.people}.`,
    accuracy: 'Přesnost na lidech',
    accuracyHeld: 'Neuvádíme. Nejdřív ji musí změřit pilot.',
    accuracyBody: (r: { reps: number; matched: number; people: number }) =>
      `Kamera uznala ${r.matched} z n = ${r.reps} označených opakování (lidí: ${r.people}).`,
    stageB: (b: { reps: number; people: number; phones: number; negatives: number }) =>
      `Pilot, fáze B: aspoň n = ${b.reps} označených opakování od ${b.people} lidí na ${b.phones} `
      + `telefonech a ${b.negatives} úseků bez cviku. Teprve potom číslo přesnosti.`,
    roadmap: { label: 'Plán pilotu', path: 'docs/roadmap.md' },
    replay: 'Přehraj si to',
    replayLead: (fps: number) => 'Označený syntetický záznam projde trenérem aplikace přímo '
      + 'v tvém prohlížeči: údery čte před filtrem třesu, všechno ostatní po něm. '
      + `Záznam má ${fps} snímků za sekundu a bez třesu v něm trenér napočítá všechno. Přidej `
      + 'třes kamery a sleduj, co mu uteče. Na lidech budou počty jiné.',
    useTitle: 'Jak číst vzorek a přehrání',
    use: [
      'Vzorek říká, z kolika označených opakování pochází každé číslo na stránce. n je jejich '
        + 'počet: kolik kliků, kruhů a úderů člověk (u syntetického sportovce samotný pohyb) '
        + 'spočítal ručně.',
      'Přehrání pustí ten záznam snímek po snímku stejnou cestou jako kamera: údery čte '
        + 'trenér ještě před filtrem třesu, protože ten by rychlý úder do kamery zploštil, '
        + 'všechno ostatní až po něm. Napočítáno je, co trenér uznal; ve správném úseku je to, '
        + 'co padlo do úseku stejného cviku.',
      'Třes kamery je celý rozkmit v centimetrech: v každé ose se bod těla náhodně posune '
        + 'nejvýš o polovinu na každou stranu. Počty neklesají plynule, některý úder se při '
        + 'větším třesu zase vejde přes práh. Ukazuje to, jak citlivé jsou prahy na neklidný '
        + 'obraz, ne jak dobře kamera počítá lidi.',
    ],
    limitsTitle: 'Omezení a častá nedorozumění',
    limits: [
      'Shoda na syntetickém záznamu neznamená přesnost na lidech: syntetický sportovec cvičí '
        + 'přesně podle pravidel, která ho pak hodnotí.',
      'Jeden pohled kamery, jedna postava, bez rukavic a bez šera. Pilot přidá telefon opřený '
        + 'o láhev, rukavice, pohled z boku i zepředu a dobré i špatné světlo.',
      'Když se kamera na tvém tréninku splete, záznam v deníku opravíš; číslo přesnosti '
        + 'zveřejníme až z dat pilotu.',
    ],
    tableNote: 'Ve správném úseku: napočítáno uvnitř označeného úseku stejného cviku, nejvýš '
      + 'tolik, kolik úsek obsahuje. Falešný start je záznam cviku, který se nepotkává s žádným '
      + 'označeným úsekem téhož cviku: otevřený v klidu, nebo během jiného cviku.',
    noise: 'Třes kamery',
    noiseUnit: 'cm',
    table: { exercise: 'Přehrání po cvicích', labelled: 'Označeno', counted: 'Napočítáno',
      matched: 'Ve správném úseku' },
    falseStarts: (n: number | string) => `Falešné starty: ${n}`,
    replaySource: { label: 'src/replay/score.ts', path: 'src/replay/score.ts' },
    app: 'V aplikaci',
    plans: (n: number) => `${n} tréninkových plánů`,
    plansLead: 'Každý den plánu se spustí jako sestava a zapíše do deníku.',
    glossary: (n: number) => `${n} pojmů ve slovníku`,
    glossaryLead: 'Techniky, chyby a měření: co znamenají a jak je kamera pozná.',
    termsLead: 'Pro začátek:',
  },
  why: {
    title: 'Proč ER',
    body:
      'Box plus ER. ER jako Emergency Room: příjem, triáž, diagnóza, ošetření a propouštěcí '
      + 'zpráva. Kamera dělá triáž za trenéra, který zrovna není u tebe. Nehodnotí tebe, '
      + 'hodnotí pohyb: úhel lokte, linii těla, výšku rukou. Řekne to jednou větou.',
  },
  chartTitle: 'Chorobopis',
  chart: [
    {
      id: 'prijem',
      station: 'Příjem',
      title: 'Zapni kameru. Nic víc.',
      body:
        'Žádný formulář, žádný účet. Telefon opřeš o láhev, nasadíš rukavice a klepneš jednou.',
      app: APP_ROUTES.camera,
      mechanism:
        `Kamera v prohlížeči; model MediaPipe Pose z každého snímku vyčte ${LANDMARK_COUNT} `
        + 'bodů těla.',
      points: [
        'Jedno klepnutí od přehledu k měření',
        'Ovladače aspoň 48 × 48 px, ovladatelné v rukavicích',
        'Bez kamery běží ukázka se syntetickým sportovcem',
      ],
      links: [
        { label: 'src/vision/camera.ts', path: 'src/vision/camera.ts' },
        { label: 'src/vision/pose.ts', path: 'src/vision/pose.ts' },
      ],
    },
    {
      id: 'triaz',
      station: 'Triáž',
      title: 'Pozná, co právě děláš.',
      body: `${capital(exerciseList())}. Záznam otevře sám a po pauze ho sám zavře.`,
      app: '#/k/exercise',
      mechanism:
        `Trenér (Coach) uzná cvik, když důkaz vydrží ${num(DETECT_HOLD / 1000)} s, a záznam `
        + `zavře po ${num(END_IDLE / 1000)} s bez cviku.`,
      points: [
        `Kliky: trup nakloněný aspoň ${PLANK_TILT}° od svislice`,
        'Točení: paže opisují celé kruhy a pořád se točí',
        'Shadowbox: přišel úder, nebo držíš kryt',
        `${capital(exerciseList(OTHERS))}: každý podle pravidla v content/exercises`,
      ],
      links: [
        { label: 'src/analysis/coach.ts', path: 'src/analysis/coach.ts' },
        { label: 'Pravidla: který cvik', path: `${RULES}#which-exercise-coachts` },
        { label: 'content/exercises', path: 'content/exercises' },
      ],
    },
    {
      id: 'diagnoza',
      station: 'Diagnóza',
      title: 'Chyby pojmenované napřímo.',
      body:
        'Každá diagnóza má pravidlo a práh. Dozvíš se ji během série, ne z grafu po tréninku.',
      app: '#/k/fault',
      mechanism: `Analyzátory: ${exerciseList(SCRIPTED)} jako skripty Rhai, které pouští jádro, `
        + `${exerciseList(CODED)} v TypeScriptu. Snímek dovnitř, nález ven.`,
      points: [
        `Mělký klik: loket klesl pod ${PUSHUP_SHALLOW}°, ale ne pod ${PUSHUP_DOWN}°. `
        + 'Nepočítá se.',
        `Propadlá záda: rameno–kyčel–kotník pod ${PUSHUP_LINE}° a kyčel pod spojnicí`,
        `Spadlý kryt: ruce pryč od brady déle než ${num(GUARD_GRACE / 1000)} s mezi údery`,
        `Pokrčené ruce: loket pod ${ARMS_STRAIGHT}° ve více než polovině kruhu`,
        `Malé kruhy: zápěstí blíž k rameni než ${num(CIRCLE_RADIUS * 100)} % délky paže`,
        `Nedopnutý úder: přímý úder vrcholí s loktem pod ${STRAIGHT_ELBOW}°`,
      ],
      links: [
        { label: 'Pravidla: kliky', path: `${RULES}#push-ups-pushupsts` },
        { label: 'Pravidla: točení', path: `${RULES}#arm-circles-armcirclests` },
        { label: 'Pravidla: shadowbox', path: `${RULES}#shadowboxing-shadowboxts` },
      ],
    },
    {
      id: 'osetreni',
      station: 'Ošetření',
      title: 'Sestava vede tebe, ne ty ji.',
      body: (t: ControlTotals) => `${t.order.map((e) => EXERCISE_NAME[e]).join(' → ')}. Mezi `
        + 'cviky počká, než si nasadíš rukavice. Čekání se do práce nepočítá.',
      app: APP_ROUTES.routine,
      mechanism:
        'Program fází (práce, pauza, čekání) se zvukovými signály: začátek, otočení směru, '
        + 'pauza, konec. Opravy techniky řekne nahlas.',
      points: [
        'Stejné signály v náhledu i v ostrém časovači',
        'Velké číslice přes celou obrazovku',
        'Rozdělaný trénink přežije zavření karty',
      ],
      links: [
        { label: 'src/workout/program.ts', path: 'src/workout/program.ts' },
        { label: 'src/workout/runner.ts', path: 'src/workout/runner.ts' },
        { label: 'src/device/audio.ts', path: 'src/device/audio.ts' },
      ],
    },
    {
      id: 'propousteci-zprava',
      station: 'Propouštěcí zpráva',
      title: 'Jeden trénink, jeden záznam.',
      body: (t: ControlTotals) => 'Čísla jsou naměřená, ne odhadnutá. Výchozí sestava: '
        + `${num(t.workS)} s měřené práce, ${num(t.restS)} s pauz, ${t.reps}, ${t.sets} sérií a `
        + 'kol. Jeden zápis, i když se uložení opakuje.',
      app: '#/historie',
      mechanism:
        'Deník ukládá záznam pod identitou běhu; stejný obsah podruhé je duplikát, '
        + 'ne nový zápis.',
      points: [
        'Délka kliků se neměří a záznam to přizná',
        'Týdenní cíl počítaný z uložených dnů',
        'Export a import v JSON',
      ],
      links: [
        { label: 'src/store/journal.ts', path: 'src/store/journal.ts' },
        { label: 'src/workout/totals.ts', path: 'src/workout/totals.ts' },
      ],
    },
    {
      id: 'lekarske-tajemstvi',
      station: 'Lékařské tajemství',
      title: 'Co kamera vidí, zůstane u tebe.',
      body:
        'Snímek se nikam neposílá. Neexistuje server, kam by mohl jít. Deník leží v úložišti '
        + 'tvého prohlížeče.',
      app: '#/nastaveni',
      mechanism:
        'MediaPipe ve WebAssembly, na grafické kartě, když to jde, jinak na procesoru.',
      points: ['Žádný účet', 'Model se stáhne jednou', 'Deník smažeš jedním klepnutím'],
      links: [
        { label: 'src/vision/pose.ts', path: 'src/vision/pose.ts' },
        { label: 'Rozhodnutí 0001', path: 'docs/decisions/0001-source-and-visibility.md' },
      ],
    },
  ] satisfies ChartSection[],
  simulator: {
    detected: 'Rozpoznáno',
    nothing: 'Čekám na pohyb',
    count: 'Počet',
    faults: 'Diagnóza',
    healthy: 'Bez nálezu',
    fullscreen: 'Celá obrazovka',
    exitFullscreen: 'Zavřít celou obrazovku',
    pause: 'Pozastavit',
    play: 'Spustit',
    canvasLabel: 'Kostra syntetického sportovce s živou diagnózou',
    note: 'Syntetický sportovec, skutečné analyzátory aplikace.',
    source: { label: 'src/demo/synth.ts', path: 'src/demo/synth.ts' },
  },
  vitals: {
    title: 'Vitální funkce',
    lead:
      'Křivky počítané živě ze stejných snímků jako simulátor, prahy čtené z konstant '
      + 'analyzátoru. Nic tu není nakreslené ručně.',
    elbow: {
      title: 'Úhel lokte při klicích',
      /** `reps`: the reps the chart draws, counted ("10 kliků"). */
      label: (reps: string) => `Úhel lokte v čase během ${reps} s prahy pro nahoře, mělký klik a dole`,
      explain:
        'Klik platí, když loket klesne pod spodní práh a vrátí se nad horní. Mezi spodním '
        + 'prahem a mělkým je pásmo, kde se klik nepočítá.',
      series: 'Úhel lokte',
      rep: 'Klik',
      up: 'Nahoře',
      down: 'Dole',
      shallow: 'Mělký',
      source: { label: 'src/analysis/pushups.ts', path: 'src/analysis/pushups.ts' },
    },
    circles: {
      title: 'Rotace paží při točení',
      /** `forward`: the turns forward the chart draws, with their word; `backward` their count. */
      label: (forward: string, backward: number) =>
        `Úhel paží v předozadní rovině v čase, ${forward} dopředu a ${backward} dozadu`,
      explain:
        'Úhel zápěstí kolem ramene v rovině těla. Dopředu roste, dozadu klesá; každá celá '
        + 'otáčka je jeden kruh.',
      series: 'Úhel paží',
      forward: 'Dopředu',
      backward: 'Dozadu',
      source: { label: 'src/analysis/armCircles.ts', path: 'src/analysis/armCircles.ts' },
    },
    axisTime: 's',
    axisAngle: '°',
    turns: 'otáček',
    sourceLabel: 'Zdroj',
  },
  techniques: {
    title: 'Technika v pohybu',
    lead:
      `BoxER umí rozpoznat ${EXERCISES.length} ${exerciseWord()}: `
      + `${EXERCISES.map((e) => EXERCISE_NAME[e].toLowerCase()).join(', ')}. K tomu boxerské `
      + 'techniky od úderů po práci nohou. Každou kartu předvádí syntetický sportovec; '
      + 'klepnutím otevřeš její stránku v aplikaci.',
    groups: 'Skupiny karet',
    motion: 'Pozastavit pohyb',
    set: 'Nastavit',
    failed: '3D kostru se nepodařilo načíst, karty proto ukazují jen jednu polohu. Zkontroluj '
      + 'připojení a obnov stránku.',
    guide: 'Návod',
    lab: 'Vrstvy a volné otáčení ve 3D laboratoři',
    helpTitle: 'Jak karty číst a co neukazují',
    help: [
      'Nastavit pod kartou mění rychlost, pohled a stranu, u boxu i postoj, a otevře kartu na '
        + 'celou obrazovku; zpět vede Escape nebo tlačítko.',
      'U cviků svítí klouby, které analyzátor potřebuje vidět; u technik ty, které pohyb nesou.',
      'Sportovec je model s čistou technikou a průměrnými proporcemi, ne měření člověka. '
        + 'Kamera sleduje klouby, sílu svalů nevidí.',
      'Karty stojí? V systému máš omezený pohyb, nebo je pohyb pozastavený: spustí ho tlačítko '
        + 'Přehrát pohyb.',
    ],
    analyses: 'Analýzy deníku',
    gauge: 'Měřítko prahů',
    gaugeLead: 'Hodnota, podle které analyzátor rozhoduje, a jeho prahy. Stejné měřítko vidíš '
      + 'při tréninku; klepnutím otevřeš analyzátor a prahy si posuneš.',
    gaugePick: 'Cvik na měřítku',
  },
  pipeline: {
    title: 'Jak to funguje',
    lead: (n: number) => `${capital(plural(n, 'stanice', 'stanice', 'stanic'))}, jeden `
      + 'směr. Každá dělá jednu věc a dá se otestovat zvlášť.',
    label: (names: readonly string[]) => `Schéma: ${names.map((x) => x.toLowerCase()).join(', ')}`,
    steps: [
      {
        id: 'camera',
        name: 'Kamera',
        detail: 'getUserMedia',
        path: 'src/vision/camera.ts',
        app: APP_ROUTES.camera,
      },
      {
        id: 'pose',
        name: 'Body těla',
        detail: `${LANDMARK_COUNT} bodů, MediaPipe`,
        path: 'src/vision/pose.ts',
        app: '#/k/term/landmark',
      },
      {
        id: 'kernel',
        name: 'Jádro',
        detail: `Rust → WASM, ${ANGLES.length} úhlů`,
        path: 'src/kernel/index.ts',
        app: '#/k/term/oneEuro',
      },
      {
        id: 'coach',
        name: 'Trenér',
        detail: 'cvik, počty, chyby',
        path: 'src/analysis/coach.ts',
        app: APP_ROUTES.analyser,
      },
      {
        id: 'runner',
        name: 'Časovač',
        detail: 'fáze, pauzy, signály',
        path: 'src/workout/runner.ts',
        app: APP_ROUTES.routine,
      },
      {
        id: 'journal',
        name: 'Deník',
        detail: 'jeden záznam',
        path: 'src/store/journal.ts',
        app: '#/historie',
      },
    ],
    prose: [
      [
        'Kamera posílá snímky do modelu ',
        { text: 'MediaPipe Pose', path: 'src/vision/pose.ts' },
        `. Ten z každého vyčte ${LANDMARK_COUNT} bodů těla dvakrát: v obraze a v metrech `
        + 'kolem boků. Běží ve WebAssembly v tvém prohlížeči; snímek nikam neodchází.',
      ],
      [
        'Body cestou k trenérovi projdou jádrem napsaným v Rustu a přeloženým do '
        + `WebAssembly (`,
        { text: 'crates/kernel', path: 'crates/kernel/src/lib.rs' },
        `). Filtr One Euro uklidní třes kamery ve všech ${CHANNELS} souřadnicích a jádro `
        + `změří ${ANGLES.length} úhlů kloubů. Stejnou matematiku má i dvojče v TypeScriptu (`,
        { text: 'kernel/index.ts', path: 'src/kernel/index.ts' },
        '), které slouží jako záloha a jako orákulum testů. Jen údery čte trenér ještě před filtrem, '
        + 'protože úder přímo do kamery by filtr zploštil; podrobně v ',
        { text: 'docs/wasm.md', path: 'docs/wasm.md' },
        '.',
      ],
      [
        `Trenér pošle každý snímek všem ${EXERCISES.length} analyzátorům najednou a podle `
        + 'důkazů pozná cvik (',
        { text: 'coach.ts', path: 'src/analysis/coach.ts' },
        `). Analyzátory ${exerciseList(SCRIPTED)} jsou skripty Rhai (`,
        { text: 'content/exercises', path: 'content/exercises' },
        `), které pouští jádro; ${exerciseList(CODED)} zůstává v TypeScriptu. Testy je krmí `
        + 'stejnými snímky jako kamera. Prahy a pravidla popisuje ',
        { text: 'docs/recognition.md', path: RULES },
        '.',
      ],
      [
        'Časovač vede sestavu po fázích: práce, pauza, čekání na rukavice (',
        { text: 'runner.ts', path: 'src/workout/runner.ts' },
        '). Počítá jen měřený čas. Deník uloží jeden záznam s identitou běhu, takže opakované '
        + 'uložení nic nezdvojí (',
        { text: 'journal.ts', path: 'src/store/journal.ts' },
        ').',
      ],
      [
        'Simulátor nahoře pohání ',
        { text: 'syntetický sportovec', path: 'src/demo/synth.ts' },
        ': kinematický model, který cvičí přesně a umí i chyby. Tentýž model krmí testy.',
      ],
    ] satisfies Prose[],
  },
  tech: {
    title: 'Technika',
    items: [
      {
        name: 'MediaPipe Pose Landmarker',
        detail: 'Rozpoznání pózy ve WebAssembly, GPU s náhradou na CPU.',
        path: 'src/vision/pose.ts',
        pkg: '@mediapipe/tasks-vision',
      },
      {
        name: 'TypeScript a Vite',
        detail: 'Trenér, stránka i aplikace, otestované i bez prohlížeče.',
        path: 'src/analysis/coach.ts',
        pkg: 'vite',
      },
      {
        name: 'Rhai',
        detail: `Analyzátory cviků jako skripty (${SCRIPTED.length}), které pouští jádro.`,
        path: 'content/exercises',
        pkg: null,
      },
      {
        name: 'Flowbite Pro a Tailwind',
        detail: 'Jeden vizuální systém pro web i aplikaci.',
        path: 'src/landing/landing.css',
        pkg: 'flowbite',
      },
      {
        name: 'p5.js a ECharts',
        detail: 'Simulátory a grafy počítané živě; obrázky stránky generuje kód při sestavení.',
        path: 'src/landing/hero.ts',
        pkg: 'echarts',
      },
      {
        name: 'Alpine.js',
        detail: 'Stav stránky v adrese: odkaz otevře přesně ten pohled.',
        path: 'src/landing/main.ts',
        pkg: 'alpinejs',
      },
      {
        name: 'Playwright',
        detail: 'Testy ve skutečném Chromiu, včetně falešné kamery.',
        path: 'tests/e2e/landing.spec.ts',
        pkg: '@playwright/test',
      },
    ],
  },
  teaser: {
    title: 'Jak to počítá',
    lead: 'Grafy a přehrání na téhle stránce počítá stejný kód, který běží v aplikaci; odhady '
      + 'jsou označené ≈.',
    /** Each number, what it counts and where (an app route; `uploads` is counted by the build:
     *  the local-only gate's findings, src/landing/showcase.ts `uploadCalls`). */
    stats: [
      { id: 'landmarks', value: LANDMARK_COUNT, label: 'bodů těla v každém snímku',
        href: '#/k/term/landmark' },
      { id: 'exercises', value: EXERCISES.length,
        label: `${exerciseWord()}, každý s vlastním analyzátorem`, href: '#/k/exercise' },
      { id: 'angles', value: ANGLES.length, label: 'úhlů kloubů z jádra v Rustu',
        href: '#/k/joint' },
      { id: 'uploads', value: null, label: 'míst v kódu, která by snímek poslala ze zařízení',
        href: '#/nastaveni' },
    ],
    more: 'Podívej se na vitální funkce',
  },
  lab: {
    title: 'Laboratoř',
    lead: 'Pusť ukázkového sportovce rychleji nebo pomaleji, přidej třes kamery a sleduj, co '
      + 's tím udělá jádro a trenér. Grafy počítají skutečné analyzátory přímo v tvém '
      + 'prohlížeči; nastavení je v adrese, takže odkaz otevře přesně tenhle pokus.',
    motion: 'Pohyb',
    speed: 'Rychlost',
    noise: 'Třes kamery',
    noiseUnit: 'cm',
    fullscreen: 'Laboratoř přes celou obrazovku',
    exitFullscreen: 'Zavřít celou obrazovku',
    charts: {
      'lab-angles': {
        title: 'Úhly kloubů',
        explain: 'Čtyři úhly, které se v tomhle pokusu hýbou nejvíc, změřené jádrem z '
          + 'vyhlazených bodů.',
      },
      'lab-actions': {
        title: 'Co trenér napočítal',
        explain: 'Každé opakování, kruh nebo úder v čase, a trojúhelníky pro chyby techniky.',
      },
      'lab-winding': {
        title: 'Otáčky paže v obou rovinách',
        explain: 'Levé zápěstí kolem ramene, zvlášť z boku a zepředu. Kruh dopředu roste z '
          + 'boku, mlýnek zepředu.',
      },
      'lab-state': {
        title: 'Stav trenéra',
        explain: 'Který cvik trenér právě uznává. Přepne se, až důkaz vydrží; po pauze se vrátí '
          + 'do klidu.',
      },
    },
    live: 'Tentýž sportovec živě: rychlost, úhly a energie, jak je počítá biomechanika aplikace. '
      + 'Hodnoty se značkou ≈ jsou odhad, kamera sílu ani hmotnost nevidí.',
    words: {
      time: 's',
      angle: '°',
      turns: 'otáček',
      sagittal: 'z boku',
      frontal: 'zepředu',
      nothing: 'nic',
      actions: 'napočítáno',
      fault: 'chyba',
      angleNames: {
        elbowLeft: 'loket L', elbowRight: 'loket P', shoulderLeft: 'rameno L',
        shoulderRight: 'rameno P', hipLeft: 'kyčel L', hipRight: 'kyčel P', kneeLeft: 'koleno L',
        kneeRight: 'koleno P', bodyLineLeft: 'linie těla L', bodyLineRight: 'linie těla P',
      },
    },
  },
  /** What the link around a derived figure says it does. */
  figureOpen: 'Otevřít v plné velikosti',
  journey: {
    title: 'Snímek po snímku',
    lead: 'Co se stane s jedním snímkem z kamery, než se z něj stane číslo v deníku. Stanici '
      + 'po stanici, jeden směr, všechno v tvém prohlížeči.',
    figure: 'journey',
    alt: 'Šest stanic jednoho snímku: kamera, body těla, jádro, analyzátory, trenér, deník',
  },
  news: {
    title: 'Novinky',
    lead: 'Co v aplikaci přibylo. Všechno jde hned vyzkoušet a všechno má dokumentaci.',
    doc: 'Dokumentace',
    open: {
      camera: 'Trénovat s kamerou',
      glossary: 'Otevřít slovník',
      guides: 'Otevřít návody',
      plans: 'Otevřít plány',
      technique: 'Ukázka bez kamery',
    },
  },
  family: {
    title: 'Rodina Prismatic',
    lead: 'BoxER není samostatný experiment. Patří do rodiny projektů Prismatic: stejný autor, '
      + 'stejná pravidla, stejný vizuální systém a stejný dohled nad AI agenty, kteří velkou '
      + 'část kódu píšou.',
    shared: 'Co BoxER sdílí s rodinou',
    site: 'Web',
    source: 'Kód',
    figure: 'family',
    alt: `BoxER uprostřed rodiny Prismatic: ${FAMILY.map((x) => x.name).join(', ')}`,
  },
  algoglyph: {
    title: 'algoglyph: fyzika za pohybem',
    lead: 'algoglyph je sesterská galerie živých simulací: algoritmy a fyzika kreslené jako '
      + 'glyfy, každá tabule běží v prohlížeči, parametry jsou ovladače a každé číslo je '
      + 'změřené z běžícího stavu. Několik tabulí vysvětluje přesně to, co dělá BoxER.',
    figure: 'algoglyph-bridge',
    alt: 'Čtyři grafy z ukázkového sportovce vedle tabulí algoglyphu, které je vysvětlují',
    live: (n: number, taken: string) => `Živých tabulí v katalogu algoglyphu ke dni ${taken}: ${n}.`,
    about: 'V aplikaci',
    open: 'Otevřít tabuli',
    code: 'Kód v BoxERu',
    visit: 'Otevřít algoglyph',
  },
  project: {
    kicker: 'Pod kapotou',
    title: 'Jak je BoxER postavený a čím se řídí',
    lead: 'Tahle stránka se skládá při každém sestavení z vrstvy .ai repozitáře, kterou '
      + 'spravuje Majordomus: funkce, architektonická rozhodnutí, pravidla v platnosti a '
      + 'ověřené znalosti. Nic tu není přepsané rukou; nový záznam se objeví při příštím '
      + 'nasazení. Záznamy jsou anglicky, tak jak je čtou lidé i agenti.',
    home: 'Zpět na úvod',
    contents: 'Obsah stránky',
    features: 'Funkce',
    featuresLead: 'Co BoxER umí, každá funkce s pravidly, která ji hlídají, a rozhodnutím, '
      + 'ze kterého vzešla.',
    adrs: 'Rozhodnutí',
    adrsLead: 'Architektonická rozhodnutí (ADR): kontext, volba a její důsledky.',
    rules: 'Pravidla v platnosti',
    rulesLead: 'Pravidla, která musí splnit každá změna, ať ji píše člověk nebo agent. '
      + 'Počty podle zdroje, pravidla projektu celá, převzatá pravidla v seznamu.',
    vendor: 'Převzatá pravidla (Majordomus a flotila)',
    knowledge: 'Ověřené znalosti',
    knowledgeLead: 'Poučení, která si projekt zapsal, včetně toho nejdůležitějšího: přesnost '
      + 'rozpoznávání na skutečných trénincích zatím změřená není.',
    figures: 'Obrázky',
    figuresLead: 'Všechny odvozené obrázky stránky, generované z kódu při každé změně.',
    meta: {
      title: 'Pod kapotou — Prismatic BoxER',
      description: 'Funkce, rozhodnutí, pravidla a znalosti BoxERu, složené při sestavení '
        + 'z vrstvy .ai repozitáře.',
    },
  },
  faqTitle: 'Otázky na příjmu',
  faq: [
    {
      q: 'Potřebuju něco instalovat?',
      a: 'Ne. Stačí prohlížeč s kamerou. Na telefonu si stránku můžeš přidat na plochu.',
    },
    {
      q: 'Odesílá se někam video?',
      a: 'Ne. Model běží v prohlížeči a snímky zůstávají v paměti zařízení.',
      link: { label: 'src/vision/pose.ts', path: 'src/vision/pose.ts' },
    },
    {
      q: 'Jak přesné je počítání?',
      a: 'Na lidech to zatím nikdo nezměřil, a proto tu žádné číslo přesnosti není. Prahy jsou '
        + 'laděné na syntetickém sportovci a hlídané testy; vzorek a pilot, který přesnost změří, '
        + 'popisuje sekce Metoda a vzorek. Když se kamera splete, záznam opravíš.',
      link: { label: 'Jak se pravidla testují', path: `${RULES}#how-the-rules-are-tested` },
    },
    {
      q: 'Co když zavřu kartu uprostřed série?',
      a: 'Rozdělaný trénink se ukládá průběžně. Po otevření pokračuješ, kde jsi skončil, '
        + 'a zápis vznikne jednou.',
      link: { label: 'src/workout/draft.ts', path: 'src/workout/draft.ts' },
    },
    {
      q: 'Kam postavit telefon?',
      a: `Z boku na ${exerciseList(facing('side'))}, zepředu na ${exerciseList(facing('front'))}. `
        + `Na ${exerciseList(upper)} stačí horní polovina těla, jinak celé tělo v záběru; světlo `
        + 'za kamerou.',
      link: { label: 'src/guides/catalogue.ts', path: 'src/guides/catalogue.ts' },
    },
    {
      q: 'Funguje to s notebookem na stole?',
      a: 'Ano. Notebook vidí jen horní polovinu těla a k přítomnosti stačí jedno viditelné '
        + 'rameno. Točení a box se poznají, kliky z takového obrazu ne.',
      link: { label: 'Pravidla: přítomnost', path: `${RULES}#presence-bodyts` },
    },
    {
      q: 'Co je Prismatic?',
      a: `Rodina projektů stejného autora: ${enumerate(FAMILY.map((x) => x.name))}. Každý `
        + 'z nich má výše svou kartu.',
      family: true,
      link: { label: 'Pravidla dohledu', path: '.ai/README.md' },
    },
    {
      q: 'Kdo to píše a jak můžu přispět?',
      a: 'Velkou část kódu píšou AI agenti pod dohledem Majordomu; každá změna musí projít '
        + 'testy v prohlížeči a nasazením. Přispět může každý přes pull request.',
      link: { label: 'CONTRIBUTING.md', path: 'CONTRIBUTING.md' },
    },
  ] satisfies Faq[],
  footer: {
    note: 'Prismatic BoxER. Otevřený kód pod licencí MIT.',
    source: 'Zdrojový kód na GitHubu',
    app: 'Aplikace',
    project: 'Pod kapotou',
    columns: {
      product: 'Aplikace',
      docs: 'Dokumentace',
      family: 'Rodina',
    },
    docs: [
      { label: 'README', path: 'README.md' },
      { label: 'Rozpoznávání', path: 'docs/recognition.md' },
      { label: 'Architektura', path: 'docs/architecture.md' },
      { label: 'Soukromí', path: 'docs/privacy.md' },
      { label: 'Testování', path: 'docs/testing.md' },
    ],
    status: 'Stav nasazení',
    ecosystem: 'Postaveno na',
  },
} as const;
