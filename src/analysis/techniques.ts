import type { Motion } from '../demo/synth';
import type { Side } from './body';

/** What the shadowbox analyser tells apart; each kind is one row of TECHNIQUES or more. */
export type PunchKind =
  | 'straight' | 'hook' | 'uppercut' | 'bodyHook' | 'bodyUppercut' | 'overhand' | 'bodyStraight';
export type DefenceKind = 'slip' | 'roll' | 'duck' | 'block' | 'parry';
export type Stance = 'orthodox' | 'southpaw';
export type Role = 'lead' | 'rear';
export type ComboId =
  | '1-2' | '1-2-3' | '1-1-2' | '1-2-3-2' | '1-6-3-2' | '1-2-pivot' | '1-back';
/** Footwork and pivots, read from the feet (src/analysis/footwork.ts). */
export type FootworkKind =
  | 'stepForward' | 'stepBack' | 'stepLeft' | 'stepRight' | 'shuffle' | 'pendulum'
  | 'switchStance' | 'angleStep' | 'circling' | 'leadPivot' | 'rearPivot' | 'checkHook';
/** One step of a combination: a punch number, or a footwork move after the punches. */
export type ComboStep = number | FootworkKind;

export const PUNCH_KINDS: readonly PunchKind[] = [
  'straight', 'hook', 'uppercut', 'bodyHook', 'bodyUppercut', 'overhand', 'bodyStraight',
];
export const FOOTWORK_KINDS: readonly FootworkKind[] = [
  'stepForward', 'stepBack', 'stepLeft', 'stepRight', 'shuffle', 'pendulum', 'switchStance',
  'angleStep', 'circling', 'leadPivot', 'rearPivot', 'checkHook',
];
export const DEFENCE_KINDS: readonly DefenceKind[] = [
  'slip', 'roll', 'duck', 'block', 'parry',
];

/** Without a recognised stance, a hand's role is read as in the orthodox stance (most boxers). */
export const STANCE_DEFAULT: Stance = 'orthodox';

/**
 * How far the recognition of a technique can be trusted, said plainly. `stable`: the signal is
 * large in the image plane, where the pose model is best. `experimental`: it rests on depth (the
 * pose model's weakest axis), on a small movement, or on a movement something else also makes.
 */
export type Reliability = 'stable' | 'experimental';

export interface Technique {
  /** The glossary anchor and the journal's key. */
  id: string;
  group: 'punch' | 'defence' | 'combo' | 'stance' | 'footwork' | 'pivot';
  /** Czech name, as the app shows it. */
  name: string;
  /** The English term boxers use. */
  en: string;
  /** What it is, in a sentence. */
  text: string;
  /** What the analyser reads from the landmarks to recognise it. */
  signal: string;
  reliability: Reliability;
  /** What the landmarks cannot tell it apart from, and why; every technique has such a limit. */
  limits: string;
  /** The exported thresholds the recognition uses (named in docs/recognition.md). */
  constants: readonly string[];
  /** The analyser's punch kind, defence kind, or the stance this entry is. */
  kind?: PunchKind;
  defence?: DefenceKind;
  stance?: Stance;
  /** The footwork reader's move this entry is. */
  footwork?: FootworkKind;
  /** Boxing numbers by role (1 jab, 2 cross, 3 lead hook ...). */
  numbers?: Partial<Record<Role, number>>;
  /** A combination: the punch numbers in order, and the footwork that closes it. */
  seq?: readonly ComboStep[];
  /** The synthetic athlete's drill that shows it, the window of that drill, and the hand (or,
   *  for footwork, the foot) whose path the figure traces. */
  figure: { motion: Motion; from: number; to: number; hand: Side | null; foot?: Side };
}

/** The one table of techniques: the analyser reads kinds, numbers and combinations from it, the
 *  app and the glossary read names, explanations and figures. */
export const TECHNIQUES: readonly Technique[] = [
  {
    id: 'jab',
    group: 'punch',
    name: 'Direkt přední rukou',
    en: 'jab (1)',
    text: 'Rychlý přímý úder přední rukou: otevírá kombinace a drží soupeře na vzdálenost.',
    signal: 'Zápěstí se z gardy vzdálí od ramene na plnou délku paže (dosah nad EXTENDED) v '
      + 'úrovni ramene a začne se vracet; loket se otevře aspoň na STRAIGHT_ELBOW.',
    reliability: 'stable',
    limits: 'Vidíme ruku, ne zásah: rychlé natažení paže pro něco před tebou vypadá stejně. Čelem '
      + 'ke kameře se úder počítá, ale nehodnotí, když model ztratí hloubku paže.',
    constants: ['RETRACTED', 'EXTENDED', 'REACH_GROWTH', 'STRAIGHT_ELBOW', 'PUNCH_WINDOW'],
    kind: 'straight',
    numbers: { lead: 1 },
    figure: { motion: 'boxOrthodox', from: 0, to: 320, hand: 'left' },
  },
  {
    id: 'cross',
    group: 'punch',
    name: 'Direkt zadní rukou',
    en: 'cross (2)',
    text: 'Přímý úder zadní rukou s rotací boků a ramen: nejtvrdší přímý úder.',
    signal: 'Jako direkt, zadní rukou; přední a zadní ruku určuje rozpoznaný postoj.',
    reliability: 'stable',
    limits: 'Od direktu přední rukou ho odlišuje jen postoj. Dokud se postoj nepozná, bere se '
      + 'levá ruka jako přední, takže u leváka se mohou prohodit.',
    constants: ['RETRACTED', 'EXTENDED', 'REACH_GROWTH', 'STRAIGHT_ELBOW', 'PUNCH_WINDOW'],
    kind: 'straight',
    numbers: { rear: 2 },
    figure: { motion: 'boxOrthodox', from: 500, to: 820, hand: 'right' },
  },
  {
    id: 'hook',
    group: 'punch',
    name: 'Hák',
    en: 'hook (3, 4)',
    text: 'Úder pokrčenou paží vedený zboku k bradě; přední hák je 3, zadní 4.',
    signal: 'Pokrčená paže (loket mezi 50° a 130°) vede pěst v úrovni ramene směrem ke středu '
      + 'těla aspoň o SWING během PUNCH_WINDOW; paže, která se po úderu skládá domů aspoň o '
      + 'FOLDING své délky, hák není.',
    reliability: 'stable',
    limits: 'Nerozezná hák od otevřené facky ani od rychlého otření obličeje zboku: pěst a dlaň '
      + 'mají stejné zápěstí.',
    constants: ['SWING', 'PUNCH_WINDOW', 'REFRACTORY', 'FOLDING'],
    kind: 'hook',
    numbers: { lead: 3, rear: 4 },
    figure: { motion: 'boxOrthodox', from: 1100, to: 1560, hand: 'left' },
  },
  {
    id: 'uppercut',
    group: 'punch',
    name: 'Zvedák',
    en: 'uppercut (5, 6)',
    text: 'Úder pokrčenou paží zdola nahoru na bradu; přední zvedák je 5, zadní 6.',
    signal: 'Pokrčená paže zvedne pěst aspoň o SWING a pěst skončí nad gardou, aspoň '
      + 'UPPERCUT_TOP nad ramenem; zvedání rukou z volného visu se nepočítá, ani když druhá pěst '
      + 'stoupá s ní aspoň o BOTH_RISE (kryt, kruhy).',
    reliability: 'stable',
    limits: 'Nerozezná úder od rychlého zvednutí pokrčené ruky nad hlavu, třeba k upravení vlasů.',
    constants: ['SWING', 'UPPERCUT_TOP', 'BOTH_RISE', 'PUNCH_WINDOW'],
    kind: 'uppercut',
    numbers: { lead: 5, rear: 6 },
    figure: { motion: 'boxOrthodox', from: 1700, to: 2110, hand: 'right' },
  },
  {
    id: 'bodyHook',
    group: 'punch',
    name: 'Hák na tělo',
    en: 'body hook (3, 4)',
    text: 'Hák vedený níž, na žebra nebo játra; přední i zadní rukou, v kombinaci jako 3 a 4.',
    signal: 'Jako hák, ale pěst se pohybuje ve výšce trupu: BODY_TOP až BODY_LOW pod ramenem.',
    reliability: 'stable',
    limits: 'Rychlé založení rukou přes břicho vede zápěstí stejnou cestou.',
    constants: ['SWING', 'BODY_TOP', 'BODY_LOW'],
    kind: 'bodyHook',
    numbers: { lead: 3, rear: 4 },
    figure: { motion: 'bodyShots', from: 0, to: 460, hand: 'left' },
  },
  {
    id: 'bodyUppercut',
    group: 'punch',
    name: 'Zvedák na tělo',
    en: 'body uppercut (5, 6)',
    text: 'Zvedák vedený zdola dopředu do žaludku nebo solaru; v kombinaci jako 5 a 6.',
    signal: 'Pokrčená paže zvedne pěst aspoň o BODY_RISE a zároveň ji pošle dopředu aspoň o '
      + 'BODY_DRIVE; pěst zůstane ve výšce trupu.',
    reliability: 'experimental',
    limits: 'Pohyb dopředu se čte z hloubky, kterou model pózy odhaduje nejhůř; přeložení rukou '
      + 'přes břicho může vypadat podobně.',
    constants: ['BODY_RISE', 'BODY_DRIVE', 'BODY_TOP', 'BODY_LOW'],
    kind: 'bodyUppercut',
    numbers: { lead: 5, rear: 6 },
    figure: { motion: 'bodyShots', from: 1200, to: 1660, hand: 'right' },
  },
  {
    id: 'overhand',
    group: 'punch',
    name: 'Overhand',
    en: 'overhand',
    text: 'Zadní ruka vedená obloukem přes vrchol dolů na hlavu, často přes soupeřův direkt.',
    signal: 'Plně natažená paže jako u direktu, ale pěst předtím vystoupala aspoň OVERHAND_RISE '
      + 'nad rameno a na cíl padá shora.',
    reliability: 'stable',
    limits: 'Nerozezná přední a zadní ruku jinak než postojem; hod míčkem vrchem vypadá stejně.',
    constants: ['OVERHAND_RISE', 'EXTENDED'],
    kind: 'overhand',
    figure: { motion: 'overhand', from: 900, to: 1460, hand: 'right' },
  },
  {
    id: 'slip',
    group: 'defence',
    name: 'Úklon',
    en: 'slip',
    text: 'Krátký úhyb hlavou do strany mimo linii přímého úderu a zpět, ruce zůstávají v gardě.',
    signal: 'Nos se v obraze posune do strany aspoň o SLIP_SHIFT šířky ramen, hlava neklesne o '
      + 'ROLL_DIP a do DEFENCE_WINDOW se vrátí; ruce jsou přitom v gardě.',
    reliability: 'experimental',
    limits: 'Čte se jen hlava v obraze: v bočním postoji se ramena zúží a posun vychází větší, a '
      + 'nahnutí, abys na něco viděl, vypadá stejně.',
    constants: ['SLIP_SHIFT', 'ROLL_DIP', 'DEFENCE_WINDOW', 'DEFENCE_GUARD'],
    defence: 'slip',
    figure: { motion: 'slips', from: 0, to: 520, hand: null },
  },
  {
    id: 'roll',
    group: 'defence',
    name: 'Rolování',
    en: 'roll, bob and weave',
    text: 'Podsednutí pod hák obloukem ve tvaru U: dolů, do strany a nahoru na druhé straně.',
    signal: 'Nos v obraze klesne aspoň o ROLL_DIP výšky krku, cestou se posune do strany aspoň o '
      + 'ROLL_SHIFT šířky ramen a do DEFENCE_WINDOW se zvedne zpět.',
    reliability: 'experimental',
    limits: 'Pokles se čte z obrazu, protože světové souřadnice jsou vztažené k bokům, které '
      + 'klesají s hlavou; kamera, která se hýbe, vypadá stejně.',
    constants: ['ROLL_DIP', 'ROLL_SHIFT', 'DEFENCE_WINDOW', 'DEFENCE_GUARD'],
    defence: 'roll',
    figure: { motion: 'rolls', from: 0, to: 920, hand: null },
  },
  {
    id: 'duck',
    group: 'defence',
    name: 'Podsed',
    en: 'duck',
    text: 'Pokrčení v kolenou rovně dolů pod úder a zpět, ruce zůstávají u brady.',
    signal: 'Jako rolování, ale hlava se cestou neposune do strany o ROLL_SHIFT.',
    reliability: 'experimental',
    limits: 'Dřep s rukama u brady a kamera, která se pohne nahoru a zpět, vypadají stejně.',
    constants: ['ROLL_DIP', 'ROLL_SHIFT', 'DEFENCE_WINDOW', 'DEFENCE_GUARD'],
    defence: 'duck',
    figure: { motion: 'ducks', from: 0, to: 720, hand: null },
  },
  {
    id: 'block',
    group: 'defence',
    name: 'Kryt',
    en: 'block, high guard',
    text: 'Předloktí zvednutá před čelo, která zachytí úder na hlavu.',
    signal: 'Zápěstí nad úrovní nosu (aspoň BLOCK_RISE), blíž než BLOCK_REACH od nosu, loket '
      + 'pokrčený pod BLOCK_ELBOW, drženo aspoň BLOCK_HOLD.',
    reliability: 'experimental',
    limits: 'Bez soupeře nevidíme úder, který kryt chytá: ruce na hlavě vypadají stejně.',
    constants: ['BLOCK_RISE', 'BLOCK_REACH', 'BLOCK_ELBOW', 'BLOCK_HOLD'],
    defence: 'block',
    figure: { motion: 'blocks', from: 0, to: 820, hand: null },
  },
  {
    id: 'parry',
    group: 'defence',
    name: 'Odraz',
    en: 'parry',
    text: 'Krátké plácnutí dlaní, které odkloní přímý úder stranou.',
    signal: 'Pěst z gardy přejede před obličejem přes střed těla aspoň o PARRY_CROSS, celkem '
      + 'aspoň o PARRY_SWEEP během PARRY_WINDOW, s pokrčenou paží.',
    reliability: 'experimental',
    limits: 'Je to malý pohyb ruky a bez soupeřova úderu vypadá stejně jako setření potu z obličeje.',
    constants: ['PARRY_CROSS', 'PARRY_SWEEP', 'PARRY_WINDOW'],
    defence: 'parry',
    figure: { motion: 'parries', from: 0, to: 320, hand: 'left' },
  },
  {
    id: '1-2',
    group: 'combo',
    name: 'Kombinace 1-2',
    en: 'one-two',
    text: 'Direkt a hned za ním direkt zadní rukou: základní kombinace boxu.',
    signal: 'Údery, mezi nimiž neuplyne víc než COMBO_GAP, tvoří řadu; řada se pojmenuje '
      + 'nejdelší známou kombinací, kterou začíná.',
    reliability: 'stable',
    limits: 'Pozná pořadí a tempo, ne záměr: dva samostatné údery rychle po sobě jsou také 1-2. '
      + 'Vynechaný úder kombinaci změní.',
    constants: ['COMBO_GAP'],
    seq: [1, 2],
    figure: { motion: 'combos', from: 0, to: 680, hand: null },
  },
  {
    id: '1-2-3',
    group: 'combo',
    name: 'Kombinace 1-2-3',
    en: 'one-two-hook',
    text: 'Direkt, direkt zadní rukou a přední hák.',
    signal: 'Řada úderů s mezerami do COMBO_GAP, která začíná 1, 2, 3.',
    reliability: 'stable',
    limits: 'Stejně jako u 1-2; delší řada se pojmenuje nejdelší známou kombinací, kterou začíná, '
      + 'takže 1-2-3-2 je 1-2-3-2 a 1-2-3-6 je 1-2-3.',
    constants: ['COMBO_GAP'],
    seq: [1, 2, 3],
    figure: { motion: 'combos', from: 1800, to: 3020, hand: null },
  },
  {
    id: '1-1-2',
    group: 'combo',
    name: 'Kombinace 1-1-2',
    en: 'double jab, cross',
    text: 'Dva direkty a direkt zadní rukou: první direkt měří, druhý otevírá kryt.',
    signal: 'Řada úderů s mezerami do COMBO_GAP, která začíná 1, 1, 2.',
    reliability: 'stable',
    limits: 'Stejně jako u 1-2; druhý direkt se počítá, jen když se ruka mezi údery vrátí.',
    constants: ['COMBO_GAP'],
    seq: [1, 1, 2],
    figure: { motion: 'combos', from: 4000, to: 5120, hand: null },
  },
  {
    id: 'orthodox',
    group: 'stance',
    name: 'Ortodoxní postoj',
    en: 'orthodox stance',
    text: 'Levá noha a levá ruka vpředu, pravá ruka u brady: postoj praváků.',
    signal: 'V gardě je levé rameno a levá ruka blíž kameře než pravé, součet rozdílů hloubky '
      + 'přesáhne STANCE_MARGIN (vyhlazeno přes STANCE_SMOOTH).',
    reliability: 'experimental',
    limits: 'Postoj se čte z hloubky ramen a rukou, nejslabší osy modelu; dokud se nepozná, čte se '
      + 'přední ruka jako u ortodoxního postoje.',
    constants: ['STANCE_MARGIN', 'STANCE_SMOOTH'],
    stance: 'orthodox',
    figure: { motion: 'boxOrthodox', from: 2200, to: 2900, hand: null },
  },
  {
    id: 'southpaw',
    group: 'stance',
    name: 'Postoj southpaw',
    en: 'southpaw stance',
    text: 'Pravá noha a pravá ruka vpředu: zrcadlový postoj, typicky leváků.',
    signal: 'Jako ortodoxní postoj, jen blíž kameře je pravá strana.',
    reliability: 'experimental',
    limits: 'Stejně jako u ortodoxního postoje: čte se z hloubky.',
    constants: ['STANCE_MARGIN', 'STANCE_SMOOTH'],
    stance: 'southpaw',
    figure: { motion: 'boxSouthpaw', from: 2200, to: 2900, hand: null },
  },
  {
    id: 'bodyJab',
    group: 'punch',
    name: 'Direkt přední rukou na tělo',
    en: 'jab to the body (1)',
    text: 'Direkt přední rukou na solar nebo žaludek: pokrčíš kolena, aby rameno bylo v '
      + 'úrovni cíle, a paži propneš celou. Často otevírá kombinaci s přechodem z těla na hlavu.',
    signal: 'Jako direkt, ale pěst na plném dosahu skončí BODY_STRAIGHT_DROP až STRAIGHT_LEVEL '
      + 'pod ramenem: paže míří šikmo dolů na trup.',
    reliability: 'experimental',
    limits: 'Hlavu od těla dělí jen výška pěsti vůči rameni; když se předkloníš v pase místo '
      + 'pokrčení kolen, nebo kamera stojí nízko či vysoko, může se direkt na tělo číst jako na '
      + 'hlavu a obráceně.',
    constants: ['RETRACTED', 'EXTENDED', 'BODY_STRAIGHT_DROP', 'STRAIGHT_LEVEL', 'PUNCH_WINDOW'],
    kind: 'bodyStraight',
    numbers: { lead: 1 },
    figure: { motion: 'bodyStraights', from: 0, to: 350, hand: 'left' },
  },
  {
    id: 'bodyCross',
    group: 'punch',
    name: 'Direkt zadní rukou na tělo',
    en: 'cross to the body (2)',
    text: 'Direkt zadní rukou na tělo s rotací boků a pokrčenými koleny; v kombinaci se počítá '
      + 'jako 2.',
    signal: 'Jako direkt na tělo, zadní rukou; přední a zadní ruku určuje rozpoznaný postoj.',
    reliability: 'experimental',
    limits: 'Stejně jako u direktu přední rukou na tělo; navíc se prohodí s direktem přední '
      + 'rukou, dokud se nepozná postoj.',
    constants: ['RETRACTED', 'EXTENDED', 'BODY_STRAIGHT_DROP', 'STRAIGHT_LEVEL', 'PUNCH_WINDOW'],
    kind: 'bodyStraight',
    numbers: { rear: 2 },
    figure: { motion: 'bodyStraights', from: 1200, to: 1550, hand: 'right' },
  },
  {
    id: '1-2-3-2',
    group: 'combo',
    name: 'Kombinace 1-2-3-2',
    en: 'one-two-hook-cross',
    text: 'Direkt, direkt zadní rukou, přední hák a znovu direkt zadní rukou: hák otočí boky '
      + 'zpátky a nabije další direkt.',
    signal: 'Řada úderů s mezerami do COMBO_GAP, která začíná 1, 2, 3, 2.',
    reliability: 'stable',
    limits: 'Stejně jako u 1-2; když se druhý direkt zadní rukou nepočítá (ruka se nevrátila do '
      + 'gardy), zbude 1-2-3.',
    constants: ['COMBO_GAP'],
    seq: [1, 2, 3, 2],
    figure: { motion: 'combosMore', from: 0, to: 1650, hand: null },
  },
  {
    id: '1-6-3-2',
    group: 'combo',
    name: 'Kombinace 1-6-3-2',
    en: 'jab, rear uppercut, lead hook, cross',
    text: 'Direkt, zadní zvedák, přední hák a direkt zadní rukou: zvedák zespodu zvedne soupeřovu '
      + 'gardu a otevře hák.',
    signal: 'Řada úderů s mezerami do COMBO_GAP, která začíná 1, 6, 3, 2.',
    reliability: 'stable',
    limits: 'Stejně jako u 1-2; zvedák, který neskončí nad gardou, se nepočítá a řada se '
      + 'nepojmenuje.',
    constants: ['COMBO_GAP', 'UPPERCUT_TOP'],
    seq: [1, 6, 3, 2],
    figure: { motion: 'combosMore', from: 3000, to: 4850, hand: null },
  },
  {
    id: '1-2-pivot',
    group: 'combo',
    name: 'Kombinace 1-2 a otočka',
    en: 'one-two, pivot out',
    text: 'Direkt a direkt zadní rukou, pak otočka na přední noze mimo soupeřovu linii.',
    signal: 'Řada 1, 2, po které do COMBO_GAP začne otočka na přední noze (leadPivot).',
    reliability: 'experimental',
    limits: 'Otočka se čte z hloubky boků a ramen; bez kamery, která vidí chodidla, se kombinace '
      + 'nepozná a zůstane 1-2.',
    constants: ['COMBO_GAP', 'PIVOT_TURN', 'PLANT_STILL'],
    seq: [1, 2, 'leadPivot'],
    figure: { motion: 'combosFootwork', from: 0, to: 1300, hand: null, foot: 'right' },
  },
  {
    id: '1-back',
    group: 'combo',
    name: 'Direkt a krok vzad',
    en: 'jab, step back',
    text: 'Direkt a hned krok vzad z dosahu: zadní noha jde první, přední ji následuje.',
    signal: 'Direkt, po kterém do COMBO_GAP začne krok vzad (stepBack).',
    reliability: 'experimental',
    limits: 'Krok vzad se čte ze zmenšení postavy v obraze; bez chodidel v záběru zůstane jen '
      + 'direkt.',
    constants: ['COMBO_GAP', 'STEP_SCALE'],
    seq: [1, 'stepBack'],
    figure: { motion: 'combosFootwork', from: 3600, to: 4500, hand: null, foot: 'right' },
  },
  {
    id: 'stepForward',
    group: 'footwork',
    name: 'Krok vpřed',
    en: 'step forward, push step',
    text: 'Odraz ze zadní nohy, přední noha jde vpřed a zadní ji hned následuje o stejný kus: '
      + 'šířka i délka postoje zůstanou.',
    signal: 'Obě chodidla se pohnou aspoň o FOOT_MOVE délky trupu, postava v obraze se zvětší '
      + 'aspoň o STEP_SCALE a chodidla klesnou v obraze níž; přední noha vyrazí dřív.',
    reliability: 'experimental',
    limits: 'Ke kameře se čte ze zvětšení postavy, ne z hloubky: předklon trupu ji také změní, '
      + 'proto se musí pohnout obě chodidla. Kamera musí vidět chodidla.',
    constants: ['FOOT_MOVE', 'FOOT_STILL', 'FOOT_SETTLE', 'FOOTWORK_WINDOW', 'STEP_SCALE'],
    footwork: 'stepForward',
    figure: { motion: 'steps', from: 0, to: 500, hand: null, foot: 'left' },
  },
  {
    id: 'stepBack',
    group: 'footwork',
    name: 'Krok vzad',
    en: 'step back, push away',
    text: 'Odraz z přední nohy, zadní noha jde vzad první a přední ji následuje; chodidla se '
      + 'nesmí k sobě přiblížit.',
    signal: 'Jako krok vpřed, ale postava se zmenší aspoň o STEP_SCALE a chodidla se v obraze '
      + 'zvednou.',
    reliability: 'experimental',
    limits: 'Stejně jako u kroku vpřed: záklon trupu zmenší postavu také, proto se musí pohnout '
      + 'obě chodidla.',
    constants: ['FOOT_MOVE', 'FOOT_STILL', 'FOOT_SETTLE', 'FOOTWORK_WINDOW', 'STEP_SCALE'],
    footwork: 'stepBack',
    figure: { motion: 'steps', from: 1500, to: 2000, hand: null, foot: 'right' },
  },
  {
    id: 'stepLeft',
    group: 'footwork',
    name: 'Úkrok vlevo',
    en: 'side step left',
    text: 'Odraz z pravé nohy, levá noha jde vlevo první a pravá ji následuje: nohy se '
      + 'nepřekříží ani nesejdou.',
    signal: 'Střed chodidel se v obraze posune doleva (z tvého pohledu) aspoň o STEP_SHIFT '
      + 'délky trupu; noha bližší směru pohybu vyrazí první.',
    reliability: 'stable',
    limits: 'Posun se měří v délkách trupu, takže nezávisí na vzdálenosti od kamery; kamera, '
      + 'která se otočí, ale vypadá stejně.',
    constants: ['FOOT_MOVE', 'FOOT_STILL', 'FOOT_SETTLE', 'FOOTWORK_WINDOW', 'STEP_SHIFT'],
    footwork: 'stepLeft',
    figure: { motion: 'lateral', from: 0, to: 500, hand: null, foot: 'left' },
  },
  {
    id: 'stepRight',
    group: 'footwork',
    name: 'Úkrok vpravo',
    en: 'side step right',
    text: 'Odraz z levé nohy, pravá noha jde vpravo první a levá ji následuje.',
    signal: 'Jako úkrok vlevo, opačným směrem.',
    reliability: 'stable',
    limits: 'Stejně jako u úkroku vlevo: měří se v délkách trupu, a otočení kamery vypadá '
      + 'stejně jako krok.',
    constants: ['FOOT_MOVE', 'FOOT_STILL', 'FOOT_SETTLE', 'FOOTWORK_WINDOW', 'STEP_SHIFT'],
    footwork: 'stepRight',
    figure: { motion: 'lateral', from: 1500, to: 2000, hand: null, foot: 'right' },
  },
  {
    id: 'shuffle',
    group: 'footwork',
    name: 'Přísunový poskok',
    en: 'shuffle',
    text: 'Krátký rychlý posun oběma chodidly naráz, po špičkách, se stejnou šířkou postoje.',
    signal: 'Obě chodidla vyrazí nejvýš SHUFFLE_LAG po sobě a tělo se přesune (jako krok).',
    reliability: 'experimental',
    limits: 'Rozdíl mezi poskokem a krokem je pár snímků: při nízké snímkové frekvenci se krok '
      + 'může číst jako poskok a obráceně.',
    constants: ['FOOT_MOVE', 'FOOT_STILL', 'FOOT_SETTLE', 'FOOTWORK_WINDOW', 'SHUFFLE_LAG'],
    footwork: 'shuffle',
    figure: { motion: 'shuffles', from: 0, to: 350, hand: null, foot: 'left' },
  },
  {
    id: 'pendulum',
    group: 'footwork',
    name: 'Kyvadlový krok',
    en: 'pendulum step',
    text: 'Poskok oběma chodidly vpřed a hned zpět: měří vzdálenost a láká soupeře do úderu.',
    signal: 'Obě chodidla vyrazí nejvýš SHUFFLE_LAG po sobě, pohnou se aspoň o FOOT_MOVE a '
      + 'vrátí se: tělo se nakonec nepřesune o STEP_SHIFT ani STEP_SCALE.',
    reliability: 'experimental',
    limits: 'Je to pohyb ke kameře a zpět, čtený ze změny velikosti postavy; poskoky na místě s '
      + 'malým pohybem vypadají stejně.',
    constants: ['FOOT_MOVE', 'FOOT_STILL', 'FOOT_SETTLE', 'FOOTWORK_WINDOW', 'SHUFFLE_LAG', 'STEP_SHIFT', 'STEP_SCALE'],
    footwork: 'pendulum',
    figure: { motion: 'pendulums', from: 0, to: 500, hand: null, foot: 'left' },
  },
  {
    id: 'switchStance',
    group: 'footwork',
    name: 'Změna postoje',
    en: 'switch stance',
    text: 'Přední a zadní noha si vymění místo a s nimi ruce: z ortodoxního postoje do southpaw '
      + 'a zpět.',
    signal: 'Obě chodidla se pohnou, tělo se nepřesune, a linie ramen se přetočí na druhou '
      + 'stranu aspoň o SWITCH_YAW (stance.ts); rozpoznaný postoj se pak změní také.',
    reliability: 'experimental',
    limits: 'Otočení ramen se čte z hloubky, nejslabší osy modelu; čelem ke kameře, se '
      + 'čtvercovým postojem, se změna nepozná.',
    constants: ['FOOT_MOVE', 'FOOT_STILL', 'FOOT_SETTLE', 'FOOTWORK_WINDOW', 'SWITCH_YAW', 'STANCE_MARGIN'],
    footwork: 'switchStance',
    figure: { motion: 'switches', from: 0, to: 500, hand: null, foot: 'left' },
  },
  {
    id: 'angleStep',
    group: 'footwork',
    name: 'Krok do úhlu',
    en: 'angle step',
    text: 'Krok šikmo vpřed do strany: dostaneš se mimo soupeřovu linii a on tě musí hledat.',
    signal: 'Krok, který se zároveň posune do strany aspoň o STEP_SHIFT a ke kameře nebo od ní '
      + 'aspoň o STEP_SCALE.',
    reliability: 'experimental',
    limits: 'Složka ke kameře se čte ze změny velikosti postavy; když je malá, krok se počítá '
      + 'jako úkrok.',
    constants: ['FOOT_MOVE', 'FOOT_STILL', 'FOOT_SETTLE', 'FOOTWORK_WINDOW', 'STEP_SHIFT', 'STEP_SCALE'],
    footwork: 'angleStep',
    figure: { motion: 'angles', from: 0, to: 500, hand: null, foot: 'left' },
  },
  {
    id: 'circling',
    group: 'footwork',
    name: 'Obcházení',
    en: 'circling',
    text: 'Úkrok do strany s natočením těla, kterým obcházíš soupeře po kruhu a držíš ho před '
      + 'sebou.',
    signal: 'Úkrok aspoň o STEP_SHIFT, během kterého se boky natočí aspoň o CIRCLE_TURN.',
    reliability: 'experimental',
    limits: 'Natočení boků se čte z hloubky; bez něj se obcházení počítá jako úkrok.',
    constants: ['FOOT_MOVE', 'FOOT_STILL', 'FOOT_SETTLE', 'FOOTWORK_WINDOW', 'STEP_SHIFT', 'CIRCLE_TURN'],
    footwork: 'circling',
    figure: { motion: 'circling', from: 0, to: 500, hand: null, foot: 'left' },
  },
  {
    id: 'leadPivot',
    group: 'pivot',
    name: 'Otočka na přední noze',
    en: 'lead-foot pivot',
    text: 'Přední noha zůstane na místě (na bříšku chodidla), zadní noha opíše oblouk a tělo se '
      + 'otočí mimo soupeřovu linii.',
    signal: 'Přední chodidlo se pohne méně než PLANT_STILL délky trupu, zadní aspoň o FOOT_MOVE, '
      + 'a boky i ramena se otočí aspoň o PIVOT_TURN.',
    reliability: 'experimental',
    limits: 'Otočení se čte z hloubky boků a ramen, nejslabší osy modelu; přední a zadní nohu '
      + 'určuje postoj, takže dokud se nepozná, bere se levá noha jako přední.',
    constants: ['FOOT_MOVE', 'FOOT_STILL', 'FOOT_SETTLE', 'FOOTWORK_WINDOW', 'PLANT_STILL', 'PIVOT_TURN'],
    footwork: 'leadPivot',
    figure: { motion: 'pivots', from: 0, to: 500, hand: null, foot: 'right' },
  },
  {
    id: 'rearPivot',
    group: 'pivot',
    name: 'Otočka na zadní noze',
    en: 'rear-foot pivot',
    text: 'Zadní noha zůstane na místě a přední opíše oblouk: tělo se otočí a změní úhel.',
    signal: 'Jako otočka na přední noze, na místě ale zůstane zadní chodidlo.',
    reliability: 'experimental',
    limits: 'Stejně jako u otočky na přední noze: otočení se čte z hloubky boků a ramen a '
      + 'přední nohu určuje postoj.',
    constants: ['FOOT_MOVE', 'FOOT_STILL', 'FOOT_SETTLE', 'FOOTWORK_WINDOW', 'PLANT_STILL', 'PIVOT_TURN'],
    footwork: 'rearPivot',
    figure: { motion: 'pivots', from: 2000, to: 2500, hand: null, foot: 'left' },
  },
  {
    id: 'checkHook',
    group: 'pivot',
    name: 'Hák s otočkou',
    en: 'check hook',
    text: 'Přední hák a hned otočka na přední noze: soupeř, který se na tebe řítí, '
      + 'proletí kolem a ty stojíš z boku.',
    signal: 'Otočka na přední noze, která začne nejvýš CHECK_HOOK_GAP po předním háku.',
    reliability: 'experimental',
    limits: 'Stejně jako u otočky na přední noze; hák, který se nepočítá, z ní udělá obyčejnou '
      + 'otočku.',
    constants: ['FOOT_MOVE', 'FOOT_STILL', 'FOOT_SETTLE', 'FOOTWORK_WINDOW', 'PLANT_STILL', 'PIVOT_TURN', 'CHECK_HOOK_GAP'],
    footwork: 'checkHook',
    figure: { motion: 'checkHooks', from: 0, to: 1000, hand: null, foot: 'right' },
  },
];

/** A combination, as the analyser matches it. */
export const COMBOS: ReadonlyArray<{ id: ComboId; seq: readonly ComboStep[] }> = TECHNIQUES
  .filter((x) => x.group === 'combo')
  .map((x) => ({ id: x.id as ComboId, seq: x.seq! }));

/** Which hand leads in a stance. */
export const leadHand = (s: Stance): Side => (s === 'orthodox' ? 'left' : 'right');

export const roleOf = (hand: Side, stance: Stance | null): Role =>
  hand === leadHand(stance ?? STANCE_DEFAULT) ? 'lead' : 'rear';

/** The technique a punch of a kind and role is (jab and cross are both straight punches). */
export function techniqueOf(kind: PunchKind, role: Role): Technique {
  const all = TECHNIQUES.filter((x) => x.kind === kind);
  return all.find((x) => x.numbers?.[role] !== undefined) ?? all[0];
}

/** The boxing number of a punch (1 jab ... 6 rear uppercut), 0 for one without a number. */
export const punchNumber = (kind: PunchKind, role: Role): number =>
  techniqueOf(kind, role).numbers?.[role] ?? 0;

/**
 * The combination a run of punch numbers (and the footwork that follows them) opens with: the
 * longest known one that is a prefix of the run, or null. A run 1-2-3-6 is a 1-2-3; 3-1-2 is
 * none; 1-2 followed by a lead-foot pivot is 1-2-pivot.
 */
export function matchCombo(run: readonly ComboStep[]): ComboId | null {
  const fits = COMBOS.filter((c) => c.seq.length <= run.length
    && c.seq.every((n, i) => run[i] === n));
  fits.sort((a, b) => b.seq.length - a.seq.length);
  return fits[0]?.id ?? null;
}
