import { CIRCLING_SPEED, PLANE_REACH } from '../analysis/armCircles';
import { at, MAX_GAP_MS, OUT, PUNCH_ON, S, SEEN } from '../kernel/biomech';
import type { Exercise, PoseFrame } from '../vision/types';

/** What the "why nothing is counted" hint reads: the frame, the kernel, the analysers. */
export interface Evidence {
  frame: PoseFrame | null;
  out: ArrayLike<number>;
  /** The analysers' state: present(), the circling speed and the arms' reach. */
  state: { present: number; circling: number; reach: number };
  /** The exercise the coach recognised, if any: then nothing needs explaining. */
  detected: Exercise | null;
  /** The kernel counted a tracking jump in the last second. */
  jumpy: boolean;
  /** Time since the source's previous frame arrived (ms, the page's clock), pose or not; 0 for
   *  the first. */
  gapMs: number;
}

/**
 * The slowest frame rate (poses per second) the motion is measured at: a longer pause than
 * MAX_GAP_MS between two frames restarts the kernel's derivatives, so the body reads as still,
 * and arms circling at 1 Hz turn half a circle between two frames at 2 fps, which has no
 * direction (tests/unit/low-frame-rate.test.ts).
 */
export const MIN_FPS = Math.round(1000 / MAX_GAP_MS);

export interface Diagnosis {
  id: string;
  /** Czech, shown under the camera. */
  text: string;
  /** English, for the docs. */
  why: string;
  holds(e: Evidence): boolean;
}

const wristConfidence = (o: ArrayLike<number>) => Math.max(o[OUT.VIS + 15], o[OUT.VIS + 16]);
const plank = (o: ArrayLike<number>) => o[at(S.PLANK)] === 1;
const fastest = (o: ArrayLike<number>) =>
  Math.max(o[at(S.WRIST_SPEED_L)], o[at(S.WRIST_SPEED_L + 1)]);

/**
 * Why nothing is being counted, in order: the first that holds is shown. Each reads the
 * analysers' own state or the kernel's, with the analysers' own thresholds, so the hint says
 * what the counting code sees.
 */
export const DIAGNOSES: readonly Diagnosis[] = [
  {
    id: 'nobody',
    text: 'Nikoho nevidím. Postav se celý do záběru.',
    why: 'the pose model found nobody in the frame',
    holds: (e) => e.frame === null,
  },
  {
    id: 'hidden',
    text: 'Ramena nevidím dost jistě. Ustup dál a rozsviť, ať je vidět trup.',
    why: 'present() fails: neither shoulder has visibility 0.5',
    holds: (e) => e.state.present === 0,
  },
  {
    id: 'fewFrames',
    text: `Zařízení stíhá méně než ${MIN_FPS} snímky za sekundu, a tak pohyb mezi snímky `
      + 'nezměřím: rychlé kroužení nebo úder se mezi nimi ztratí. Zavři ostatní karty a aplikace, '
      + 'nech zařízení vychladnout, nebo cvič pomaleji.',
    why: `poses arrive more than MAX_GAP_MS (${MAX_GAP_MS} ms) apart, under ${MIN_FPS} per second: `
      + 'the kernel restarts on every frame and fast motion aliases between frames',
    holds: (e) => e.gapMs > MAX_GAP_MS,
  },
  {
    id: 'wristsUnsure',
    text: 'Zápěstí vidím nejistě, kamera je jen odhaduje. Dej ruce do záběru a přidej světlo.',
    why: `both wrists' confidence is below ${SEEN}: their positions are guesses`,
    holds: (e) => wristConfidence(e.out) < SEEN,
  },
  {
    id: 'jumpy',
    text: 'Body kostry přeskakují: detekce je nestabilní. Pomůže světlo a klidné pozadí.',
    why: 'the kernel saw tracking jumps in the last second',
    holds: (e) => e.jumpy,
  },
  {
    id: 'smallReach',
    text: 'Ruce jsou u těla. Kruh se čte, až zápěstí odejdou od ramene.',
    why: `no arm reaches ${PLANE_REACH} of its length out in either circling plane`,
    holds: (e) => !plank(e.out) && Math.abs(e.state.circling) > 0.5 && e.state.reach < PLANE_REACH,
  },
  {
    id: 'slowCircles',
    text: `Kroužíš pomalu. Kruh se počítá od ${CIRCLING_SPEED} rad/s.`,
    why: `the arm-circle speed is under CIRCLING_SPEED (${CIRCLING_SPEED} rad/s)`,
    holds: (e) => !plank(e.out) && Math.abs(e.state.circling) > 0.5
      && Math.abs(e.state.circling) < CIRCLING_SPEED,
  },
  {
    id: 'slowPunch',
    text: `Úder se počítá od ${PUNCH_ON} m/s. Vystřel ruku rychleji.`,
    why: `the wrists move, but slower than PUNCH_ON (${PUNCH_ON} m/s)`,
    holds: (e) => !plank(e.out) && fastest(e.out) > 1 && fastest(e.out) < PUNCH_ON,
  },
  {
    id: 'still',
    text: 'Stojíš v klidu. Začni cvičit: kliky, kroužení nebo box.',
    why: 'the body is still (whole-body kinetic energy under 0.5 J)',
    holds: (e) => e.out[at(S.KE_TOTAL)] < 0.5,
  },
];

/** The first diagnosis that holds, or null when the coach is counting. */
export function diagnose(e: Evidence): Diagnosis | null {
  if (e.detected) return null;
  return DIAGNOSES.find((d) => d.holds(e)) ?? null;
}

/** A hint changes only after the new reason has held this long (ms): no flicker. */
export const HINT_HOLD_MS = 800;

/** Keeps the shown hint steady: a new reason replaces it only after holding HINT_HOLD_MS. */
export class Hint {
  shown: Diagnosis | null = null;
  private pending: Diagnosis | null = null;
  private since = 0;

  /** Feeds a diagnosis at time t (ms); returns true when the shown hint changed. */
  update(d: Diagnosis | null, t: number): boolean {
    if (d?.id === this.shown?.id) {
      this.pending = null;
      return false;
    }
    if (d?.id !== this.pending?.id) {
      this.pending = d;
      this.since = t;
      return false;
    }
    if (t - this.since < HINT_HOLD_MS) return false;
    this.shown = d;
    this.pending = null;
    return true;
  }
}
