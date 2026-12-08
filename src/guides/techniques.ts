import { GRADES } from '../analysis/grading';
import {
  COMBOS, leadHand, TECHNIQUES, type ComboStep, type FootworkKind, type Reliability, type Role,
  type Stance, type Technique,
} from '../analysis/techniques';
import { DRILLS, type Drill, type Motion } from '../demo/synth';
import { quoted, THRESHOLDS } from './catalogue';
import { COACHING, STEP_PART_NAME, type Coaching, type StepPart } from './coaching';

/**
 * The technique guides: one per row of TECHNIQUES, as structured sections. Everything the
 * table knows (names, numbers, hands, signal, reliability, thresholds, the combinations a
 * technique opens, the drill that shows it) is derived here; the coaching (src/guides/
 * coaching.ts) adds what a trainer says. The app's guide view renders these sections, and any
 * other page (an entity page, a 3D skeleton) can read the same data.
 */

export type GuideGroup = Technique['group'];

export const GROUP_TITLE: Record<GuideGroup, string> = {
  punch: 'Údery',
  combo: 'Kombinace',
  defence: 'Obrana',
  footwork: 'Práce nohou',
  pivot: 'Otočky',
  stance: 'Postoj',
};

/** The order the groups are listed in. */
export const GROUP_ORDER: readonly GuideGroup[] = [
  'punch', 'combo', 'defence', 'footwork', 'pivot', 'stance',
];

export interface GuideStep {
  /** What the step is about: a part of the body, or a punch of a combination. */
  label: string;
  text: string;
  /** A punch or move of a combination: the guide it leads to. */
  see?: string;
}

export interface GuideLevel {
  level: 'beginner' | 'intermediate' | 'advanced';
  name: string;
  criteria: string;
}

export interface TechniqueGuide {
  id: string;
  group: GuideGroup;
  name: string;
  en: string;
  /** The boxing number by role, when it has one (1 jab, 2 cross ...). */
  numbers: Partial<Record<Role, number>> | null;
  /** Which hand or foot does it, in each stance. */
  sides: ReadonlyArray<{ stance: Stance; text: string }>;
  /** What it is (the table's sentence) and what it is for (the coaching). */
  summary: string;
  intro: string;
  steps: readonly GuideStep[];
  chain: string;
  faults: ReadonlyArray<{ fault: string; fix: string }>;
  drills: ReadonlyArray<{ name: string; how: string }>;
  variants: ReadonlyArray<{ name: string; text: string; see?: string }>;
  progression: readonly GuideLevel[];
  /** How the camera judges it. */
  reliability: { level: Reliability; signal: string; limits: string; constants: readonly string[] };
  /** Combinations it opens (or, for a combination, the techniques it is made of). */
  opens: readonly string[];
  /** What it answers, when the coaching says. */
  answers: string | null;
  /** Whether a punch of it gets a technique score (grading.ts). */
  graded: boolean;
  /** The synthetic athlete's drill that shows it: the figure, the demo and the 3D view. */
  motion: { motion: Motion; from: number; to: number; hand: 'left' | 'right' | null;
    foot: 'left' | 'right' | null; feet: boolean; stance: Stance };
  /** The demo programme to run for it (#/trenink?src=demo&demo=<demo>). */
  demo: string;
}

const HAND = { left: 'levá', right: 'pravá' } as const;
/** The same with a hand as the tool: "levou rukou". */
const WITH = { left: 'levou', right: 'pravou' } as const;
const STANCES: readonly Stance[] = ['orthodox', 'southpaw'];
const STANCE_NAME: Record<Stance, string> = { orthodox: 'Ortodoxní postoj',
  southpaw: 'Postoj southpaw' };
const ROLE_NAME: Record<Role, string> = { lead: 'přední', rear: 'zadní' };

const sideOf = (role: Role, stance: Stance) => (role === 'lead'
  ? leadHand(stance) : leadHand(stance) === 'left' ? 'right' : 'left');

/** The role of a punch: by its numbers, else by the hand its orthodox drill throws it with. */
function rolesOf(t: Technique): Role[] {
  if (t.numbers) return Object.keys(t.numbers) as Role[];
  return [t.figure.hand === 'left' ? 'lead' : 'rear'];
}

/** The technique a combination's step is: a number's first row, or the footwork row itself. */
export function stepTechnique(n: ComboStep): Technique {
  return TECHNIQUES.find((x) => (typeof n === 'string'
    ? x.footwork === n : Object.values(x.numbers ?? {}).includes(n)))!;
}

const roleOfNumber = (t: Technique, n: number): Role =>
  (Object.entries(t.numbers!) as Array<[Role, number]>).find(([, v]) => v === n)![0];

/** A combination's step in words; a punch either hand throws says which: "přední hák". */
export function stepName(n: ComboStep): string {
  const x = stepTechnique(n);
  const role = typeof n === 'number' && Object.keys(x.numbers!).length > 1
    ? `${ROLE_NAME[roleOfNumber(x, n)]} ` : '';
  return `${role}${x.name.toLowerCase()}`;
}

/** What each foot does in each stance, for the moves where it differs. */
const FOOT_SIDES: Partial<Record<FootworkKind, (s: Stance) => string>> = {
  stepForward: (s) => `první jde přední, ${HAND[leadHand(s)]} noha`,
  stepBack: (s) => `první jde zadní, ${HAND[sideOf('rear', s)]} noha`,
  stepLeft: () => 'první jde levá noha, pravá ji následuje',
  stepRight: () => 'první jde pravá noha, levá ji následuje',
  leadPivot: (s) => `osou je přední, ${HAND[leadHand(s)]} noha; ${HAND[sideOf('rear', s)]} opíše `
    + 'oblouk',
  checkHook: (s) => `hák ${WITH[leadHand(s)]} rukou, osou je ${HAND[leadHand(s)]} noha`,
  rearPivot: (s) => `osou je zadní, ${HAND[sideOf('rear', s)]} noha; ${HAND[leadHand(s)]} opíše `
    + 'oblouk',
  switchStance: (s) => `z ${s === 'orthodox' ? 'ortodoxního do southpaw' : 'southpaw do '
    + 'ortodoxního'} postoje`,
};

function sides(t: Technique): TechniqueGuide['sides'] {
  return STANCES.map((stance) => {
    let text: string;
    if (t.group === 'punch') {
      text = rolesOf(t).map((role) => {
        const n = t.numbers?.[role];
        return `${ROLE_NAME[role]} ${WITH[sideOf(role, stance)]} rukou${n ? ` (${n})` : ''}`;
      }).join(', ');
    } else if (t.seq) {
      text = t.seq.map((n) => {
        const x = stepTechnique(n);
        if (typeof n === 'string') return x.name.toLowerCase();
        return `${n} ${HAND[sideOf(roleOfNumber(x, n), stance)]}`;
      }).join(' · ');
    } else if (t.footwork && FOOT_SIDES[t.footwork]) {
      text = FOOT_SIDES[t.footwork]!(stance);
    } else if (t.stance) {
      text = t.stance === stance ? `tvůj postoj: vpředu ${HAND[leadHand(stance)]} noha a ruka`
        : `zrcadlový postoj soupeře: vpředu ${HAND[leadHand(stance)]} noha a ruka`;
    } else if (t.figure.hand) {
      text = `obvykle ${ROLE_NAME.lead} rukou: ${HAND[leadHand(stance)]}`;
    } else {
      text = 'stejně v obou postojích';
    }
    return { stance, text: `${STANCE_NAME[stance]}: ${text}.` };
  });
}

function steps(t: Technique, c: Coaching): GuideStep[] {
  if (t.seq) {
    return t.seq.map((n, i) => ({
      label: `${i + 1}. ${typeof n === 'number' ? `${n}: ` : ''}${stepName(n)}`,
      text: stepTechnique(n).text,
      see: stepTechnique(n).id,
    }));
  }
  const parts = c.steps ?? {};
  return (Object.keys(STEP_PART_NAME) as StepPart[]).filter((p) => parts[p])
    .map((p) => ({ label: STEP_PART_NAME[p], text: parts[p]! }));
}

const grade = (i: number) => `známka ${GRADES[i].grade} (${GRADES[i].name}, aspoň `
  + `${GRADES[i].min} bodů)`;

/** The ladder from first try to habit, tied to what the app measures. */
function progression(t: Technique, graded: boolean): GuideLevel[] {
  const feet = t.group === 'footwork' || t.group === 'pivot';
  const [first, then, last] = graded
    ? [
      `Pomalu, z gardy a zpátky. Aplikace úder pozná a dá mu technické skóre; cíl je ${grade(3)} `
        + 'za kolo.',
      `V plném tempu a v kombinacích: ${grade(2)}, pěst zpátky v gardě do {RETURN_SLOW}.`,
      `${grade(0)}: otočka ramen aspoň {ROTATION_FULL}, rychlost pěsti aspoň {SPEED_FAST} a `
        + 'návrat do {RETURN_FAST}.',
    ]
    : t.seq
      ? [
        'Po jednotlivých úderech, každý dopnutý a vrácený; aplikace pozná každý úder zvlášť.',
        'V jednom pohybu: aplikace kombinaci pojmenuje, když mezery mezi údery nepřesáhnou '
          + '{COMBO_GAP}.',
        `V pohybu a s gardou nahoře, celá kombinace aspoň na ${grade(1).replace('známka', 'známku')
        } za údery.`,
      ]
      : feet
        ? [
          'Pomalu a přehnaně, celé chodidlo v záběru; aplikace pohyb pozná a ukáže ho v řádku '
            + 'techniky.',
          'Za úderem: když pohyb začne do {COMBO_GAP} po posledním úderu, aplikace ho připojí ke '
            + 'kombinaci.',
          'Kdykoli v kole, bez přemýšlení, s gardou nahoře a stejně širokým postojem.',
        ]
        : [
          'Pomalu, s rukama v gardě; aplikace pohyb pozná a ukáže ho v řádku techniky.',
          'Na signál partnera nebo zvuku, a hned s odpovědí do {COMBO_GAP}.',
          'Kdykoli v kole a s kontrou, garda nahoře po celou dobu.',
        ];
  return [
    { level: 'beginner', name: 'Začátečník', criteria: first },
    { level: 'intermediate', name: 'Pokročilý', criteria: then },
    { level: 'advanced', name: 'Mistr', criteria: last },
  ];
}

/** Combinations a technique appears in; a combination's own techniques. */
function opens(t: Technique): string[] {
  if (t.seq) return [...new Set(t.seq.map((n) => stepTechnique(n).id))];
  const mine = (n: ComboStep) => (typeof n === 'string' ? n === t.footwork
    : stepTechnique(n).id === t.id);
  return COMBOS.filter((c) => c.seq.some(mine)).map((c) => c.id);
}

/** The demo that runs a technique's drill: its own one-drill programme (src/demo/synth.ts). */
const demoOf = (t: Technique): string => t.figure.motion;

export function buildGuide(t: Technique, coaching: Record<string, Coaching> = COACHING,
): TechniqueGuide {
  const c = coaching[t.id];
  const graded = t.group === 'punch';
  const drill = DRILLS[t.figure.motion as Drill];
  return {
    id: t.id,
    group: t.group,
    name: t.name,
    en: t.en,
    numbers: t.numbers ?? null,
    sides: sides(t),
    summary: t.text,
    intro: c.intro,
    steps: steps(t, c),
    chain: c.chain,
    faults: c.faults,
    drills: c.drills,
    variants: c.variants ?? [],
    progression: progression(t, graded),
    reliability: { level: t.reliability, signal: t.signal, limits: t.limits,
      constants: t.constants },
    opens: opens(t),
    answers: c.answers ?? null,
    graded,
    motion: { ...t.figure, foot: t.figure.foot ?? null,
      feet: Boolean(drill.feet), stance: drill.stance },
    demo: demoOf(t),
  };
}

/** Every technique's guide, in the table's order: a new row gets one by itself. */
export const TECHNIQUE_GUIDES: readonly TechniqueGuide[] = TECHNIQUES.map((t) => buildGuide(t));

export const guideOf = (id: string): TechniqueGuide | undefined =>
  TECHNIQUE_GUIDES.find((g) => g.id === id);

/** Every text of a guide that may quote a threshold. */
export const guideTexts = (g: TechniqueGuide): string[] => [
  g.intro, g.chain, ...g.steps.map((s) => s.text), ...g.faults.flatMap((f) => [f.fault, f.fix]),
  ...g.drills.map((d) => d.how), ...g.variants.map((v) => v.text),
  ...g.progression.map((p) => p.criteria), ...(g.answers ? [g.answers] : []),
];

/**
 * Why the technique guides do not match the table: a row without coaching, coaching of no row,
 * a variant leading nowhere, a quoted or listed constant that is no threshold.
 */
export function validateTechniqueGuides(
  coaching: Record<string, Coaching> = COACHING, thresholds: object = THRESHOLDS,
): string[] {
  const errors: string[] = [];
  const ids = new Set(TECHNIQUES.map((t) => t.id));
  for (const t of TECHNIQUES) if (!coaching[t.id]) errors.push(`no coaching for ${t.id}`);
  for (const id of Object.keys(coaching)) if (!ids.has(id)) errors.push(`coaching of ${id}`);
  const guides = TECHNIQUES.filter((t) => coaching[t.id]).map((t) => buildGuide(t, coaching));
  for (const g of guides) {
    for (const v of g.variants) {
      if (v.see && !ids.has(v.see)) errors.push(`${g.id}: variant leads to ${v.see}`);
    }
    for (const n of guideTexts(g).flatMap(quoted)) {
      if (!(n in thresholds)) errors.push(`${g.id}: unknown threshold ${n}`);
    }
    for (const n of g.reliability.constants) {
      if (!(n in thresholds)) errors.push(`${g.id}: constant ${n} is no threshold`);
    }
  }
  return errors;
}
