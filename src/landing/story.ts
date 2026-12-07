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
import { LANDMARK_COUNT } from '../vision/types';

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
} as const;

export type AppRoute = keyof typeof APP_ROUTES;

const RULES = 'docs/recognition.md';

export const STORY = {
  brand: { name: 'Prismatic', box: 'Box', er: 'ER' },
  meta: {
    title: 'Prismatic BoxER — pohotovost pro tvou techniku',
    description:
      'Zapni kameru a trénuj. BoxER v prohlížeči pozná točení rukama, kliky i shadowboxing, '
      + 'počítá opakování, hlídá techniku a zapíše jeden záznam. Snímky neopustí zařízení.',
  },
  nav: {
    links: [
      { href: '#prijem', label: 'Příběh' },
      { href: '#simulator', label: 'Simulátor' },
      { href: '#vitalni-funkce', label: 'Vitální funkce' },
      { href: '#cviky', label: 'Techniky' },
      { href: '#technika', label: 'Jak to funguje' },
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
      + 'kamera sleduje klouby, ne rychlost ani sílu.',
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
        'Trenér pošle každý snímek všem třem analyzátorům najednou a podle důkazů pozná cvik (',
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
  ] satisfies Faq[],
  footer: {
    note: 'Prismatic BoxER. Otevřený kód pod licencí MIT.',
    source: 'Zdrojový kód na GitHubu',
    app: 'Aplikace',
    ecosystem: 'Postaveno na',
  },
} as const;
