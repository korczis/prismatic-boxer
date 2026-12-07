// Every word the landing page says, in one module (Czech). DRAFT: the copy is refined after a
// review by the mesh; the structure (ids, order, links) is what the page and its tests rely on.
// No threshold is typed here: each is read from the analyser that uses it, and every claim
// links to the file or document that makes it true.
import { ARMS_STRAIGHT, CIRCLE_RADIUS } from '../analysis/armCircles';
import { DETECT_HOLD, END_IDLE } from '../analysis/coach';
import {
  PLANK_TILT, PUSHUP_DOWN, PUSHUP_LINE, PUSHUP_SHALLOW, PUSHUP_UP,
} from '../analysis/pushups';
import { GUARD_GRACE, STRAIGHT_ELBOW } from '../analysis/shadowbox';
import { CHANNELS, ANGLES } from '../kernel/index';
import { EXERCISES, LANDMARK_COUNT } from '../vision/types';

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

export interface ChartSection {
  /** Anchor id on the page. */
  id: string;
  /** "Příjem", "Triáž"... — the stations of an emergency visit. */
  station: string;
  title: string;
  body: string;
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
}

/** App routes the page links to, relative to the app's own address. */
export const APP_ROUTES = {
  overview: '#/',
  camera: '#/trenink?mode=auto&src=camera',
  demo: '#/trenink?mode=auto&src=demo&demo=demo',
  routine: '#/trenink?mode=routine',
  plans: '#/plany',
  guides: '#/navody',
  glossary: '#/slovnik',
  technique: '#/trenink?mode=auto&src=demo&demo=shadowbox',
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
      'Zapni kameru a trénuj. BoxER v prohlížeči pozná točení rukama, kliky i shadowboxing, '
      + 'počítá opakování, hlídá techniku a zapíše jeden záznam. Snímky neopustí zařízení.',
  },
  /** The social card's words; its numbers are added by the generator from the code. */
  card: {
    tagline: 'Kamera pozná cvik, spočítá ho a řekne, kde ti povoluje forma.',
    sub: 'Zkus to hned. Bez instalace, bez účtu, nic neopustí tvoje zařízení.',
  },
  nav: {
    links: [
      { href: '#cviky', label: 'Techniky' },
      { href: '#technika', label: 'Jak to funguje' },
      { href: '#laborator', label: 'Laboratoř' },
      { href: '#novinky', label: 'Novinky' },
      { href: '#prismatic', label: 'Prismatic' },
      { href: '#algoglyph', label: 'algoglyph' },
      { href: '#faq', label: 'Otázky' },
    ],
    open: 'Otevřít deník',
    theme: 'Přepnout světlý a tmavý vzhled',
    menu: 'Otevřít menu',
  },
  hero: {
    kicker: 'Pohotovost pro tvou techniku',
    titleTop: 'Tréninkový',
    titleBottom: 'deník.',
    lead:
      'Telefon opřený o láhev, rukavice na rukou. Zapni kameru. BoxER pozná, co děláš, '
      + 'spočítá to a řekne, kde ti povoluje forma. Nic nevyplňuješ.',
    promise: 'Zkus to hned: bez instalace, bez účtu, nic neopustí tvoje zařízení.',
    camera: 'Zapnout kameru',
    demo: 'Ukázka bez kamery',
    routine: 'Spustit sestavu',
    privacy: 'Snímky z kamery neopustí tvoje zařízení.',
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
      body:
        'Kliky, točení rukama, nebo shadowboxing. Záznam otevře sám a po pauze ho sám zavře.',
      mechanism:
        `Trenér (Coach) uzná cvik, když důkaz vydrží ${num(DETECT_HOLD / 1000)} s, a záznam `
        + `zavře po ${num(END_IDLE / 1000)} s bez cviku.`,
      points: [
        `Kliky: trup nakloněný aspoň ${PLANK_TILT}° od svislice`,
        'Točení: paže opisují celé kruhy a pořád se točí',
        'Shadowbox: přišel úder, nebo držíš kryt',
      ],
      links: [
        { label: 'src/analysis/coach.ts', path: 'src/analysis/coach.ts' },
        { label: 'Pravidla: který cvik', path: `${RULES}#which-exercise-coachts` },
      ],
    },
    {
      id: 'diagnoza',
      station: 'Diagnóza',
      title: 'Chyby pojmenované napřímo.',
      body:
        'Každá diagnóza má pravidlo a práh. Dozvíš se ji během série, ne z grafu po tréninku.',
      mechanism: 'Analyzátory kliků, točení a úderů: čisté funkce, snímek dovnitř, nález ven.',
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
      body:
        'Točení rukama → kliky → shadowboxing. Mezi kliky a boxem počká, než si nasadíš '
        + 'rukavice. Čekání se do práce nepočítá.',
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
      body:
        'Čísla jsou naměřená, ne odhadnutá. Kontrolní trénink: 900 s měřené práce, 285 s pauz, '
        + '20 kliků, 8 sérií a kol. Jeden zápis, i když se uložení opakuje.',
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
      label: 'Úhel lokte v čase během deseti kliků s prahy pro nahoře, mělký klik a dole',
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
      label: 'Úhel paží v předozadní rovině v čase, pět otáček dopředu a pět dozadu',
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
      'Tři pohyby, které BoxER právě umí rozpoznat. Každý nákres ukazuje jednoduchý průběh; '
      + 'kamera sleduje klouby, sílu nevidí.',
    label: 'Schematické znázornění',
    try: 'Ukázat v simulátoru',
    items: [
      {
        id: 'pushups',
        name: 'Kliky',
        position: 'Záběr z boku',
        summary:
          'Začni v pevné opoře: dlaně pod rameny, hlava, trup i nohy v jedné linii. Lokty '
          + 'pokrč kontrolovaně a vrať se do vzporu; neprohýbej bedra ani nezvedej pánev.',
        phases: [
          'Nahoře paže téměř propni a tělo drž jako prkno.',
          `Klesni tak, aby úhel lokte prošel pod ${PUSHUP_DOWN}°. Mělčí pohyb se zapíše jako `
            + 'částečné opakování, ne jako plný klik.',
          `Po návratu nad ${PUSHUP_UP}° se klik započítá. Kamera současně sleduje linii `
            + 'rameno–kyčel–kotník a rozliší propadlá nebo příliš vysoko zvednutá záda.',
        ],
        source: { label: 'Analyzátor kliků', path: 'src/analysis/pushups.ts' },
        motion: 'pushups',
      },
      {
        id: 'circles',
        name: 'Kroužení pažemi',
        position: 'Záběr zepředu nebo z boku',
        summary:
          'Postav se rovně a veď obě paže plynule do celého kruhu. Dělej několik otoček '
          + 'jedním směrem a potom změň směr; pohyb nemusí být dokonale souměrný.',
        phases: [
          'Drž lokty co nejvíc otevřené a opisuj kruh celou paží od ramene.',
          'Dokončená otočka se započítá jen jednou, v rovině, kterou model vidí nejlépe.',
          `Když zápěstí zůstává blízko ramene (méně než ${num(CIRCLE_RADIUS * 100)} % délky `
            + `paže), kruh je malý. Loket pod ${ARMS_STRAIGHT}° po většinu otočky znamená `
            + 'pokrčené paže.',
        ],
        source: { label: 'Analyzátor kroužení', path: 'src/analysis/armCircles.ts' },
        motion: 'circles',
      },
      {
        id: 'shadowbox',
        name: 'Shadowboxing',
        position: 'Záběr zepředu',
        summary:
          'Stůj uvolněně, bradu chraň a mezi údery vracej ruce ke krytu. Střídej přímé údery, '
          + 'hák a zvedák bez soupeře a bez kontaktu.',
        phases: [
          'Přímý úder veď přibližně ve výšce ramene a ruku vrať zpět před dalším úderem.',
          'Hák opisuje oblouk dovnitř; zvedák vede pěst vzhůru k úrovni ramene.',
          `BoxER rozlišuje tři druhy úderu, sleduje propnutí přímého úderu a podíl času s `
            + `rukama u krytu. Kryt spuštěný déle než ${num(GUARD_GRACE / 1000)} s ohlásí.`,
        ],
        source: { label: 'Analyzátor úderů', path: 'src/analysis/shadowbox.ts' },
        motion: 'shadowbox',
      },
    ],
  },
  pipeline: {
    title: 'Jak to funguje',
    lead: 'Pět stanic, jeden směr. Každá dělá jednu věc a dá se otestovat zvlášť.',
    label: 'Schéma: kamera, body těla, trenér, časovač, deník',
    steps: [
      { id: 'camera', name: 'Kamera', detail: 'getUserMedia', path: 'src/vision/camera.ts' },
      {
        id: 'pose',
        name: 'Body těla',
        detail: `${LANDMARK_COUNT} bodů, MediaPipe`,
        path: 'src/vision/pose.ts',
      },
      {
        id: 'kernel',
        name: 'Jádro',
        detail: `Rust → WASM, ${ANGLES.length} úhlů`,
        path: 'src/kernel/index.ts',
      },
      {
        id: 'coach',
        name: 'Trenér',
        detail: 'cvik, počty, chyby',
        path: 'src/analysis/coach.ts',
      },
      {
        id: 'runner',
        name: 'Časovač',
        detail: 'fáze, pauzy, signály',
        path: 'src/workout/runner.ts',
      },
      { id: 'journal', name: 'Deník', detail: 'jeden záznam', path: 'src/store/journal.ts' },
    ],
    prose: [
      [
        'Kamera posílá snímky do modelu ',
        { text: 'MediaPipe Pose', path: 'src/vision/pose.ts' },
        `. Ten z každého vyčte ${LANDMARK_COUNT} bodů těla dvakrát: v obraze a v metrech `
        + 'kolem boků. Běží ve WebAssembly v tvém prohlížeči; snímek nikam neodchází.',
      ],
      [
        'Než body dojdou k trenérovi, projdou jádrem napsaným v Rustu a přeloženým do '
        + `WebAssembly (`,
        { text: 'crates/kernel', path: 'crates/kernel/src/lib.rs' },
        `). Filtr One Euro uklidní třes kamery ve všech ${CHANNELS} souřadnicích a jádro `
        + `změří ${ANGLES.length} úhlů kloubů. Stejnou matematiku má i dvojče v TypeScriptu (`,
        { text: 'kernel/index.ts', path: 'src/kernel/index.ts' },
        '), které slouží jako záloha a jako orákulum testů; podrobně v ',
        { text: 'docs/wasm.md', path: 'docs/wasm.md' },
        '.',
      ],
      [
        `Trenér pošle každý snímek všem ${EXERCISES.length} analyzátorům najednou a podle `
        + 'důkazů pozná cvik (',
        { text: 'coach.ts', path: 'src/analysis/coach.ts' },
        '). Analyzátory jsou čisté funkce, takže je testy krmí stejnými snímky jako kamera. '
        + 'Prahy a pravidla popisuje ',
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
      },
      {
        name: 'TypeScript a Vite',
        detail: 'Analyzátory jako čisté funkce, otestované bez prohlížeče.',
        path: 'src/analysis/coach.ts',
      },
      {
        name: 'Flowbite Pro a Tailwind',
        detail: 'Jeden vizuální systém pro web i aplikaci.',
        path: 'src/landing/landing.css',
      },
      {
        name: 'p5.js a ECharts',
        detail: 'Simulátory místo obrázků. Každý graf je živý výpočet.',
        path: 'src/landing/hero.ts',
      },
      {
        name: 'Alpine.js',
        detail: 'Stav stránky v adrese: odkaz otevře přesně ten pohled.',
        path: 'src/landing/main.ts',
      },
      {
        name: 'Playwright',
        detail: 'Testy ve skutečném Chromiu, včetně falešné kamery.',
        path: 'tests/e2e/landing.spec.ts',
      },
    ],
  },
  teaser: {
    title: 'Jak to počítá',
    lead: 'Žádné odhady. Každé číslo na téhle stránce spočítal stejný kód, který běží v '
      + 'aplikaci.',
    stats: [
      { value: String(LANDMARK_COUNT), label: 'bodů těla v každém snímku' },
      { value: String(EXERCISES.length), label: 'cviky, každý s vlastním analyzátorem' },
      { value: String(ANGLES.length), label: 'úhlů kloubů z jádra v Rustu' },
      { value: '0', label: 'snímků odeslaných mimo tvé zařízení' },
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
  studio: {
    title: 'Syntetický sportovec',
    lead: 'Sestav sportovce a kombinaci, nastav kameru a sleduj vedle sebe, co sportovec '
      + 'skutečně dělá, co virtuální kamera ohlásila a co z toho poznal trenér aplikace. Celý '
      + 'pokus je jeden scénář: stáhneš ho jako JSON, upravíš a zase načteš.',
    synthetic: 'Syntetický pokus: ukazuje, jak se analyzátory chovají na známém pohybu, '
      + 'a nic neříká o přesnosti na lidech.',
    preset: 'Pohyb',
    stance: 'Postoj',
    stances: { orthodox: 'Ortodoxní', southpaw: 'Opačný' },
    reps: 'Opakování',
    speed: 'Tempo',
    seed: 'Semínko šumu',
    noise: 'Třes kamery',
    noiseUnit: 'cm',
    occlude: 'Zakryté zápěstí',
    occlusions: { none: 'žádné', leadWrist: 'přední ruka', rearWrist: 'zadní ruka' },
    dropout: 'Ztracené snímky',
    play: 'Přehrát',
    pause: 'Pozastavit',
    reset: 'Výchozí nastavení',
    time: 'Čas pokusu',
    canvas: 'Kostra sportovce: šedě skutečnost, barevně co ohlásila kamera',
    truth: 'Skutečnost',
    truthExplain: 'Co sportovec právě dělá, známé z konstrukce scénáře.',
    observed: 'Kamera',
    observedExplain: 'Simulovaná kamera: šum, zakrytí, ztracené snímky. Není to MediaPipe.',
    recognised: 'Trenér',
    recognisedExplain: 'Co trenér aplikace poznal z bodů, které kamera ohlásila.',
    rest: 'klid',
    seen: 'všechny klouby vidět',
    hidden: 'skryté klouby:',
    dropped: 'snímek ztracen',
    nobody: 'nikdo',
    nothingYet: 'zatím nic',
    matched: 'shoda',
    missed: 'přehlédl',
    extra: 'navíc',
    json: 'Scénář jako JSON',
    download: 'Stáhnout JSON',
    apply: 'Načíst JSON',
    custom: 'Běží vlastní scénář z JSON; změna nastavení se vrátí k předvolbám.',
    invalid: 'Scénář nejde použít',
    actions: {
      jab: 'direkt', cross: 'zadní direkt', hook: 'hák', uppercut: 'zvedák',
      bodyHook: 'hák na tělo', bodyUppercut: 'zvedák na tělo', overhand: 'overhand',
      slip: 'úhyb', roll: 'rolování', duck: 'podřep', block: 'kryt', parry: 'odražení',
      rep: 'opakování', circle: 'kruh', straight: 'direkt', forward: 'kruh dopředu',
      backward: 'kruh dozadu',
      bodyJab: 'direkt na tělo', bodyCross: 'zadní direkt na tělo', bodyStraight: 'direkt na tělo',
      stepForward: 'krok vpřed', stepBack: 'krok vzad', stepLeft: 'úkrok vlevo',
      stepRight: 'úkrok vpravo', shuffle: 'přísunový poskok', pendulum: 'kyvadlový krok',
      switchStance: 'změna postoje', angleStep: 'krok do úhlu', circling: 'obcházení',
      leadPivot: 'otočka na přední noze', rearPivot: 'otočka na zadní noze',
      lungeLeft: 'výpad levou', lungeRight: 'výpad pravou', left: 'výpad levou',
      right: 'výpad pravou', heldS: 'sekunda výdrže', hold: 'výdrž',
    } as Record<string, string>,
    roles: { lead: 'přední', rear: 'zadní' } as Record<string, string>,
  },
  carousel: {
    title: 'Ukázky',
    lead: 'Obrázky vygenerované z ukázkového sportovce a ze skutečného kódu při každém '
      + 'sestavení. Nic tu není nakreslené rukou.',
    label: 'Galerie odvozených obrázků',
    previous: 'Předchozí obrázek',
    next: 'Další obrázek',
    pause: 'Zastavit přehrávání',
    play: 'Spustit přehrávání',
    slide: 'Obrázek',
    open: 'Otevřít v plné velikosti',
  },
  journey: {
    title: 'Snímek po snímku',
    lead: 'Co se stane s jedním snímkem z kamery, než se z něj stane číslo v deníku. Šest '
      + 'stanic, jeden směr, všechno v tvém prohlížeči.',
    figure: 'journey',
    alt: 'Šest stanic jednoho snímku: kamera, body těla, jádro, analyzátory, trenér, deník',
  },
  news: {
    title: 'Novinky',
    lead: 'Co v aplikaci přibylo. Všechno jde hned vyzkoušet a všechno má dokumentaci.',
    doc: 'Dokumentace',
    open: {
      camera: 'Zapnout kameru',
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
    alt: 'BoxER uprostřed rodiny Prismatic: Prismatic, Majordomus, Prismatic Pocket, algoglyph',
  },
  algoglyph: {
    title: 'algoglyph: fyzika za pohybem',
    lead: 'algoglyph je sesterská galerie živých simulací: algoritmy a fyzika kreslené jako '
      + 'glyfy, každá tabule běží v prohlížeči, parametry jsou ovladače a každé číslo je '
      + 'změřené z běžícího stavu. Několik tabulí vysvětluje přesně to, co dělá BoxER.',
    figure: 'algoglyph-bridge',
    alt: 'Čtyři grafy z ukázkového sportovce vedle tabulí algoglyphu, které je vysvětlují',
    live: (n: number) => `Živých tabulí v katalogu algoglyphu: ${n}.`,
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
      a: 'Prahy jsou laděné na kinematickém modelu a hlídané testy. Skutečnou přesnost potvrdí '
        + 'tvoje tréninky; když se kamera splete, záznam opravíš.',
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
      a: 'Na kliky z boku, na točení a box zepředu. Celé tělo v záběru, světlo za kamerou.',
    },
    {
      q: 'Funguje to s notebookem na stole?',
      a: 'Ano. Notebook vidí jen horní polovinu těla a k přítomnosti stačí jedno viditelné '
        + 'rameno. Točení a box se poznají, kliky z takového obrazu ne.',
      link: { label: 'Pravidla: přítomnost', path: `${RULES}#presence-bodyts` },
    },
    {
      q: 'Co je Prismatic?',
      a: 'Rodina projektů stejného autora: rozhodovací a OSINT pracoviště Prismatic, dohled nad '
        + 'AI agenty Majordomus, Prismatic Pocket pro Flipper Zero a galerie simulací algoglyph.',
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
