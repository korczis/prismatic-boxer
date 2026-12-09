// Where BoxER belongs: the Prismatic family it is part of, algoglyph (its sister gallery of live
// simulations), and the capabilities that landed lately. One module in two languages: the landing
// page reads the Czech half (src/landing/render.ts), the README the English one
// (scripts/readme.mjs), so the two never tell different stories. Every claim links either to a
// public page of the project it names or to the file of this repository that makes it true; no
// private repository or path is named (rule project.nda-never-named).

/** A text in the landing's language and the README's. */
export interface Bilingual {
  cs: string;
  en: string;
}

/** A public project of the family: its live site and its source. */
export interface Sibling {
  id: string;
  name: string;
  url: string;
  source: string;
  role: Bilingual;
  body: Bilingual;
}

/** One thing BoxER shares with the family, and the file of this repository that proves it. */
export interface Shared {
  id: string;
  /** The sibling it comes from (Sibling.id). */
  from: string;
  title: Bilingual;
  body: Bilingual;
  path: string;
}

/**
 * A plate of algoglyph that explains a piece of BoxER's mechanics (its title: the catalogue).
 * This list is the one declaration of which plate explains what: the landing's algoglyph
 * section, the README, the entity pages (src/ui/plates.ts), the glossary, docs/glossary.md and
 * the `algoglyph` region of every document it names are all written from it.
 */
export interface Plate {
  id: string;
  /** The file of this repository whose mechanics the plate draws. */
  path: string;
  body: Bilingual;
  /** The rows of the app whose subject the plate explains (`#/k/<kind>/<id>`); a glossary entry
   *  is the row its glossary id resolves to (src/entities/kinds/refs.ts). */
  about: readonly Ref[];
  /** The sections of docs/*.md (`path#anchor`) where its subject is explained. */
  docs: readonly string[];
  /** The plate simulates physics a camera does not measure, so BoxER cites it as a model. */
  model?: boolean;
}

/** A capability that landed lately: what it does, where to use it and where it is explained. */
export interface News {
  id: string;
  title: Bilingual;
  body: Bilingual;
  /** Its documentation in this repository. */
  doc: string;
  /** The pages of the app that hold it. */
  routes?: Array<'camera' | 'glossary' | 'guides' | 'plans' | 'technique'>;
  /** A derived figure of public/fig/ (landing and README), or one of docs/img/ (README only). */
  figure?: { name: string; alt: Bilingual };
  image?: { path: string; alt: string };
}

import type { Ref } from '../entities/types';
import { ALGOGLYPH_CATALOGUE } from './algoglyph-catalogue';

export const ALGOGLYPH_URL = 'https://korczis.github.io/algoglyph/';

/** How many live plates algoglyph's catalogue held when the snapshot was taken. */
export const ALGOGLYPH_LIVE = ALGOGLYPH_CATALOGUE.live;

/** A linked plate's title, as algoglyph's own catalogue names it. */
export function plateTitle(id: string): string {
  const p = ALGOGLYPH_CATALOGUE.plates.find((x) => x.id === id);
  if (!p) throw new Error(`plate ${id} is not in the algoglyph snapshot; run scripts/algoglyph.mjs`);
  return p.title;
}
export const ALGOGLYPH_SOURCE = 'https://github.com/korczis/algoglyph';

/** The address of one algoglyph plate on its live site. */
export const plateUrl = (id: string): string => `${ALGOGLYPH_URL}#/p/${id}`;

export const FAMILY: Sibling[] = [
  {
    id: 'prismatic',
    name: 'Prismatic',
    url: 'https://korczis.github.io/prismatic-site/',
    source: 'https://github.com/korczis/prismatic-site',
    role: {
      cs: 'Rozhodovací a OSINT pracoviště',
      en: 'A decision-support and OSINT workspace',
    },
    body: {
      cs: 'Platforma pro due diligence a zpravodajskou práci postavená na Elixiru a Phoenixu. '
        + 'Její veřejný web skládá architekturu, aplikace, rozhodnutí a doktrínu přímo '
        + 'z repozitáře platformy.',
      en: 'A platform for due diligence and intelligence work, built on Elixir and Phoenix. Its '
        + 'public site assembles the architecture, applications, decisions and doctrine straight '
        + 'from the platform\'s repository.',
    },
  },
  {
    id: 'majordomus',
    name: 'Majordomus',
    url: 'https://majordomus.dev/',
    source: 'https://github.com/korczis/prismatic-majordomus',
    role: {
      cs: 'Dohled nad AI agenty',
      en: 'Supervision of AI agents',
    },
    body: {
      cs: 'Jedna politika pro každý AI nástroj, úkoly s vymezeným rozsahem a smlouvou o '
        + 'dokončení, pravidla a brány. Velkou část kódu BoxERu píšou agenti; Majordomus '
        + 'jim říká jak a ověřuje, že to opravdu udělali.',
      en: 'One policy for every AI tool, scoped tasks with a finish contract, rules and gates. '
        + 'Agents write much of BoxER\'s code; Majordomus tells them how and checks that they '
        + 'really did it.',
    },
  },
  {
    id: 'pocket',
    name: 'Prismatic Pocket',
    url: 'https://korczis.github.io/prismatic-flipperzero/',
    source: 'https://github.com/korczis/prismatic-flipperzero',
    role: {
      cs: 'Znalosti offline na Flipper Zero',
      en: 'Offline knowledge on a Flipper Zero',
    },
    body: {
      cs: 'Kniha o epistemické sebeobraně zkompilovaná do aplikace pro Flipper Zero. Stejná '
        + 'rodina, stejné pravidlo: všechno běží na zařízení, nic se neodesílá.',
      en: 'A book on epistemic self-defence compiled into a Flipper Zero app. Same family, same '
        + 'rule: everything runs on the device and nothing is sent anywhere.',
    },
  },
  {
    id: 'algoglyph',
    name: 'algoglyph',
    url: ALGOGLYPH_URL,
    source: ALGOGLYPH_SOURCE,
    role: {
      cs: 'Algoritmy a fyzika jako živé glyfy',
      en: 'Algorithms and physics drawn as live glyphs',
    },
    body: {
      cs: 'Galerie tabulí: každá je jeden algoritmus nebo fyzikální systém běžící v '
        + 'prohlížeči, s parametry jako ovladači a čísly měřenými z běžícího stavu.',
      en: 'A gallery of plates: each is one algorithm or physical system running in the '
        + 'browser, with its parameters as controls and its numbers measured from the running '
        + 'state.',
    },
  },
];

export const SHARED: Shared[] = [
  {
    id: 'supervision',
    from: 'majordomus',
    title: { cs: 'Dohled Majordomu', en: 'Supervised by Majordomus' },
    body: {
      cs: 'Vrstva .ai s pravidly, branami a životním cyklem úkolu; úkol je hotový, až když je '
        + 'na main, nasazený a ověřený v prohlížeči.',
      en: 'An .ai layer of rules, gates and a task lifecycle; a task is done only when it is on '
        + 'main, deployed, and verified in a browser.',
    },
    path: '.ai/README.md',
  },
  {
    id: 'ui',
    from: 'prismatic',
    title: { cs: 'Jeden vizuální systém', en: 'One visual system' },
    body: {
      cs: 'Flowbite Pro na Tailwindu, Alpine.js a ECharts: stejné stavební kameny, ze kterých '
        + 'je postavený web Prismaticu.',
      en: 'Flowbite Pro on Tailwind, Alpine.js and ECharts: the same building blocks the '
        + 'Prismatic site is built from.',
    },
    path: '.ai/repo/rules/project/flowbite-gate.v1.md',
  },
  {
    id: 'derived',
    from: 'prismatic',
    title: { cs: 'Odvozená dokumentace', en: 'Derived documentation' },
    body: {
      cs: 'Čísla a obrázky se generují z kódu a CI odmítne zastaralou kopii, stejně jako '
        + 'web Prismaticu, který se těží z repozitáře platformy.',
      en: 'Numbers and figures are generated from the code and CI refuses a stale copy, as the '
        + 'Prismatic site is mined from the platform\'s repository.',
    },
    path: 'scripts/readme.mjs',
  },
  {
    id: 'local',
    from: 'pocket',
    title: { cs: 'Data zůstávají u tebe', en: 'Data stays on the device' },
    body: {
      cs: 'Žádný server, žádná telemetrie. CSP každé stránky blokuje požadavky skriptů '
        + 'na jiné weby a test v prohlížeči sleduje ukázkový trénink i kameru: nic nemíří jinam.',
      en: 'No server, no telemetry. The CSP of every page blocks script requests to other '
        + 'sites, and a browser test watches a demo training and a camera session: nothing goes '
        + 'anywhere else.',
    },
    path: '.ai/repo/rules/project/user-data-stays-local.v1.md',
  },
  {
    id: 'simulators',
    from: 'algoglyph',
    title: { cs: 'Simulátory místo obrázků', en: 'Simulators over pictures' },
    body: {
      cs: 'p5.js v instančním režimu, stav v adrese, pauza mimo obrazovku, ohled na omezený '
        + 'pohyb, čísla měřená z běžícího modelu.',
      en: 'p5.js in instance mode, state in the address, paused off screen, reduced motion '
        + 'respected, numbers measured from the running model.',
    },
    path: '.ai/repo/rules/project/viz-ergonomics.v1.md',
  },
  {
    id: 'wasm',
    from: 'algoglyph',
    title: { cs: 'Rust ve WebAssembly', en: 'Rust in WebAssembly' },
    body: {
      cs: 'Výpočetní jádro v Rustu přeložené do WebAssembly, s dvojčetem v TypeScriptu jako '
        + 'testovacím orákulem; algoglyph tak počítá svoje hledání cest.',
      en: 'A compute kernel in Rust compiled to WebAssembly with a TypeScript twin as its test '
        + 'oracle; algoglyph computes its path-finding experiment the same way.',
    },
    path: 'docs/wasm.md',
  },
];

const REC = 'docs/recognition.md';
const metric = (id: string): Ref => ({ kind: 'metric', id });
const term = (id: string): Ref => ({ kind: 'term', id });
const constant = (id: string): Ref => ({ kind: 'constant', id });

export const PLATES: Plate[] = [
  {
    id: 'driven-oscillator',
    path: 'src/demo/synth.ts',
    body: {
      cs: 'Kliky ukázkového sportovce jsou kmitání: ramena jdou nahoru a dolů jako kosinus. '
        + 'Tabule ukazuje rovnici takového pohybu, s tlumením a buzením.',
      en: 'The demo athlete\'s push-ups are an oscillation: the shoulders rise and fall as a '
        + 'cosine. The plate integrates the equation of such motion, damped and driven.',
    },
    about: [],
    docs: [],
  },
  {
    id: 'lissajous',
    path: 'src/analysis/armCircles.ts',
    body: {
      cs: 'Zápěstí při točení obíhá rameno: jeho dvě souřadnice jsou dvě sinusovky posunuté o '
        + 'čtvrt periody, Lissajousův obrazec 1 : 1. Z boku kruh, zepředu čára.',
      en: 'In arm circles the wrist orbits the shoulder: its two coordinates are two sinusoids a '
        + 'quarter period apart, the 1 : 1 Lissajous figure. A circle from the side, a line from '
        + 'the front.',
    },
    about: [{ kind: 'exercise', id: 'armCircles' }, term('circle')],
    docs: [`${REC}#arm-circles-armcirclests`],
  },
  {
    id: 'human-pointing',
    path: 'src/analysis/shadowbox.ts',
    body: {
      cs: 'Skutečná ruka se natahuje s minimálním trhnutím (minimum jerk). Ukázkový direkt je '
        + 'jednodušší půlsinus; obrázek níže je kreslí vedle sebe.',
      en: 'A real hand reaches along a minimum-jerk profile. The demo jab is a simpler half sine; '
        + 'the figure below draws the two side by side.',
    },
    about: [{ kind: 'technique', id: 'jab' }, metric('jerk')],
    docs: [],
  },
  {
    id: 'biquad-filters',
    path: 'src/kernel/index.ts',
    body: {
      cs: 'Jádro BoxERu tlumí třes kamery filtrem One Euro, adaptivní dolní propustí. Tabule '
        + 'ukazuje, co dolní propust se signálem dělá, pól po pólu.',
      en: 'BoxER\'s kernel calms camera jitter with a One Euro filter, an adaptive low-pass. The '
        + 'plate shows what a low-pass does to a signal, pole by pole.',
    },
    about: [term('oneEuro')],
    docs: ['docs/wasm.md#the-filter'],
  },
  {
    id: 'one-euro-filter',
    path: 'src/kernel/index.ts',
    body: {
      cs: 'Přesně ten filtr, který jádro BoxERu pouští na každou souřadnici každého bodu: při '
        + 'pomalém pohybu nízká mezní frekvence a klid, při rychlém vysoká a skoro žádné '
        + 'zpoždění. Na tabuli si jeho dva parametry nastavíš sám.',
      en: 'The very filter BoxER\'s kernel runs over every coordinate of every landmark: a low '
        + 'cutoff and calm when the motion is slow, a high one and hardly any lag when it is '
        + 'fast. The plate lets you set its two parameters yourself.',
    },
    about: [term('oneEuro')],
    docs: ['docs/wasm.md#the-filter'],
  },
  {
    id: 'landmark-filters',
    path: 'src/kernel/index.ts',
    body: {
      cs: 'Klouzavý průměr, One Euro a Kalman na jedné nahrávce direktů, měřené na tom, na čem '
        + 'záleží: chvění v klidu, zpoždění při výpadu a špičková rychlost. Ukazuje zpoždění, '
        + 'kvůli kterému BoxER čte údery ještě před filtrem.',
      en: 'An exponential average, One Euro and a Kalman filter on one recording of jabs, measured '
        + 'on what matters: the jitter at rest, the lag on the way out and the peak speed. It '
        + 'shows the lag for which BoxER reads punches before the filter.',
    },
    about: [term('oneEuro'), term('landmark')],
    docs: ['docs/wasm.md#the-filter', `${REC}#punches-and-the-filter`],
  },
  {
    id: 'joint-angle',
    path: 'src/kernel/index.ts',
    body: {
      cs: 'Každý úhel kloubu v BoxERu je úhel mezi třemi body z kamery. Tabule ukazuje, o kolik '
        + 'ho pohne pár pixelů šumu, proč natažená paže nikdy nevyjde na 180° a proč úhel v '
        + 'obraze není úhel kloubu, když se tělo natočí.',
      en: 'Every joint angle in BoxER is the angle between three points from the camera. The plate '
        + 'shows how far a few pixels of noise move it, why a straight arm never reads 180° and '
        + 'why the picture\'s angle is not the joint\'s when the body turns.',
    },
    about: [metric('elbowAngle'), metric('shoulderAngle'), metric('hipAngle'),
      metric('kneeAngle'), metric('bodyLineAngle'), term('range')],
    docs: ['docs/wasm.md#the-angles', 'docs/biomechanics.md#joints'],
  },
  {
    id: 'rep-counting',
    path: 'src/analysis/pushups.ts',
    body: {
      cs: 'BoxER počítá klik a dřep dvěma prahy a stavem: dolů pod jeden, zpátky nad druhý. '
        + 'Tabule staví vedle sebe jeden práh, který napočítá i šum, a takovou hysterezi, která '
        + 'napočítá každé opakování jednou.',
      en: 'BoxER counts a push-up and a squat with two thresholds and a state: down past one, back '
        + 'past the other. The plate puts one threshold, which counts the noise too, beside such '
        + 'a hysteresis, which counts each repetition once.',
    },
    about: [term('rep'), { kind: 'exercise', id: 'pushups' }, { kind: 'exercise', id: 'squats' },
      constant('PUSHUP_DOWN'), constant('PUSHUP_UP'), constant('SQUAT_DOWN'),
      constant('SQUAT_UP'), metric('reps')],
    docs: [`${REC}#push-ups-pushupsts`, `${REC}#squats-squatsts`],
  },
  {
    id: 'punch-impulse',
    path: 'src/biomech/metrics.ts',
    model: true,
    body: {
      cs: 'Model, ne měření: dopad úderu jako dvě tělesa s pružinou a tlumičem. Kontakt skončí '
        + 'dřív než jeden snímek kamery, takže sílu nárazu kamera nevidí. Síla v BoxERu je odhad '
        + 'z hmotnosti zadané v nastavení (do té doby výchozí) a průměr přes celý úder.',
      en: 'A model, not a measurement: a punch landing as two bodies with a spring and a damper. '
        + 'Contact is over within one camera frame, so a camera does not see the impact force. '
        + 'BoxER\'s force is an estimate from the body mass set in Settings (a default until '
        + 'then) and a mean over the whole stroke.',
    },
    about: [metric('punchForce'), metric('punchEnergy'), metric('punchMass')],
    docs: ['docs/biomechanics.md#punches'],
  },
  {
    id: 'kinetic-chain',
    path: 'src/kernel/biomech.ts',
    model: true,
    body: {
      cs: 'Model: úder začíná v kyčlích, pokračuje rameny a končí pěstí. BoxER měří, o kolik '
        + 'milisekund se před vrcholem rychlosti zápěstí nejrychleji točí linie kyčlí a ramen; '
        + 'tabule ukazuje, proč na tom pořadí záleží.',
      en: 'A model: the punch starts in the hips, goes on through the shoulders and ends in the '
        + 'fist. BoxER measures how many milliseconds before the wrist\'s peak speed the hip and '
        + 'shoulder lines turn fastest; the plate shows why that order matters.',
    },
    about: [metric('chainHip'), metric('chainShoulder'), metric('trunkRotation')],
    docs: ['docs/biomechanics.md#punches'],
  },
  {
    id: 'dynamic-time-warping',
    path: 'src/analysis/grading.ts',
    body: {
      cs: 'BoxER úder se vzorem trenéra nesrovnává: známku skládá z prahů na částech úderu. '
        + 'Tabule ukazuje metodu, která by to uměla bez ohledu na tempo, a kde selže.',
      en: 'BoxER does not compare a punch with a coach\'s template: it scores each punch with '
        + 'thresholds on its parts. The plate shows the method that would, whatever the tempo, '
        + 'and where it fails.',
    },
    about: [{ kind: 'measure', id: 'score' }],
    docs: [`${REC}#grading-gradingts`],
  },
  {
    id: 'reaction-time',
    path: 'src/ar/judge.ts',
    body: {
      cs: 'Reakce v drilu s lapami se měří od objevení lapy po dopad úderu, který rozpoznávání '
        + 'uzná. Je v ní tedy i pohyb a zpoždění rozpoznávání; tabule ukazuje, jak práh '
        + 'detektoru a snímková frekvence takový čas posunou.',
      en: 'The pads drill times a reaction from the pad going up to the landing of the punch '
        + 'recognition accepts, so the time holds the movement and the recogniser\'s delay too; '
        + 'the plate shows how a detector\'s threshold and the frame rate shift such a time.',
    },
    about: [],
    docs: ['docs/ar.md#how-a-hit-is-judged'],
  },
];

const sameRef = (a: Ref, b: Ref): boolean => a.kind === b.kind && a.id === b.id;

/** The plates that explain a row of the app, in the order PLATES lists them. */
export const platesAbout = (r: Ref): Plate[] =>
  PLATES.filter((p) => p.about.some((a) => sameRef(a, r)));

/** The plates whose subject a document (`docs/<name>.md`) explains. */
export const platesInDoc = (file: string): Plate[] =>
  PLATES.filter((p) => p.docs.some((d) => d.split('#')[0] === file));

export const NEWS: News[] = [
  {
    id: 'desk',
    doc: 'docs/recognition.md#presence-bodyts',
    title: { cs: 'Kamera u stolu', en: 'A camera at a desk' },
    body: {
      cs: 'Notebook vidí jen horní polovinu těla. K přítomnosti teď stačí jedno viditelné '
        + 'rameno; kliky se z takového obrazu nikdy nepoznají, točení a box ano.',
      en: 'A laptop sees only the upper body. Presence now needs one visible shoulder; push-ups '
        + 'are never recognised from such a picture, arm circles and shadowboxing are.',
    },
    figure: {
      name: 'desk-view',
      alt: {
        cs: 'Ukázkový sportovec celý a tentýž za stolem, boky, kolena a kotníky mimo záběr',
        en: 'The demo athlete in full view and the same pose at a desk, hips, knees and ankles out '
          + 'of frame',
      },
    },
  },
  {
    id: 'planes',
    doc: 'docs/recognition.md#arm-circles-armcirclests',
    title: { cs: 'Točení v obou rovinách', en: 'Arm circles in both planes' },
    body: {
      cs: 'Kruh, který z boku vidíš celý, je zepředu jen čára, a mlýnek naopak. Každá paže se '
        + 'teď čte v obou rovinách zvlášť a průměrují se otáčky, ne polohy.',
      en: 'A circle you see whole from the side is a line from the front, and a windmill the '
        + 'other way round. Each arm is now read in both planes on its own, and the arms\' '
        + 'turns are averaged, never their positions.',
    },
    figure: {
      name: 'arm-planes',
      alt: {
        cs: 'Dráha zápěstí při točení z boku a zepředu, pro kruhy dopředu a pro mlýnek',
        en: 'The wrist\'s path in arm circles seen from the side and from the front, for forward '
          + 'circles and for a windmill',
      },
    },
  },
  {
    id: 'biomechanics',
    doc: 'docs/biomechanics.md',
    routes: ['camera', 'technique'],
    title: { cs: 'Biomechanika živě', en: 'Biomechanics, live' },
    body: {
      cs: 'Rychlost zápěstí, úhly kloubů a energie pohybu přes obraz z kamery a v živých '
        + 'grafech, počítané jádrem v Rustu. Co v sobě má hmotnost nebo sílu, je odhad a je '
        + 'tak označené; kamera žádnou sílu nevidí.',
      en: 'Wrist speed, joint angles and the energy of the movement over the camera picture and '
        + 'in live charts, computed by the Rust kernel. Anything with a mass or a force in it is '
        + 'an estimate and marked as one; the camera sees no force.',
    },
    image: {
      path: 'docs/img/biomech-punches.svg',
      alt: 'Wrist speed over four punches of the demo athlete, each with its estimated force',
    },
  },
  {
    id: 'plans',
    doc: 'docs/routine.md#training-plans',
    routes: ['plans'],
    title: { cs: 'Tréninkové plány', en: 'Training plans' },
    body: {
      cs: 'Série tréninků s cíli pro každý cvik. Den plánu běží jako sestava z fází, jakou '
        + 'ukazuje osa, a splněný je, až když to dokládá záznam v deníku.',
      en: 'A series of trainings with targets for each exercise. A plan\'s day runs as a routine '
        + 'of phases like the one drawn here, and is met only when the journal\'s record says so.',
    },
    figure: {
      name: 'routine-timeline',
      alt: {
        cs: 'Časová osa výchozí sestavy: fáze práce, pauzy a čekání po cvicích',
        en: 'The default routine\'s timeline: work, rest and ready phases by exercise',
      },
    },
  },
  {
    id: 'guides',
    doc: 'docs/recognition.md#guides-srcguidescataloguets',
    routes: ['guides'],
    title: { cs: 'Návody ke cvikům', en: 'Exercise guides' },
    body: {
      cs: 'Kam dát kameru, jak má cvik vypadat, jaké chyby BoxER hlídá a jak je opravit. Prahy '
        + 'v textu jsou ty, se kterými počítá kód.',
      en: 'Where the camera goes, what the exercise should look like, which faults BoxER watches '
        + 'for and how to fix them. The thresholds in the text are the ones the code uses.',
    },
    image: { path: 'public/guides/shadowbox.svg', alt: 'The shadowboxing guide\'s figure' },
  },
  {
    id: 'glossary',
    doc: 'docs/glossary.md',
    routes: ['glossary'],
    title: { cs: 'Slovník boxu', en: 'Boxing glossary' },
    body: {
      cs: 'Každá technika, chyba, měření, známka a hodnost, kterou aplikace zná, i s tím, co od '
        + 'sebe odlišit neumí. Rozpoznávání je ověřené na syntetickém sportovci; přesnost na '
        + 'lidech změřená není.',
      en: 'Every technique, fault, metric, grade and rank the app knows, with what it cannot tell '
        + 'apart. Recognition is tested on the synthetic athlete; accuracy on people is not '
        + 'measured.',
    },
    image: { path: 'docs/img/technique-jab.svg', alt: 'The glossary\'s drawing of a jab' },
  },
];
