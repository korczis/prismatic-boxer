import { ARMS_STRAIGHT, CIRCLE_RADIUS, CIRCLING_SPEED, PLANE_REACH, UPRIGHT_TILT } from
  '../analysis/armCircles';
import { POSE_GAP } from '../analysis/body';
import {
  Coach, DETECT_HOLD, END_IDLE, PUSHUP_REST, REP_RECENT, SQUAT_HOLD, type Fault,
} from '../analysis/coach';
import {
  HIGH_KNEE_DOWN, HIGH_KNEE_FOOT, HIGH_KNEE_HALF, HIGH_KNEE_LEAN, HIGH_KNEE_PAIR,
  HIGH_KNEE_SIDE_ON, HIGH_KNEE_SUPPORT, HIGH_KNEE_UP,
} from '../analysis/highKnees';
import {
  JACK_ARMS_DOWN, JACK_ARMS_HALF, JACK_ARMS_UP, JACK_FEET_CLOSED, JACK_FEET_OPEN,
  JACK_MAX_MS,
} from '../analysis/jumpingJacks';
import {
  LUNGE_DOWN, LUNGE_KNEE_AHEAD, LUNGE_KNEE_DROP, LUNGE_LEAN, LUNGE_MAX_MS,
  LUNGE_SHALLOW, LUNGE_SPLIT, LUNGE_UP, LUNGE_VALGUS,
} from '../analysis/lunges';
import {
  PLANK_GRACE, PLANK_LINE, PLANK_PROOF, PLANK_STILL_MS, PLANK_STILL_RANGE,
} from '../analysis/plank';
import { PLANK_TILT, PUSHUP_DOWN, PUSHUP_LINE, PUSHUP_SHALLOW, PUSHUP_UP } from
  '../analysis/pushups';
import {
  BLOCK_ELBOW, BLOCK_HOLD, BLOCK_REACH, BLOCK_RISE, DEFENCE_GUARD, DEFENCE_WINDOW, HIPS_TURN,
  PARRY_CROSS, PARRY_SWEEP, PARRY_WINDOW, ROLL_DIP, ROLL_SHIFT, SLIP_SHIFT, STEP_HIPS,
} from '../analysis/defence';
import {
  CHECK_HOOK_GAP, CIRCLE_TURN, FOOT_MOVE, FOOT_SETTLE, FOOT_STILL, FOOTWORK_WINDOW, PIVOT_TURN,
  PLANT_STILL, SHUFFLE_LAG, STEP_SCALE, STEP_SHIFT, SWITCH_YAW,
} from '../analysis/footwork';
import { RETURN_FAST, RETURN_SLOW, ROTATION_FULL, SPEED_FAST } from '../analysis/grading';
import {
  BODY_DRIVE, BODY_LOW, BODY_RISE, BODY_STRAIGHT_DROP, BODY_TOP, BOTH_RISE, COMBO_GAP, EXTENDED,
  GUARD_GRACE, GUARD_REACH, OVERHAND_RISE, PUNCH_WINDOW, REFRACTORY, RETRACTED, STRAIGHT_ELBOW,
  STRAIGHT_LEVEL, SWING, UPPERCUT_TOP, FOLDING, REACH_GROWTH,
} from '../analysis/shadowbox';
import { LEG_VISIBILITY, SQUAT_DOWN, SQUAT_SHALLOW, SQUAT_UP } from '../analysis/squats';
import { STANCE_MARGIN, STANCE_SMOOTH } from '../analysis/stance';
import { pose, type Motion } from '../demo/synth';
import {
  ARM_TO_SHOULDERS, assessFraming, MIN_SHOULDERS, NEEDS, REACH_SLACK, SEEN_VISIBILITY,
  type Framing, type JointGroup,
} from '../vision/framing';
import { EXERCISES, LM, type Exercise, type PoseFrame } from '../vision/types';
import sources from './sources.json' with { type: 'json' };

/**
 * The guides (návody): how to place the camera, what good form is, which faults the app
 * detects and how to fix them, and how to read the overlay. Every number a guide quotes is a
 * placeholder {NAME} filled from the constant the analysers use, so a guide never disagrees
 * with the code; the faults of each exercise are read from the analysers themselves.
 */

/** How a threshold reads in a sentence. */
type Unit = 'deg' | 'share' | 'ms' | 'm' | 'rad/s' | 'm/s' | 'hips';

/** Every constant a guide may quote, with its value as the code has it. */
export const THRESHOLDS: Record<string, { value: number; unit: Unit }> = {
  ARMS_STRAIGHT: { value: ARMS_STRAIGHT, unit: 'deg' },
  CIRCLE_RADIUS: { value: CIRCLE_RADIUS, unit: 'share' },
  CIRCLING_SPEED: { value: CIRCLING_SPEED, unit: 'rad/s' },
  PLANE_REACH: { value: PLANE_REACH, unit: 'share' },
  UPRIGHT_TILT: { value: UPRIGHT_TILT, unit: 'deg' },
  PUSHUP_UP: { value: PUSHUP_UP, unit: 'deg' },
  PUSHUP_DOWN: { value: PUSHUP_DOWN, unit: 'deg' },
  PUSHUP_SHALLOW: { value: PUSHUP_SHALLOW, unit: 'deg' },
  PUSHUP_LINE: { value: PUSHUP_LINE, unit: 'deg' },
  PLANK_TILT: { value: PLANK_TILT, unit: 'deg' },
  SQUAT_UP: { value: SQUAT_UP, unit: 'deg' },
  SQUAT_DOWN: { value: SQUAT_DOWN, unit: 'deg' },
  SQUAT_SHALLOW: { value: SQUAT_SHALLOW, unit: 'deg' },
  LEG_VISIBILITY: { value: LEG_VISIBILITY, unit: 'share' },
  SQUAT_HOLD: { value: SQUAT_HOLD, unit: 'ms' },
  EXTENDED: { value: EXTENDED, unit: 'share' },
  RETRACTED: { value: RETRACTED, unit: 'share' },
  STRAIGHT_ELBOW: { value: STRAIGHT_ELBOW, unit: 'deg' },
  SWING: { value: SWING, unit: 'm' },
  PUNCH_WINDOW: { value: PUNCH_WINDOW, unit: 'ms' },
  GUARD_GRACE: { value: GUARD_GRACE, unit: 'ms' },
  GUARD_REACH: { value: GUARD_REACH, unit: 'm' },
  DETECT_HOLD: { value: DETECT_HOLD, unit: 'ms' },
  END_IDLE: { value: END_IDLE, unit: 'ms' },
  ARM_TO_SHOULDERS: { value: ARM_TO_SHOULDERS, unit: 'share' },
  REACH_SLACK: { value: REACH_SLACK, unit: 'share' },
  MIN_SHOULDERS: { value: MIN_SHOULDERS, unit: 'share' },
  REP_RECENT: { value: REP_RECENT, unit: 'ms' },
  LUNGE_UP: { value: LUNGE_UP, unit: 'deg' },
  LUNGE_DOWN: { value: LUNGE_DOWN, unit: 'deg' },
  LUNGE_SHALLOW: { value: LUNGE_SHALLOW, unit: 'deg' },
  LUNGE_KNEE_DROP: { value: LUNGE_KNEE_DROP, unit: 'share' },
  LUNGE_KNEE_AHEAD: { value: LUNGE_KNEE_AHEAD, unit: 'share' },
  LUNGE_VALGUS: { value: LUNGE_VALGUS, unit: 'share' },
  LUNGE_SPLIT: { value: LUNGE_SPLIT, unit: 'share' },
  LUNGE_LEAN: { value: LUNGE_LEAN, unit: 'deg' },
  JACK_ARMS_UP: { value: JACK_ARMS_UP, unit: 'deg' },
  JACK_ARMS_DOWN: { value: JACK_ARMS_DOWN, unit: 'deg' },
  JACK_ARMS_HALF: { value: JACK_ARMS_HALF, unit: 'deg' },
  JACK_FEET_OPEN: { value: JACK_FEET_OPEN, unit: 'hips' },
  JACK_FEET_CLOSED: { value: JACK_FEET_CLOSED, unit: 'hips' },
  HIGH_KNEE_UP: { value: HIGH_KNEE_UP, unit: 'deg' },
  HIGH_KNEE_HALF: { value: HIGH_KNEE_HALF, unit: 'deg' },
  HIGH_KNEE_DOWN: { value: HIGH_KNEE_DOWN, unit: 'deg' },
  HIGH_KNEE_SUPPORT: { value: HIGH_KNEE_SUPPORT, unit: 'deg' },
  HIGH_KNEE_FOOT: { value: HIGH_KNEE_FOOT, unit: 'share' },
  HIGH_KNEE_PAIR: { value: HIGH_KNEE_PAIR, unit: 'ms' },
  HIGH_KNEE_LEAN: { value: HIGH_KNEE_LEAN, unit: 'deg' },
  HIGH_KNEE_SIDE_ON: { value: HIGH_KNEE_SIDE_ON, unit: 'share' },
  PLANK_LINE: { value: PLANK_LINE, unit: 'deg' },
  PLANK_GRACE: { value: PLANK_GRACE, unit: 'ms' },
  LUNGE_MAX_MS: { value: LUNGE_MAX_MS, unit: 'ms' },
  JACK_MAX_MS: { value: JACK_MAX_MS, unit: 'ms' },
  POSE_GAP: { value: POSE_GAP, unit: 'ms' },
  PUSHUP_REST: { value: PUSHUP_REST, unit: 'ms' },
  PLANK_PROOF: { value: PLANK_PROOF, unit: 'ms' },
  PLANK_STILL_MS: { value: PLANK_STILL_MS, unit: 'ms' },
  PLANK_STILL_RANGE: { value: PLANK_STILL_RANGE, unit: 'deg' },
  // Boxing techniques, footwork and grading (src/guides/techniques.ts quotes them).
  COMBO_GAP: { value: COMBO_GAP, unit: 'ms' },
  REFRACTORY: { value: REFRACTORY, unit: 'ms' },
  UPPERCUT_TOP: { value: UPPERCUT_TOP, unit: 'm' },
  BOTH_RISE: { value: BOTH_RISE, unit: 'm' },
  FOLDING: { value: FOLDING, unit: 'share' },
  REACH_GROWTH: { value: REACH_GROWTH, unit: 'share' },
  BODY_TOP: { value: BODY_TOP, unit: 'm' },
  BODY_LOW: { value: BODY_LOW, unit: 'm' },
  BODY_RISE: { value: BODY_RISE, unit: 'm' },
  BODY_DRIVE: { value: BODY_DRIVE, unit: 'm' },
  OVERHAND_RISE: { value: OVERHAND_RISE, unit: 'm' },
  BODY_STRAIGHT_DROP: { value: BODY_STRAIGHT_DROP, unit: 'm' },
  STRAIGHT_LEVEL: { value: STRAIGHT_LEVEL, unit: 'm' },
  SLIP_SHIFT: { value: SLIP_SHIFT, unit: 'share' },
  ROLL_DIP: { value: ROLL_DIP, unit: 'share' },
  ROLL_SHIFT: { value: ROLL_SHIFT, unit: 'share' },
  DEFENCE_WINDOW: { value: DEFENCE_WINDOW, unit: 'ms' },
  STEP_HIPS: { value: STEP_HIPS, unit: 'share' },
  HIPS_TURN: { value: HIPS_TURN, unit: 'deg' },
  DEFENCE_GUARD: { value: DEFENCE_GUARD, unit: 'share' },
  BLOCK_HOLD: { value: BLOCK_HOLD, unit: 'ms' },
  BLOCK_RISE: { value: BLOCK_RISE, unit: 'm' },
  BLOCK_REACH: { value: BLOCK_REACH, unit: 'm' },
  BLOCK_ELBOW: { value: BLOCK_ELBOW, unit: 'deg' },
  PARRY_CROSS: { value: PARRY_CROSS, unit: 'm' },
  PARRY_SWEEP: { value: PARRY_SWEEP, unit: 'm' },
  PARRY_WINDOW: { value: PARRY_WINDOW, unit: 'ms' },
  STANCE_MARGIN: { value: STANCE_MARGIN, unit: 'm' },
  STANCE_SMOOTH: { value: STANCE_SMOOTH, unit: 'share' },
  FOOT_MOVE: { value: FOOT_MOVE, unit: 'share' },
  FOOT_STILL: { value: FOOT_STILL, unit: 'share' },
  FOOT_SETTLE: { value: FOOT_SETTLE, unit: 'ms' },
  FOOTWORK_WINDOW: { value: FOOTWORK_WINDOW, unit: 'ms' },
  PLANT_STILL: { value: PLANT_STILL, unit: 'share' },
  STEP_SHIFT: { value: STEP_SHIFT, unit: 'share' },
  STEP_SCALE: { value: STEP_SCALE, unit: 'share' },
  SHUFFLE_LAG: { value: SHUFFLE_LAG, unit: 'ms' },
  PIVOT_TURN: { value: PIVOT_TURN, unit: 'deg' },
  CIRCLE_TURN: { value: CIRCLE_TURN, unit: 'deg' },
  SWITCH_YAW: { value: SWITCH_YAW, unit: 'deg' },
  CHECK_HOOK_GAP: { value: CHECK_HOOK_GAP, unit: 'ms' },
  RETURN_FAST: { value: RETURN_FAST, unit: 'ms' },
  RETURN_SLOW: { value: RETURN_SLOW, unit: 'ms' },
  ROTATION_FULL: { value: ROTATION_FULL, unit: 'deg' },
  SPEED_FAST: { value: SPEED_FAST, unit: 'm/s' },
};

/** Where each constant is defined (file and line), derived by scripts/readme.mjs. */
export const SOURCES: Record<string, { path: string; line: number }> = sources;

const NUM = new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: 2 });

/** A threshold as Czech text: 150°, 60 %, 1,5 s, 0,25 m, 0,32 otáčky za sekundu. */
export function formatThreshold(name: string): string {
  const t = THRESHOLDS[name];
  if (!t) throw new Error(`unknown threshold ${name}`);
  return formatValue(name, t.value);
}

/** Another value of a threshold, in the threshold's own unit: what a laboratory tuned it to. */
export function formatValue(name: string, value: number): string {
  const t = THRESHOLDS[name];
  if (!t) throw new Error(`unknown threshold ${name}`);
  if (t.unit === 'deg') return `${NUM.format(value)}°`;
  if (t.unit === 'share') return `${NUM.format(value * 100)} %`;
  if (t.unit === 'ms') return `${NUM.format(value / 1000)} s`;
  if (t.unit === 'm') return `${NUM.format(value)} m`;
  if (t.unit === 'hips') return `${NUM.format(value)}× šířka boků`;
  if (t.unit === 'm/s') return `${NUM.format(value)} m/s`;
  return `${NUM.format(value / (2 * Math.PI))} otáčky za sekundu`;
}

const PLACEHOLDER = /\{([A-Z_]+)\}/g;

/** The names a text quotes. */
export const quoted = (text: string): string[] => [...text.matchAll(PLACEHOLDER)].map((m) => m[1]);

/** A guide's text in pieces: plain text and the thresholds it quotes, in order. */
export function pieces(text: string): Array<{ text: string } | { name: string; value: string }> {
  const out: Array<{ text: string } | { name: string; value: string }> = [];
  let at = 0;
  for (const m of text.matchAll(PLACEHOLDER)) {
    if (m.index > at) out.push({ text: text.slice(at, m.index) });
    out.push({ name: m[1], value: formatThreshold(m[1]) });
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push({ text: text.slice(at) });
  return out;
}

/**
 * A camera picture of the synthetic athlete: `motion` at time `t`, `zoom` times closer than the
 * demo frames it, the seen joints centred in a 4:3 picture. At a desk the table hides the hips
 * and legs, as the pose model then reports them: unseen.
 */
export interface Shot {
  name: string;
  motion: Motion;
  t: number;
  zoom: number;
  desk?: boolean;
  title: string;
}

const BELOW_DESK = [LM.lHip, LM.rHip, LM.lKnee, LM.rKnee, LM.lAnkle, LM.rAnkle];

/** The frame a camera takes of a shot (image landmarks in its 4:3 picture). */
export function shotFrame(shot: Shot, aspect = 4 / 3): PoseFrame {
  const f = structuredClone(pose(shot.motion, shot.t, shot.t)!);
  if (shot.desk) for (const i of BELOW_DESK) f.image[i].visibility = 0.05;
  const seen = f.image.filter((p, i) => Number.isFinite(p.visibility)
    && (p.visibility ?? 0) >= SEEN_VISIBILITY
    && Object.values(LM).includes(i as never));
  const mid = (k: 'x' | 'y') =>
    (Math.min(...seen.map((p) => p[k])) + Math.max(...seen.map((p) => p[k]))) / 2;
  const [cx, cy] = [mid('x'), mid('y')];
  f.image = f.image.map((p) => ({
    ...p,
    x: 0.5 + ((p.x - cx) * shot.zoom) / aspect,
    y: 0.5 + (p.y - cy) * shot.zoom,
  }));
  return f;
}

/** What the app's framing says about a shot: the same judgement the camera overlay makes. */
export const shotFraming = (shot: Shot): Framing => assessFraming(shotFrame(shot), 4 / 3, false);

export interface ExerciseGuide {
  exercise: Exercise;
  /** What of the body the picture needs, and from where; NEEDS in framing.ts says the joints. */
  camera: { body: 'upper' | 'full'; facing: 'front' | 'side'; place: string };
  /** The athlete's motion that shows good form, and the angle the figures look at it from. */
  motion: Motion;
  view: readonly [yaw: number, pitch: number];
  /** Camera pictures the guide shows (public/guides/<exercise>-<name>.svg). */
  shots: Shot[];
  form: string[];
  /** How the app recognises the exercise. */
  recognition: string[];
  ar: string[];
  /** What the exercise is for, and the muscles it works. */
  purpose?: string;
  muscles?: string[];
  /** How far the reading can be trusted, and where it is weak. */
  reliability?: string[];
  /** Easier and harder versions, and what the app makes of them. */
  variations?: string[];
  safety?: string[];
}

export interface FaultGuide {
  /** Why the app says so: the rule, with the threshold it applies. */
  why: string;
  fix: string;
  /** The athlete's motion with this fault, when the demo has one; its figure is drawn. */
  motion?: Motion;
  /** The joints the correction is about. */
  joints: ReadonlyArray<keyof typeof LM>;
}

export const GUIDES: Record<Exercise, ExerciseGuide> = {
  armCircles: {
    exercise: 'armCircles',
    camera: {
      body: 'upper',
      facing: 'front',
      place: 'Stačí notebook na stole nebo telefon opřený ve výšce ramen. Odstup tak daleko, aby '
        + 'kamera viděla ramena, lokty i zápěstí i v nejvyšším bodě kruhu.',
    },
    motion: 'circlesForward',
    view: [62, 8],
    shots: [
      { name: 'camera', motion: 'circlesSide', t: 0, zoom: 1.3, desk: true,
        title: 'Notebook na stole: horní polovina těla' },
      { name: 'camera-close', motion: 'circlesSide', t: 500, zoom: 2.6, desk: true,
        title: 'Příliš blízko: ruce vyjíždějí z obrazu' },
    ],
    form: [
      'Stůj zpříma, trup v klidu: náklon nad {UPRIGHT_TILT} se za točení nepočítá.',
      'Kruž celou paží z ramene, loket propnutý nad {ARMS_STRAIGHT}.',
      'Opiš velký kruh: zápěstí aspoň {CIRCLE_RADIUS} délky paže od ramene.',
      'Směr určuje sestava: nejdřív dopředu, po signálu dozadu.',
    ],
    recognition: [
      'Každou paži čte aplikace zvlášť ve dvou rovinách těla: z boku (dopředu a dozadu) a zepředu '
        + '(mlýnek do stran). Kruh se započítá, když paže oběhne celou otáčku.',
      'Paže se počítá jen tehdy, když zápěstí v té rovině odstoupí od ramene aspoň o '
        + '{PLANE_REACH} délky paže.',
      'Za točení se považuje rychlost aspoň {CIRCLING_SPEED}, a to déle než {DETECT_HOLD}.',
    ],
    ar: [
      'Přerušované kruhy kolem ramen v obraze ukazují, kam paže dosáhne. Zelená: celý kruh je '
        + 'v záběru. Červená: kruh vyjíždí z obrazu, ustup dál.',
      'Kruhy zepředu (mlýnek) kamera vidí nejlépe; kruhy dopředu a dozadu jsou čitelnější, když '
        + 'se natočíš ke kameře trochu bokem.',
    ],
  },
  pushups: {
    exercise: 'pushups',
    camera: {
      body: 'full',
      facing: 'side',
      place: 'Telefon na zem dva až tři metry bokem od podložky, ve výšce boků. V záběru celé '
        + 'tělo od hlavy po kotníky.',
    },
    motion: 'pushups',
    view: [25, 12],
    shots: [
      { name: 'camera', motion: 'pushups', t: 0, zoom: 1.1,
        title: 'Z boku: celé tělo od hlavy po kotníky' },
    ],
    form: [
      'Dlaně pod rameny, tělo v jedné linii: rameno, bok a kotník svírají aspoň {PUSHUP_LINE}.',
      'Dolů, dokud loket nemá méně než {PUSHUP_DOWN}.',
      'Nahoru až do propnutí, loket nad {PUSHUP_UP}. Teprve pak se klik počítá.',
    ],
    recognition: [
      'Kliky se poznají podle trupu: leží-li víc než {PLANK_TILT} od svislice, jde o klik.',
      'Úhel lokte se čte na straně, kterou kamera vidí lépe; linii těla jen tehdy, když vidí '
        + 'rameno, bok i kotník.',
    ],
    ar: [
      'Překryv vypíše, které klouby kamera vidí. Kliky potřebují ramena, lokty, zápěstí, boky '
        + 'i kotníky; chybí-li kotníky, posuň telefon dál.',
      'Kamera z boku vidí ohyb lokte nejlépe. Zepředu se úhel lokte zkracuje a klik se nemusí '
        + 'započítat.',
    ],
  },
  shadowbox: {
    exercise: 'shadowbox',
    camera: {
      body: 'upper',
      facing: 'front',
      place: 'Čelem ke kameře, ramena i obě pěsti v záběru. U stolu stačí, když kamera vidí od '
        + 'pasu nahoru; v místnosti ustup tak, aby se úder nedotkl okraje obrazu.',
    },
    motion: 'shadowbox',
    view: [48, 8],
    shots: [
      { name: 'camera', motion: 'shadowbox', t: 0, zoom: 1.3, desk: true,
        title: 'Čelem: ramena a obě pěsti v záběru' },
    ],
    form: [
      'Kryt: pěsti u brady, nad úrovní ramen.',
      'Přímý úder dopni: loket nad {STRAIGHT_ELBOW}, ruka na {EXTENDED} délky paže.',
      'Po úderu ruku hned zpět ke krytu, blíž než {RETRACTED} délky paže.',
    ],
    recognition: [
      'Přímý úder je ruka, která se z krytu natáhne na {EXTENDED} délky paže.',
      'Hák a zvedák jsou ruka, která z pokrčené paže urazí aspoň {SWING} za {PUNCH_WINDOW}; '
        + 'podle směru pohybu se rozliší, který z nich to byl.',
      'Série se uloží sama, když údery utichnou na {END_IDLE}.',
    ],
    ar: [
      'Překryv hlídá, jestli pěsti nevyjíždějí z obrazu. Při úderu ke kameře se paže zkracuje, '
        + 'proto se dosah počítá z šířky ramen.',
      'Kryt se hodnotí jen mezi údery: obě pěsti doma, žádný úder v posledních chvílích.',
    ],
  },
  squats: {
    exercise: 'squats',
    camera: {
      body: 'full',
      facing: 'front',
      place: 'Telefon dva až tři metry před sebe, ve výšce boků. V záběru celé tělo od hlavy po '
        + 'kotníky, i v nejnižším bodě dřepu.',
    },
    motion: 'squats',
    view: [20, 10],
    shots: [
      { name: 'camera', motion: 'squats', t: 1250, zoom: 1.1,
        title: 'Čelem: celé tělo, kolena i kotníky v záběru' },
    ],
    form: [
      'Chodidla na šířku ramen, špičky mírně ven, ruce sepnuté před hrudníkem.',
      'Dolů, dokud koleno nemá méně než {SQUAT_DOWN}: stehna zhruba vodorovně.',
      'Nahoru až do stoje, koleno nad {SQUAT_UP}. Teprve pak se dřep počítá.',
    ],
    recognition: [
      'Dřep se pozná podle úhlu kolena (bok–koleno–kotník) na noze, kterou kamera vidí lépe.',
      'Nohy se nesoudí, vidí-li model bok, koleno nebo kotník s jistotou pod {LEG_VISIBILITY}.',
      'Dokud dřepy přicházejí aspoň jednou za {SQUAT_HOLD}, cvik zůstává rozpoznaný.',
    ],
    ar: [
      'Překryv vypíše, které klouby kamera vidí. Dřepy potřebují ramena, boky, kolena a '
        + 'kotníky; chybí-li kotníky, posuň telefon dál.',
      'Zepředu je ohyb kolena vidět dobře, protože kolena jdou dopředu ke kameře a model to '
        + 'pozná z hloubky.',
    ],
  },
  lunges: {
    exercise: 'lunges',
    camera: {
      body: 'full',
      facing: 'side',
      place: 'Telefon na zem nebo na židli dva až tři metry bokem od sebe, zhruba ve výšce boků. '
        + 'V záběru celé tělo od hlavy po kotníky i v nejdelším kroku. Z boku kamera nejlépe '
        + 'vidí úhel v kolenou a to, jak blízko je zadní koleno u země.',
    },
    motion: 'lunges',
    view: [25, 10],
    shots: [
      { name: 'camera', motion: 'lunges', t: 1200, zoom: 1.0,
        title: 'Z boku: celé tělo i v nejdelším kroku' },
    ],
    purpose: 'Výpady posilují nohy a hýždě vždy po jedné straně, takže odhalí rozdíl mezi levou '
      + 'a pravou nohou. Zlepšují rovnováhu a stabilitu kolene, ze které těží práce nohou '
      + 'v boxu: přenos váhy do úderu a rychlý návrat do gardy.',
    muscles: [
      'Čtyřhlavý sval stehna přední nohy: nese většinu práce.',
      'Velký hýžďový sval: zvedá tě ze spodní pozice.',
      'Zadní strana stehna a přitahovače: drží koleno v ose.',
      'Lýtka a střed těla: hlídají rovnováhu.',
    ],
    form: [
      'Stoupni si zpříma, chodidla na šířku boků, ruce v bok.',
      'Udělej dlouhý krok vpřed. Přední chodidlo celou plochou na zemi, zadní noha na špičce.',
      'Klesej rovně dolů, ne dopředu: přední koleno zhruba do {LUNGE_DOWN}, zadní koleno '
        + 'k zemi, nejvýš {LUNGE_KNEE_DROP} délky bérce nad podlahou.',
      'Přední koleno drž nad kotníkem (před ním nejvýš o {LUNGE_KNEE_AHEAD} délky bérce) '
        + 'a v ose chodidla, ne dovnitř.',
      'Trup zpříma: náklon od svislice nad {LUNGE_LEAN}, kterýmkoli směrem, aplikace ohlásí.',
      'Odraz se přední nohou zpět do stoje, obě kolena propnutá nad {LUNGE_UP}. Teprve pak se '
        + 'výpad počítá. Další výpad veď druhou nohou.',
    ],
    recognition: [
      'Výpad se pozná podle nohou: přední koleno pod {LUNGE_DOWN}, zadní koleno u země '
        + 'a jedno chodidlo před druhým aspoň o {LUNGE_SPLIT} délky bérce. Dřep (chodidla vedle '
        + 'sebe) ani úkrok v boxu výpad nejsou. Chůze také ne: boky při ní zůstávají nahoře.',
      'Počítá se celý cyklus stoj, výpad, stoj. Přední noha je ta, jejíž koleno zůstalo výš; '
        + 'podle ní se výpad zapíše jako levý, nebo pravý.',
      'Výpad, ve kterém boky klesly a přední koleno se ohnulo pod {LUNGE_SHALLOW}, ale ne do '
        + 'hloubky, je neúplný: nepočítá se a aplikace řekne „Jdi níž“. Sám o sobě sérii '
        + 'neotevře, tu začne až první celý výpad.',
      'Výpad delší než {LUNGE_MAX_MS} se nepočítá: to už je klek, třeba kvůli tkaničce.',
      'Technika se posuzuje jen ve spodní pozici, dokud je přední koleno pod {LUNGE_DOWN}, '
        + 'a rozhoduje střední hodnota z její hlubší poloviny, ne jeden roztřesený snímek.',
      'Cvik zůstává poznaný, dokud poslední výpad není starší než {REP_RECENT}; série se uloží '
        + 'sama po {END_IDLE} bez výpadu.',
      'Když kamera ztratí jednu nohu (jistota pod {LEG_VISIBILITY}) na déle než {POSE_GAP}, '
        + 'rozdělaný výpad se zahodí a počítání začne znovu ze stoje.',
    ],
    reliability: [
      'Úhly kolen se měří v prostorových souřadnicích modelu. Z boku jsou spolehlivé; zepředu '
        + 'se krok do hloubky zkracuje a úhel může vyjít větší, takže se výpad nemusí započítat.',
      'Koleno padající dovnitř se posuzuje jen čelem ke kameře. Z boku by se četlo z hloubky '
        + 'obrazu, kterou kamera odhaduje nejhůř, takže se nehlásí ani neukládá.',
      'Prahy jsou vyladěné na syntetickém sportovci, ne na lidech: ber je jako vodítko.',
    ],
    variations: [
      'Lehčí: výpad na místě. Nohy zůstanou v kroku, jen klesáš a vstáváš; mezi opakováními '
        + 'propni obě kolena, jinak se výpad nezapočítá.',
      'Lehčí: přidržuj se opěradla židle. Rozsah drž plný, mělký výpad se hlásí jako neúplný.',
      'Těžší: výpady vzad, chůze ve výpadech nebo činky v rukou.',
      'Pro box: krátké výpady v gardě trénují přenos váhy do úderu.',
    ],
    safety: [
      'Bolest v koleni je signál přestat. Zkrať rozsah, nebo zvol výpad na místě.',
      'Zadní koleno se k zemi jen přibližuje, neklekej na něj.',
      'Nech si metr volného místa dopředu i dozadu; telefon nestav do cesty kroku.',
    ],
    ar: [
      'Překryv vypíše, které klouby kamera vidí. Výpady potřebují boky, obě kolena a oba '
        + 'kotníky; chybí-li kotníky, posuň telefon dál.',
      'Natoč se ke kameře bokem a krok veď podél obrazu, ne ke kameře.',
    ],
  },
  jumpingJacks: {
    exercise: 'jumpingJacks',
    camera: {
      body: 'full',
      facing: 'front',
      place: 'Telefon dva až tři metry před sebe, ve výšce pasu, na výšku. V záběru celé tělo '
        + 'i s rukama nad hlavou: v horní poloze musí být vidět zápěstí i kotníky.',
    },
    motion: 'jacks',
    view: [12, 6],
    shots: [
      { name: 'camera', motion: 'jacks', t: 500, zoom: 1.0,
        title: 'Zepředu: ruce nad hlavou i kotníky v záběru' },
    ],
    purpose: 'Panáky rozproudí krev a zvednou tep: rychlá rozcvička před boxem a kardio mezi '
      + 'koly. Trénují rytmus, souhru rukou s nohama a lehkost na špičkách.',
    muscles: [
      'Lýtka a kotníky: odraz a měkký dopad.',
      'Svaly kyčle, které nohy rozkročí a zase přitáhnou.',
      'Ramena (deltové svaly): zvedají paže nad hlavu.',
      'Srdce a plíce: vytrvalost.',
    ],
    form: [
      'Stoj spatný, ruce podél těla.',
      'Výskokem roznož: kotníky aspoň {JACK_FEET_OPEN} od sebe.',
      'Současně zvedni natažené paže bokem nad hlavu, aspoň {JACK_ARMS_UP} od visu.',
      'Výskokem zpět: nohy k sobě (nejvýš {JACK_FEET_CLOSED}), ruce dolů pod {JACK_ARMS_DOWN}. '
        + 'Teprve teď se panák počítá.',
      'Dopadej měkce na přední část chodidla, kolena lehce pokrčená, tempo drž rovnoměrné.',
    ],
    recognition: [
      'Panák jsou ruce nahoře s nohama od sebe a pak ruce dole s nohama u sebe. Obojí musí '
        + 'přijít najednou a celé do {JACK_MAX_MS}, jinak se nepočítá.',
      'Úhel paže se měří od visu: 0° ruka podél těla, 180° rovně nad hlavou. Platí paže, '
        + 'která je níž.',
      'Rozkročení se měří přes boky: vzdálenost kotníků podél spojnice kyčlí dělená šířkou '
        + 'boků. Na vzdálenosti od kamery tak nezáleží.',
      'Panák, při kterém se ruce zvedly nad {JACK_ARMS_HALF} a nohy se rozjely, ale obě krajní '
        + 'polohy nepřišly zároveň, je neúplný: nepočítá se a aplikace řekne, co chybělo. Sérii '
        + 'otevře až první celý panák. Ruce '
        + 'nad hlavou s nohama u sebe (točení rukama, protažení) pokus o panáka nejsou.',
      'Tempo (panáky za minutu) se počítá z posledních pěti panáků.',
      'Cvik zůstává poznaný, dokud poslední panák není starší než {REP_RECENT}.',
    ],
    reliability: [
      'Zepředu kamera vidí paže i rozkročení naplno, panáky se čtou spolehlivě.',
      'Při rychlém tempu a pomalém telefonu může horní poloha proklouznout mezi snímky. Zpomal, '
        + 'nebo přisvětli místnost.',
      'Točení rukama ani box v širokém postoji se za panáky nepovažují: nohy při nich zůstávají '
        + 'rozkročené, kdežto panák se do {JACK_MAX_MS} otevře i zavře.',
    ],
    variations: [
      'Lehčí bez výskoku: krok stranou místo skoku, ruce stejně nad hlavu.',
      'Těžší: rychlejší tempo nebo delší série.',
      'Pro box: dvě série panáků jako rozcvička před prvním kolem.',
    ],
    safety: [
      'Skákej v obuvi nebo na podložce, ne naboso na dlažbě.',
      'Při bolesti kolen nebo kotníků přejdi na verzi bez výskoku.',
      'Ruce půjdou nad hlavu: zkontroluj strop a lustr.',
    ],
    ar: [
      'Rámeček hlídá, jestli jsou v obraze kotníky i zápěstí. Když ruce nahoře vyjíždějí '
        + 'z obrazu, ustup dál.',
      'Postav se doprostřed obrazu, čelem ke kameře.',
    ],
  },
  highKnees: {
    exercise: 'highKnees',
    camera: {
      body: 'full',
      facing: 'front',
      place: 'Telefon dva až tři metry před sebe, ve výšce pasu, na výšku. V záběru celé tělo od '
        + 'ramen po kotníky, i když stojíš na jedné noze.',
    },
    motion: 'highKnees',
    view: [35, 6],
    shots: [
      { name: 'camera', motion: 'highKnees', t: 250, zoom: 1.0,
        title: 'Zepředu: obě kolena i kotníky v záběru' },
    ],
    purpose: 'Vysoká kolena jsou běh na místě s koleny u pasu. Rychle zvednou tep a učí nohy '
      + 'střídat se lehce a v rytmu, což boxer potřebuje v každém kole.',
    muscles: [
      'Ohýbače kyčle: zvedají stehno.',
      'Přední strana stehen a hýždě stojné nohy: nesou tělo.',
      'Lýtka a kotníky: odraz a měkký dopad.',
      'Střed těla: drží trup zpříma. Srdce a plíce: vytrvalost.',
    ],
    form: [
      'Stoj zpříma, chodidla na šířku boků, pohled vpřed.',
      'Zvedni koleno skoro do výšky boků: stehno aspoň {HIGH_KNEE_UP} od svislice.',
      'Stojná noha zůstává skoro propnutá, koleno nad {HIGH_KNEE_SUPPORT}.',
      'Polož nohu a hned zvedni druhou: mezi koleny nejvýš {HIGH_KNEE_PAIR}.',
      'Dopadej měkce na přední část chodidla, trup nezaklánej, ruce pracují jako při běhu.',
    ],
    recognition: [
      'Měří se zdvih stehna od svislice: 0° noha visí dolů, 90° stehno je vodorovně. Koleno se '
        + 'počítá, když zdvih dojde na {HIGH_KNEE_UP} a noha se vrátí pod {HIGH_KNEE_DOWN}.',
      'Nohy se musí střídat. První koleno čeká na druhé a započítá se s ním, takže jeden kop '
        + 'ani překročení překážky nic nepřidá.',
      'Zdvih platí, jen když druhá noha stojí (koleno nad {HIGH_KNEE_SUPPORT}) a zvednuté '
        + 'chodidlo je nad zemí aspoň o {HIGH_KNEE_FOOT} délky bérce. Tím se liší od výpadu '
        + 'a dřepu.',
      'Střídavý zdvih mezi {HIGH_KNEE_HALF} a {HIGH_KNEE_UP} je nízké koleno: nepočítá se '
        + 'a aplikace to řekne.',
      'Tempo (kolena za minutu) se počítá z posledních devíti kolen.',
      'Cvik zůstává poznaný, dokud poslední koleno není starší než {REP_RECENT}.',
    ],
    reliability: [
      'Počítání i výška kolen fungují zepředu, šikmo i z boku. Záklon se posuzuje, jen když '
        + 'koleno míří aspoň z {HIGH_KNEE_SIDE_ON} napříč obrazem, tedy z boku nebo šikmo.',
      'Při rychlém tempu a pomalém telefonu může koleno proklouznout mezi snímky. Zpomal, nebo '
        + 'přisvětli místnost.',
      'Hranice jsou laděné na modelové postavě, zatím ne na nahrávkách lidí.',
    ],
    variations: [
      'Lehčí: pochod na místě bez výskoku, kolena stejně vysoko.',
      'Těžší: rychlejší tempo nebo delší série.',
      'Pro box: ruce v krytu a lokty u těla, jako mezi údery.',
    ],
    safety: [
      'Cvič v obuvi nebo na podložce, ne naboso na dlažbě.',
      'Při bolesti kolen, kyčlí nebo kotníků přejdi na pochod bez výskoku.',
      'Když ztrácíš rovnováhu, zpomal, nebo se jednou rukou přidrž opory.',
    ],
    ar: [
      'Rámeček hlídá, jestli jsou v obraze obě kolena i kotníky. Když chybí, ustup dál.',
      'Přerušovaná čára je výška boků: stehno zezelená, když je koleno dost vysoko.',
    ],
  },
  plank: {
    exercise: 'plank',
    camera: {
      body: 'full',
      facing: 'side',
      place: 'Telefon na zem dva až tři metry bokem od podložky, ve výšce boků. V záběru '
        + 'ramena, lokty, boky i kotníky: z boku je nejlépe vidět, jestli boky nepadají.',
    },
    motion: 'plank',
    view: [25, 12],
    shots: [
      { name: 'camera', motion: 'plank', t: 2500, zoom: 1.1,
        title: 'Z boku: ramena, boky i kotníky v záběru' },
    ],
    purpose: 'Plank posiluje střed těla, který přenáší sílu z nohou do úderu a drží záda '
      + 'při klicích. Je to výdrž: aplikace neměří opakování, ale čas, kdy je tělo rovné.',
    muscles: [
      'Přímý a příčný sval břišní: drží boky v linii.',
      'Šikmé svaly břišní: brání protočení.',
      'Hýždě a vzpřimovače páteře: brání propadnutí.',
      'Ramena a lopatky: nesou horní polovinu těla.',
    ],
    form: [
      'Lehni si na předloktí, lokty pod rameny. Nebo na natažené ruce jako na začátku kliku.',
      'Zvedni boky: ramena, boky a kotníky v jedné linii, úhel aspoň {PLANK_LINE}.',
      'Zpevni břicho a hýždě, pohled k zemi kousek před ruce, dýchej klidně.',
      'Drž bez pohybu. Čas běží, jen dokud linie drží; propadnutí nebo zvednutí boků ho zastaví.',
      'Na konci série polož na zem nejdřív kolena, ne boky.',
    ],
    recognition: [
      'Plank se pozná podle trupu a loktů: trup leží víc než {PLANK_TILT} od svislice a lokty '
        + 'se za posledních {PLANK_STILL_MS} pohnuly nejvýš o {PLANK_STILL_RANGE}, z toho aspoň '
        + '{PLANK_PROOF} v linii. Kliky to jsou, až když se lokty ohnou a zase propnou.',
      'Tělo musí nést ruce: rameno zřetelně nad loktem nebo zápěstím. Ležení na zemi ani opora '
        + 'o kolena se nepočítají.',
      'Čas se přičítá snímek po snímku, jen když úhel rameno–bok–kotník drží aspoň '
        + '{PLANK_LINE}. Mezera mezi snímky delší než {POSE_GAP} se nezapočítá.',
      'Linie zlomená déle než {PLANK_GRACE} je chyba: boky pod linií se hlásí jako propadlé, '
        + 'nad ní jako zvednuté. Každé zlomení se ohlásí jen jednou; '
        + 'cesta do planku a z něj přes kolena chyba není.',
      'Velké číslo ukazuje sekundy výdrže v linii. Do deníku se zapíše i nejdelší nepřerušená '
        + 'výdrž.',
    ],
    reliability: [
      'Linie se čte na straně, kterou kamera vidí lépe. Když ani jedna strana není jistá, čas '
        + 'stojí a chyba se nehlásí.',
      'Zepředu linii těla kamera nevidí: vždy se postav bokem.',
      'Plank na natažených rukou se od klidné horní polohy kliku liší jen tím, že se lokty '
        + 'nehýbou: aplikace ho pozná po {PLANK_STILL_MS} klidu. Pauza nahoře mezi kliky patří '
        + 'do série kliků, plank z ní je až po {PUSHUP_REST} od posledního kliku.',
    ],
    variations: [
      'Lehčí: kratší výdrže a víc sérií. Plank na kolenou aplikace nehodnotí: koleno '
        + 'na zemi čas zastaví.',
      'Těžší: delší výdrž, zvednutá noha nebo ruka (linii drž dál), plank na natažených rukou.',
      'Boční plank aplikace zatím nepozná.',
    ],
    safety: [
      'Bolest v bedrech znamená, že boky padají: zkrať výdrž a zpevni břicho.',
      'Nezadržuj dech.',
      'Bolí-li ramena, přejdi z natažených rukou na předloktí.',
    ],
    ar: [
      'Překryv vypíše, které klouby kamera vidí: plank potřebuje ramena, lokty, boky a kotníky.',
      'Lehni si bokem ke kameře, podložku podél obrazu.',
    ],
  },
};

export const FAULT_GUIDES: Record<Fault, FaultGuide> = {
  shallow: {
    why: 'Loket se ohnul jen pod {PUSHUP_SHALLOW}, ne pod {PUSHUP_DOWN}: klik byl mělký.',
    fix: 'Spouštěj hrudník níž. Nezvládáš-li plný rozsah, dělej kliky na kolenou nebo o stůl.',
    motion: 'pushupsShallow',
    joints: ['lShoulder', 'lElbow', 'lWrist'],
  },
  hipsSag: {
    why: 'Linie rameno–bok–kotník klesla pod {PUSHUP_LINE} a boky visí k zemi.',
    fix: 'Zpevni břicho a hýždě. Tělo jako prkno, pohled k zemi před dlaně.',
    motion: 'pushupsSag',
    joints: ['lShoulder', 'lHip', 'lAnkle'],
  },
  hipsPike: {
    why: 'Linie rameno–bok–kotník je pod {PUSHUP_LINE} a zadek trčí nahoru.',
    fix: 'Sniž boky do linie s rameny a kotníky; pomůže zatnout hýždě.',
    joints: ['lShoulder', 'lHip', 'lAnkle'],
  },
  bentArms: {
    why: 'Při kroužení byl loket víc než polovinu kruhu ohnutý pod {ARMS_STRAIGHT}.',
    fix: 'Propni lokty a kruž z ramene, ne z lokte.',
    motion: 'circlesBent',
    joints: ['lShoulder', 'lElbow', 'lWrist'],
  },
  smallCircles: {
    why: 'Zápěstí kroužilo blíž než {CIRCLE_RADIUS} délky paže od ramene.',
    fix: 'Natáhni ruce a opiš co největší kruh; zpomal, je-li třeba.',
    joints: ['lShoulder', 'lWrist'],
  },
  guardDown: {
    why: 'Mezi údery byly pěsti pod úrovní ramen déle než {GUARD_GRACE}.',
    fix: 'Po každém úderu vrať pěst k bradě. Lokty u těla, ramena nahoru.',
    motion: 'shadowboxGuardDown',
    joints: ['lWrist', 'rWrist', 'lShoulder', 'rShoulder'],
  },
  shallowSquat: {
    why: 'Koleno se ohnulo jen pod {SQUAT_SHALLOW}, ne pod {SQUAT_DOWN}: dřep byl mělký.',
    fix: 'Jdi níž, jako by sis sedal na židli; váha na patách, hrudník nahoře.',
    motion: 'squatsShallow',
    joints: ['lHip', 'lKnee', 'lAnkle'],
  },
  bentPunch: {
    why: 'Přímý úder skončil s loktem pod {STRAIGHT_ELBOW}.',
    fix: 'Dopni úder až do propnutí a pošli za ním rameno; ruka pak hned zpět ke krytu.',
    joints: ['lShoulder', 'lElbow', 'lWrist'],
  },
  lungeShallow: {
    why: 'Přední koleno se ohnulo pod {LUNGE_SHALLOW}, ale ne pod {LUNGE_DOWN}, nebo zadní koleno '
      + 'zůstalo výš než {LUNGE_KNEE_DROP} délky bérce nad zemí: výpad byl mělký.',
    fix: 'Klesej rovně dolů, dokud zadní koleno skoro nepolíbí zem. Nejde-li to, prodluž krok '
      + 'nebo se přidržuj opěradla.',
    motion: 'lungesShallow',
    joints: ['lHip', 'lKnee', 'lAnkle'],
  },
  kneeForward: {
    why: 'Ve spodní pozici bylo přední koleno před kotníkem o víc než {LUNGE_KNEE_AHEAD} délky '
      + 'bérce: krok byl krátký a váha šla do kolene.',
    fix: 'Udělej delší krok a klesej dolů, ne dopředu; bérec přední nohy svisle.',
    motion: 'lungesKneeForward',
    // Not the knee's angle: where the knee is, against its ankle.
    joints: ['lKnee', 'lAnkle'],
  },
  kneeValgus: {
    why: 'Přední koleno uhnulo dovnitř od spojnice kyčle a kotníku o víc než {LUNGE_VALGUS} '
      + 'délky stehna. Posuzuje se jen čelem ke kameře.',
    fix: 'Tlač koleno ven nad malíček, chodidlo celou plochou na zemi; zkrať rozsah, dokud '
      + 'koleno nedrží v ose.',
    motion: 'lungesValgus',
    joints: ['lKnee', 'lAnkle'],
  },
  torsoLean: {
    why: 'Trup se ve spodní pozici výpadu odklonil od svislice o víc než {LUNGE_LEAN}.',
    fix: 'Hrudník nahoru, ramena nad boky; pomůže ruce v bok a pohled vpřed.',
    motion: 'lungesLean',
    joints: ['lShoulder', 'lHip'],
  },
  armsLow: {
    why: 'Paže se zvedly nad {JACK_ARMS_HALF}, ale ne nad {JACK_ARMS_UP}: panák se nepočítá.',
    fix: 'Natažené ruce veď bokem až nad hlavu, dlaně se skoro dotknou.',
    motion: 'jacksLowArms',
    joints: ['lHip', 'lShoulder', 'lElbow'],
  },
  feetNarrow: {
    why: 'Kotníky se rozjely, ale ne na {JACK_FEET_OPEN}: panák se nepočítá.',
    fix: 'Skoč víc do stran, chodidla aspoň na šířku ramen.',
    motion: 'jacksNarrow',
    joints: ['lHip', 'lAnkle', 'rAnkle'],
  },
  kneesLow: {
    why: 'Nohy se střídaly, ale stehno se zvedlo jen nad {HIGH_KNEE_HALF}, ne na {HIGH_KNEE_UP}: '
      + 'koleno se nepočítá.',
    fix: 'Zvedni koleno až k pasu. Pomůže držet dlaně ve výšce boků a dotýkat se jich koleny.',
    motion: 'highKneesLow',
    joints: ['lHip', 'lKnee'],
  },
  leanBack: {
    why: 'Trup se při zvednutém koleni zaklonil o {HIGH_KNEE_LEAN} nebo víc.',
    fix: 'Zpevni břicho, ramena drž nad boky; raději zpomal, než se zaklánět.',
    motion: 'highKneesLean',
    joints: ['lShoulder', 'lHip'],
  },
  plankSag: {
    why: 'Linie rameno–bok–kotník byla pod {PLANK_LINE} déle než {PLANK_GRACE} a boky visely '
      + 'k zemi. Čas výdrže mezitím stál.',
    fix: 'Zatni hýždě a vtáhni pupek. Když už to nejde, ukonči sérii na kolenou.',
    motion: 'plankSag',
    joints: ['lShoulder', 'lHip', 'lAnkle'],
  },
  plankPike: {
    why: 'Linie rameno–bok–kotník byla pod {PLANK_LINE} déle než {PLANK_GRACE} a zadek trčel '
      + 'nahoru. Čas výdrže mezitím stál.',
    fix: 'Sniž boky do linie s rameny a kotníky a drž břicho zpevněné.',
    motion: 'plankPike',
    joints: ['lShoulder', 'lHip', 'lAnkle'],
  },
};

/** The faults an analyser can report for an exercise, read from the analyser itself. */
export function faultsOf(ex: Exercise): Fault[] {
  return Object.keys(new Coach().counts(ex).faults) as Fault[];
}

/** The texts of a guide that may quote thresholds. */
const textsOf = (g: ExerciseGuide) => [g.camera.place, ...g.form, ...g.recognition, ...g.ar,
  ...(g.purpose ? [g.purpose] : []), ...(g.muscles ?? []), ...(g.reliability ?? []),
  ...(g.variations ?? []), ...(g.safety ?? [])];

/**
 * Every reason the guides do not match the code: an exercise without a guide or a guide of an
 * unknown exercise, a fault the analysers report without a guide or a guide of a fault no
 * analyser reports, a quoted threshold that is not a constant, a joint group the framing does
 * not know.
 */
export function validateGuides(
  guides: Record<string, ExerciseGuide> = GUIDES,
  faults: Record<string, FaultGuide> = FAULT_GUIDES,
): string[] {
  const errors: string[] = [];
  const known = new Set<string>(EXERCISES.flatMap((ex) => faultsOf(ex)));
  for (const ex of EXERCISES) if (!guides[ex]) errors.push(`no guide for ${ex}`);
  for (const [key, g] of Object.entries(guides)) {
    if (!EXERCISES.includes(key as Exercise) || g.exercise !== key) {
      errors.push(`guide of unknown exercise ${key}`);
      continue;
    }
    for (const n of textsOf(g).flatMap(quoted)) {
      if (!THRESHOLDS[n]) errors.push(`${key}: unknown threshold ${n}`);
    }
  }
  for (const f of known) if (!faults[f]) errors.push(`no guide for fault ${f}`);
  for (const [f, g] of Object.entries(faults)) {
    if (!known.has(f)) errors.push(`guide of unknown fault ${f}`);
    for (const n of [g.why, g.fix].flatMap(quoted)) {
      if (!THRESHOLDS[n]) errors.push(`${f}: unknown threshold ${n}`);
    }
    for (const j of g.joints) if (!(j in LM)) errors.push(`${f}: unknown joint ${j}`);
  }
  for (const n of Object.keys(THRESHOLDS)) if (!SOURCES[n]) errors.push(`${n}: no source line`);
  return errors;
}

/** The joint groups an exercise needs in the picture (framing.ts NEEDS). */
export const needsOf = (ex: Exercise): JointGroup[] => NEEDS[ex].map(([g]) => g);
