import type { Side } from '../analysis/body';
import {
  COMBOS, STANCE_DEFAULT, TECHNIQUES, type PunchKind, type Role, type Stance,
} from '../analysis/techniques';
import { LM, type PoseFrame } from '../vision/types';

/**
 * AR pads: virtual focus mitts held where the athlete's own body says a punch lands. A pad is
 * placed in the picture relative to the shoulders (their midpoint and their width), so it follows
 * the person and scales with their distance from the camera. The offsets are where the demo
 * athlete's fist lands on each punch, measured from its landmarks (tests/unit/ar.test.ts).
 */
export type PadKind = 'jab' | 'cross' | 'hook' | 'uppercut';

export interface PadSpec {
  /** The glossary entry of the pad's punch (TECHNIQUES id). */
  technique: string;
  /** Boxing number, from TECHNIQUES: 1 jab, 2 cross, 3 lead hook, 6 rear uppercut. */
  number: number;
  role: Role;
  /** The punch kinds of the shadowbox analyser that land on this pad: the technique's own
   *  kind, and for the cross also an overhand (a rear straight thrown over the top). */
  accepts: readonly PunchKind[];
  /** Straight pads judge the fist's speed towards the camera, swing pads its whole speed. */
  speed: 'forward' | 'swing';
  /** Centre in shoulder widths from the shoulders' midpoint: x towards the lead side, y down. */
  x: number;
  y: number;
}

/**
 * The one hand-measured part of a pad: its role, how its speed is read, and where the demo
 * athlete's fist lands (shoulder widths; measured in tests/unit/ar.test.ts). Its number and the
 * punch it takes come from TECHNIQUES (src/analysis/techniques.ts).
 */
const PLACE: Record<PadKind, { role: Role; speed: PadSpec['speed']; x: number; y: number;
  also?: readonly PunchKind[] }> = {
  jab: { role: 'lead', speed: 'forward', x: 0.31, y: 0.02 },
  cross: { role: 'rear', speed: 'forward', x: -0.38, y: 0.02, also: ['overhand'] },
  hook: { role: 'lead', speed: 'swing', x: 0.1, y: -0.02 },
  uppercut: { role: 'rear', speed: 'swing', x: -0.29, y: -0.55 },
};

export const PADS = Object.fromEntries((Object.keys(PLACE) as PadKind[]).map((k) => {
  const t = TECHNIQUES.find((x) => x.id === k)!;
  const { also = [], ...place } = PLACE[k];
  return [k, { technique: t.id, number: t.numbers![place.role]!, accepts: [t.kind!, ...also],
    ...place }];
})) as unknown as Record<PadKind, PadSpec>;

export const PAD_KINDS = Object.keys(PADS) as PadKind[];

export type Level = 'easy' | 'normal' | 'hard';

/**
 * What a difficulty asks: the pad's radius (shoulder widths), how long it is held up (ms), and
 * the speed (m/s) the fist must arrive with. HIT_SPEED of the hardest level is twice the speed
 * below which the shadowbox analyser calls a hand at home (HOME_SPEED, 1 m/s).
 */
export const LEVELS: Record<Level, { radius: number; ttl: number; speed: number }> = {
  easy: { radius: 0.45, ttl: 2000, speed: 1 },
  normal: { radius: 0.33, ttl: 1400, speed: 1.5 },
  hard: { radius: 0.24, ttl: 1000, speed: 2 },
};

/** The drill a person sets up; every field lives in the page's address. */
export interface DrillConfig {
  level: Level;
  /** Beats per minute: one pad per beat inside a combination. */
  tempo: number;
  /** Pads per combination. */
  combo: number;
  /** Combinations in the drill. */
  rounds: number;
  seed: number;
}

export const DEFAULT_CONFIG: DrillConfig = { level: 'normal', tempo: 90, combo: 2, rounds: 6,
  seed: 1 };
export const LIMITS = { tempo: [40, 180], combo: [1, 4], rounds: [2, 20] } as const;
/** Beats of rest between two combinations. */
export const REST_BEATS = 2;
/** The athlete gets this long in guard before the first pad (ms). */
export const LEAD_IN = 2000;

const clampInt = (v: string | null, [lo, hi]: readonly [number, number], d: number) => {
  const n = Math.round(Number(v));
  return v === null || !Number.isFinite(n) ? d : Math.min(hi, Math.max(lo, n));
};

/** The drill named in an address (`?level=&tempo=&combo=&rounds=&seed=`), within its limits. */
export function parseConfig(p: URLSearchParams): DrillConfig {
  const level = p.get('level');
  return {
    level: level === 'easy' || level === 'hard' ? level : 'normal',
    tempo: clampInt(p.get('tempo'), LIMITS.tempo, DEFAULT_CONFIG.tempo),
    combo: clampInt(p.get('combo'), LIMITS.combo, DEFAULT_CONFIG.combo),
    rounds: clampInt(p.get('rounds'), LIMITS.rounds, DEFAULT_CONFIG.rounds),
    seed: clampInt(p.get('seed'), [1, 1e6], DEFAULT_CONFIG.seed),
  };
}

/** The pad that takes a boxing number, if any. */
export const padOfNumber = (n: number): PadKind | undefined =>
  PAD_KINDS.find((k) => PADS[k].number === n);

/**
 * The combinations a drill of n pads draws from, derived from the analyser's COMBOS: each known
 * combination cut to n, or carried on with the pads it does not yet end on, in number order
 * (1-2 becomes 1-2-3-6 for four pads). One pad: every pad alone. The first is the classic one.
 */
export function patternsFor(n: number): PadKind[][] {
  if (n <= 1) return PAD_KINDS.map((k) => [k]);
  const byNumber = [...PAD_KINDS].sort((a, b) => PADS[a].number - PADS[b].number);
  const out = new Map<string, PadKind[]>();
  for (const c of COMBOS) {
    // Up to the first step no pad takes: footwork, or a punch without a pad.
    const seq: PadKind[] = [];
    for (const step of c.seq) {
      const k = typeof step === 'number' ? padOfNumber(step) : undefined;
      if (!k) break;
      seq.push(k);
    }
    const last = seq.length ? PADS[seq.at(-1)!].number : Infinity;
    const more = byNumber.filter((k) => PADS[k].number > last);
    const p = [...seq, ...more].slice(0, n);
    if (p.length === n) out.set(p.join(), p);
  }
  return [...out.values()];
}

/** One pad of the drill: when it goes up (ms after the drill starts) and which. */
export interface PlannedPad {
  index: number;
  combo: number;
  kind: PadKind;
  at: number;
}

/** A small seeded generator (mulberry32): the same seed, the same drill. */
export function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The drill's pads in order: combinations on the beat, REST_BEATS between them. */
export function drillPlan(c: DrillConfig): PlannedPad[] {
  const beat = 60000 / c.tempo;
  const rnd = random(c.seed);
  const options = patternsFor(c.combo);
  const out: PlannedPad[] = [];
  let at = 0;
  for (let combo = 0; combo < c.rounds; combo++) {
    const pattern = combo === 0 ? options[0] : options[Math.floor(rnd() * options.length)];
    for (const kind of pattern) {
      out.push({ index: out.length, combo, kind, at: Math.round(at) });
      at += beat;
    }
    at += REST_BEATS * beat;
  }
  return out;
}

/** How long the drill lasts from its start: the last pad is up for its whole time. */
export const drillLength = (plan: PlannedPad[], level: Level): number =>
  (plan.at(-1)?.at ?? 0) + LEVELS[level].ttl;

/** Where the body is in the picture: the frame pads are placed in, in image coordinates. */
export interface Anchor {
  x: number;
  y: number;
  /** One shoulder width in the picture. */
  unit: number;
  /** +1 when the lead shoulder lies towards image x, -1 the other way. */
  lead: 1 | -1;
}

/** Pads follow the body this much per frame: a punch's shoulder turn does not shake them. */
export const ANCHOR_SMOOTH = 0.15;
/** A side-on body has narrow shoulders; the unit never falls under this share of the head's
 *  height above the shoulder line, times 1.5. */
const HEAD_UNITS = 1.5;

/** The body frame of one pose, or null when the shoulders are not seen. */
export function anchorOf(f: PoseFrame | null, stance: Stance | null): Anchor | null {
  if (!f) return null;
  const i = f.image;
  const l = i[LM.lShoulder];
  const r = i[LM.rShoulder];
  if (Math.min(l.visibility ?? 1, r.visibility ?? 1) < 0.5) return null;
  const x = (l.x + r.x) / 2;
  const y = (l.y + r.y) / 2;
  const unit = Math.max(Math.hypot(l.x - r.x, l.y - r.y), (y - i[LM.nose].y) * HEAD_UNITS);
  // The lead shoulder is the left one in the orthodox stance, the right one in southpaw.
  const leadIsLeft = (stance ?? STANCE_DEFAULT) === 'orthodox';
  const lead = (leadIsLeft ? l.x >= r.x : r.x > l.x) ? 1 : -1;
  return { x, y, unit, lead };
}

/** Moves an anchor towards a new reading; the side of the lead follows at once. */
export function follow(prev: Anchor | null, next: Anchor): Anchor {
  if (!prev) return next;
  const k = ANCHOR_SMOOTH;
  return {
    x: prev.x + (next.x - prev.x) * k,
    y: prev.y + (next.y - prev.y) * k,
    unit: prev.unit + (next.unit - prev.unit) * k,
    lead: next.lead,
  };
}

/** A pad's centre and radius in image coordinates. */
export function placePad(a: Anchor, kind: PadKind, level: Level): { x: number; y: number;
  r: number } {
  const p = PADS[kind];
  return { x: a.x + a.lead * p.x * a.unit, y: a.y + p.y * a.unit,
    r: LEVELS[level].radius * a.unit };
}

/** The hand that throws a pad's punch, in a stance. */
export function handOf(kind: PadKind, stance: Stance | null): Side {
  const leadIsLeft = (stance ?? STANCE_DEFAULT) === 'orthodox';
  return (PADS[kind].role === 'lead') === leadIsLeft ? 'left' : 'right';
}

/** The Czech name of a pad's punch, as the glossary names it. */
export const padName = (k: PadKind): string =>
  TECHNIQUES.find((t) => t.id === PADS[k].technique)!.name;

/**
 * The pads and the levels as the Markdown tables of docs/ar.md: the page quotes them and a test
 * refuses a page whose tables no longer match these constants.
 */
export function docTables(): string {
  const levels = (Object.keys(LEVELS) as Level[]).map((l) => `| \`${l}\` | ${LEVELS[l].radius} `
    + `| ${LEVELS[l].ttl} | ${LEVELS[l].speed} |`);
  const pads = PAD_KINDS.map((k) => {
    const p = PADS[k];
    return `| ${p.number} | \`${k}\` | ${p.role} | ${p.accepts.map((a) => `\`${a}\``).join(', ')} `
      + `| ${p.speed} | ${p.x}, ${p.y} |`;
  });
  return [
    '| Level | Pad radius (shoulder widths) | Pad up (ms) | Fist speed (m/s) |',
    '| --- | --- | --- | --- |',
    ...levels,
    '',
    '| No. | Pad | Hand | Punch kinds it takes | Speed read | Centre (x, y) |',
    '| --- | --- | --- | --- | --- | --- |',
    ...pads,
  ].join('\n');
}
