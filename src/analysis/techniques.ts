import type { Motion } from '../demo/synth';
import type { Side } from './body';

/** What the shadowbox analyser tells apart; each kind is one row of TECHNIQUES or more. */
export type PunchKind =
  | 'straight' | 'hook' | 'uppercut' | 'bodyHook' | 'bodyUppercut' | 'overhand';
export type DefenceKind = 'slip' | 'roll' | 'duck' | 'block' | 'parry';
export type Stance = 'orthodox' | 'southpaw';
export type Role = 'lead' | 'rear';
export type ComboId = '1-2' | '1-2-3' | '1-1-2';

export const PUNCH_KINDS: readonly PunchKind[] = [
  'straight', 'hook', 'uppercut', 'bodyHook', 'bodyUppercut', 'overhand',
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
  group: 'punch' | 'defence' | 'combo' | 'stance';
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
  /** Boxing numbers by role (1 jab, 2 cross, 3 lead hook ...). */
  numbers?: Partial<Record<Role, number>>;
  /** A combination: the punch numbers in order. */
  seq?: readonly number[];
  /** The synthetic athlete's drill that shows it, the window of that drill, and the hand. */
  figure: { motion: Motion; from: number; to: number; hand: Side | null };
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
    constants: ['RETRACTED', 'EXTENDED', 'STRAIGHT_ELBOW', 'PUNCH_WINDOW'],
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
    constants: ['RETRACTED', 'EXTENDED', 'STRAIGHT_ELBOW', 'PUNCH_WINDOW'],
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
      + 'těla aspoň o SWING během PUNCH_WINDOW.',
    reliability: 'stable',
    limits: 'Nerozezná hák od otevřené facky ani od rychlého otření obličeje zboku: pěst a dlaň '
      + 'mají stejné zápěstí.',
    constants: ['SWING', 'PUNCH_WINDOW', 'REFRACTORY'],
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
      + 'UPPERCUT_TOP nad ramenem; zvedání rukou z volného visu se nepočítá.',
    reliability: 'stable',
    limits: 'Nerozezná úder od rychlého zvednutí pokrčené ruky nad hlavu, třeba k upravení vlasů.',
    constants: ['SWING', 'UPPERCUT_TOP', 'PUNCH_WINDOW'],
    kind: 'uppercut',
    numbers: { lead: 5, rear: 6 },
    figure: { motion: 'boxOrthodox', from: 1700, to: 2110, hand: 'right' },
  },
  {
    id: 'bodyHook',
    group: 'punch',
    name: 'Hák na tělo',
    en: 'body hook',
    text: 'Hák vedený níž, na žebra nebo játra; přední i zadní rukou.',
    signal: 'Jako hák, ale pěst se pohybuje ve výšce trupu: BODY_TOP až BODY_LOW pod ramenem.',
    reliability: 'stable',
    limits: 'Rychlé založení rukou přes břicho vede zápěstí stejnou cestou.',
    constants: ['SWING', 'BODY_TOP', 'BODY_LOW'],
    kind: 'bodyHook',
    figure: { motion: 'bodyShots', from: 0, to: 460, hand: 'left' },
  },
  {
    id: 'bodyUppercut',
    group: 'punch',
    name: 'Zvedák na tělo',
    en: 'body uppercut',
    text: 'Zvedák vedený zdola dopředu do žaludku nebo solaru.',
    signal: 'Pokrčená paže zvedne pěst aspoň o BODY_RISE a zároveň ji pošle dopředu aspoň o '
      + 'BODY_DRIVE; pěst zůstane ve výšce trupu.',
    reliability: 'experimental',
    limits: 'Pohyb dopředu se čte z hloubky, kterou model pózy odhaduje nejhůř; přeložení rukou '
      + 'přes břicho může vypadat podobně.',
    constants: ['BODY_RISE', 'BODY_DRIVE', 'BODY_TOP', 'BODY_LOW'],
    kind: 'bodyUppercut',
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
    limits: 'Stejně jako u 1-2; delší řada se pojmenuje podle začátku, takže 1-2-3-2 je také '
      + '1-2-3.',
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
];

/** A combination, as the analyser matches it. */
export const COMBOS: ReadonlyArray<{ id: ComboId; seq: readonly number[] }> = TECHNIQUES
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
 * The combination a run of punch numbers opens with: the longest known one that is a prefix of
 * the run, or null. A run 1-2-3-6 is a 1-2-3; 3-1-2 is none.
 */
export function matchCombo(run: readonly number[]): ComboId | null {
  const fits = COMBOS.filter((c) => c.seq.length <= run.length
    && c.seq.every((n, i) => run[i] === n));
  fits.sort((a, b) => b.seq.length - a.seq.length);
  return fits[0]?.id ?? null;
}

export const techniqueById = (id: string): Technique | undefined =>
  TECHNIQUES.find((x) => x.id === id);
