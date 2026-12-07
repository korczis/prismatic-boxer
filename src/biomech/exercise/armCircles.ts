import {
  armSamples, bodyAxes, CIRCLE_REST, type ArmSample, type Plane,
} from '../../analysis/armCircles';
import { LM, type PoseFrame } from '../../vision/types';
import { MARK_VISIBILITY, seen, type ExerciseOverlay, type Mark } from './marks';

const ARMS = [
  ['left', [LM.lShoulder, LM.lElbow, LM.lWrist]],
  ['right', [LM.rShoulder, LM.rElbow, LM.rWrist]],
] as const;
/**
 * The arrow's length (metres at the body) when the hand moves across the picture. Not a share of
 * the arm on the screen: an arm pointing at the camera has next to none.
 */
const ARROW_M = 0.25;
/** Shorter than this (drawing units) the hand moves along the camera's axis: no arrow. */
const ARROW_MIN = 14;

/**
 * Where a circling hand is heading on the screen: the tangent of its circle in the body's plane,
 * as the camera sees it (x right, y down). Its length is 1 across the picture and 0 straight
 * towards or away from the camera.
 */
export function heading(f: PoseFrame, arm: ArmSample, plane: Plane, speed: number,
  mirror: boolean): { x: number; y: number } {
  const { fwd, right } = bodyAxes(f);
  // The way the angle opens from straight down: forward, or out to the arm's own side.
  const out = plane === 'sagittal' ? fwd.x : (arm.side === 'left' ? -1 : 1) * right.x;
  const turn = Math.sign(speed);
  const { theta } = arm[plane];
  return { x: turn * Math.cos(theta) * out * (mirror ? -1 : 1), y: -turn * Math.sin(theta) };
}

/**
 * Arm circles: around each shoulder the smallest circle the analyser accepts (CIRCLE_RADIUS of
 * the arm's length, dashed) and the wrist's own reach; the wrist's reach turns orange inside
 * it. An arrow from each wrist says where the hand is heading.
 */
export const armCirclesOverlay: ExerciseOverlay = {
  exercise: 'armCircles',
  help: 'Točení rukama: kolem ramene nejmenší kruh, který analyzátor uzná (čárkovaně), a skutečný '
    + 'dosah zápěstí; oranžová, když je kruh malý. Šipka od zápěstí ukazuje, kam ruka právě míří.',
  marks(i) {
    // The analyser's own thresholds: a laboratory may have tuned them.
    const { CIRCLE_RADIUS, CIRCLING_SPEED } = i.coach.armCircles.tuning;
    const s = i.coach.armCircles.snapshot();
    const out: Mark[] = [];
    const { x, y } = i.pose;
    const samples = s.direction ? armSamples(i.frame) : [];
    for (const [side, [sh, el, wr]] of ARMS) {
      if (seen(i, [sh, el, wr]) < MARK_VISIBILITY) continue;
      const arm = Math.hypot(x[sh] - x[el], y[sh] - y[el]) + Math.hypot(x[el] - x[wr],
        y[el] - y[wr]);
      const reach = Math.hypot(x[wr] - x[sh], y[wr] - y[sh]);
      const target = CIRCLE_RADIUS * arm;
      const small = reach < target;
      out.push({ kind: 'circle', x: x[sh], y: y[sh], r: target, tone: 'muted', dash: true });
      out.push({ kind: 'circle', x: x[sh], y: y[sh], r: reach, tone: small ? 'warn' : 'ok' });
      const sample = samples.find((a) => a.side === side);
      if (!sample) continue;
      const to = heading(i.frame, sample, s.plane, s.speed, i.mirror);
      const len = ARROW_M * i.ppm;
      if (len * Math.hypot(to.x, to.y) < ARROW_MIN * i.s) continue;
      out.push({ kind: 'line', x1: x[wr], y1: y[wr], x2: x[wr] + len * to.x,
        y2: y[wr] + len * to.y, tone: 'info', arrow: true });
    }
    const turning = Math.abs(s.speed) >= CIRCLING_SPEED;
    const dir = s.direction === 'forward' ? 'dopředu' : s.direction === 'backward' ? 'dozadu'
      : 'stojí';
    out.push({
      kind: 'gauge', title: 'Rychlost', value: Math.abs(s.speed), unit: 'rad/s', min: 0,
      max: 12,
      zones: [
        { from: 0, to: CIRCLE_REST, tone: 'muted' },
        { from: CIRCLING_SPEED, to: 12, tone: 'ok' },
      ],
      ticks: [
        { at: CIRCLE_REST, name: 'CIRCLE_REST' }, { at: CIRCLING_SPEED, name: 'CIRCLING_SPEED' },
      ],
      status: `${i.count} · ${dir}${s.rpm ? ` · ${s.rpm}/min` : ''}`,
      tone: turning ? 'ok' : 'muted',
    });
    return out;
  },
};
