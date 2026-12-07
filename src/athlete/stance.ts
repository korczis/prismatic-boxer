// Where the athlete stands, and how the feet change it. A foot move depends on every one before
// it (a second pivot turns back, a switch of stance changes which hand jabs), so the stance is
// carried from node to node once, at compile time (engine.ts): every compiled node knows the
// stance it starts from, and a sample evaluates at most the one foot move it falls in.
import { bump, RAD, type SideSign } from './skeleton';

/** A foot on the floor, from the point under the hips (m), and the way its toes point
 *  (degrees). */
export interface Foot {
  readonly x: number;
  readonly z: number;
  readonly h: number;
}

/** The hips' place in the room (m: x to the athlete's left, z away from the camera), the body's
 *  turn about the vertical (degrees), how much the left side leads (1 orthodox, 0 southpaw,
 *  between them mid-way through a switch) and the feet. */
export interface Stand {
  readonly x: number;
  readonly z: number;
  readonly turn: number;
  readonly left: number;
  readonly feet: Readonly<Record<SideSign, Foot>>;
}

/** One step: how far it moves the body (m), how far it turns it (degrees), and whether both
 *  feet go at once. */
export interface Step {
  readonly dx: number;
  readonly dz: number;
  readonly turn?: number;
  readonly together?: boolean;
}

/** A pivot's turn (degrees), and how far ahead of the ankle (m) the ball of the planted foot
 *  is: a pivot turns on the ball, so the heel and the ankle of that foot swing round too. */
const PIVOT_DEG = 45;
const PIVOT_BALL = 0.1;
/** How far a pendulum step reaches and how far each foot travels in a switch (m). */
const PENDULUM_REACH = 0.25;
const SWITCH_DEPTH = 0.24;

/** The boxing stance a scenario starts in, the lead foot nearer the camera. */
export const standing = (lead: SideSign): Stand => ({ x: 0, z: 0, turn: 0, left: lead > 0 ? 1 : 0,
  feet: { 1: { x: 0.1, z: -lead * 0.12, h: 0 }, [-1]: { x: -0.1, z: lead * 0.12, h: 0 } } as
    Stand['feet'] });

/** The side that leads now. */
export const leadOf = (st: Stand): SideSign => (st.left >= 0.5 ? 1 : -1);

const smooth = (p: number): number => {
  const q = Math.min(1, Math.max(0, p));
  return q * q * (3 - 2 * q);
};

/** (x, z) turned about the vertical by `deg`, the way the shoulders turn into a left punch. */
export function spin(x: number, z: number, deg: number): { x: number; z: number } {
  const a = deg * RAD;
  return { x: x * Math.cos(a) + z * Math.sin(a), z: -x * Math.sin(a) + z * Math.cos(a) };
}

const both = (st: Stand, f: (foot: Foot, side: SideSign) => Foot): Stand['feet'] =>
  ({ 1: f(st.feet[1], 1), [-1]: f(st.feet[-1], -1) }) as Stand['feet'];

/** The foot a step moves first, the one nearer the way it goes: forward the lead foot, back the
 *  rear one. */
export const firstFoot = (s: Step, lead: SideSign): SideSign => (s.dx !== 0
  ? (s.dx > 0 ? 1 : -1) : s.dz < 0 ? lead : (-lead as SideSign));

/** `p` (0..1) of the way through a step: the first foot goes, the other follows, the hips
 *  between them. */
export function stepped(st: Stand, s: Step, p: number): Stand {
  const first = firstFoot(s, leadOf(st));
  const turn = s.turn ?? 0;
  const k = smooth(p);
  return { ...st, x: st.x + s.dx * k, z: st.z + s.dz * k, turn: st.turn + turn * k,
    feet: both(st, (f, side) => {
      const q = s.together ? k : smooth(side === first ? p / 0.5 : (p - 0.5) / 0.5);
      const o = spin(f.x, f.z, turn);
      return { x: f.x + q * (s.dx + o.x - f.x) - s.dx * k,
        z: f.z + q * (s.dz + o.z - f.z) - s.dz * k, h: f.h + q * turn };
    }) };
}

/** `p` of the way through a pendulum step: the whole body in towards the camera and back. */
export const swung = (st: Stand, p: number): Stand =>
  ({ ...st, z: p >= 1 ? st.z : st.z - bump(p) * PENDULUM_REACH });

/** `p` of the way through a switch of stance: the lead foot draws back as the rear foot comes
 *  through, and the hands change over. */
export function switched(st: Stand, p: number): Stand {
  const lead = leadOf(st);
  return { ...st, left: st.left + ((lead > 0 ? 0 : 1) - st.left) * smooth(p),
    feet: both(st, (f, side) => ({ ...f, z: side === lead ? f.z + SWITCH_DEPTH * smooth(p / 0.6)
      : f.z - SWITCH_DEPTH * smooth((p - 0.4) / 0.6) })) };
}

/** `p` of the way through a pivot on the `planted` foot: off the line, or back onto it when the
 *  body is turned already. */
export function pivoted(st: Stand, planted: SideSign, p: number): Stand {
  const target = Math.abs(st.turn) < 1 ? leadOf(st) * PIVOT_DEG : -st.turn;
  const a = target * smooth(p);
  const foot = st.feet[planted];
  const ball = spin(0, -PIVOT_BALL, foot.h);
  const c = { x: foot.x + ball.x, z: foot.z + ball.z };
  // The hips go round the ball, and the feet turn with the hips.
  const hips = spin(-c.x, -c.z, a);
  return { ...st, x: st.x + c.x + hips.x, z: st.z + c.z + hips.z, turn: st.turn + a,
    feet: both(st, (f) => ({ ...spin(f.x, f.z, a), h: f.h + a })) };
}
