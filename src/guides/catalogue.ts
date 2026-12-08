import { ARMS_STRAIGHT, CIRCLE_RADIUS, CIRCLING_SPEED, PLANE_REACH, UPRIGHT_TILT } from
  '../analysis/armCircles';
import { Coach, DETECT_HOLD, END_IDLE, SQUAT_HOLD, type Fault } from '../analysis/coach';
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
import sources from './sources.json';

/**
 * The guides (návody): how to place the camera, what good form is, which faults the app
 * detects and how to fix them, and how to read the overlay. Every number a guide quotes is a
 * placeholder {NAME} filled from the constant the analysers use, so a guide never disagrees
 * with the code; the faults of each exercise are read from the analysers themselves.
 */

/** How a threshold reads in a sentence. */
type Unit = 'deg' | 'share' | 'ms' | 'm' | 'rad/s' | 'm/s';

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
};

/** The faults an analyser can report for an exercise, read from the analyser itself. */
export function faultsOf(ex: Exercise): Fault[] {
  return Object.keys(new Coach().counts(ex).faults) as Fault[];
}

/** The texts of a guide that may quote thresholds. */
const textsOf = (g: ExerciseGuide) =>
  [g.camera.place, ...g.form, ...g.recognition, ...g.ar];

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
