import { CIRCLE_REST } from '../../analysis/armCircles';
import { LM } from '../../vision/types';
import { MARK_VISIBILITY, seen, statusOf, type ExerciseOverlay, type Mark } from './marks';

const ARMS = [
  [LM.lShoulder, LM.lElbow, LM.lWrist],
  [LM.rShoulder, LM.rElbow, LM.rWrist],
] as const;

/**
 * Arm circles: around each shoulder the smallest circle the analyser accepts (CIRCLE_RADIUS of
 * the arm's length, dashed) and the wrist's own reach; the wrist's reach turns orange inside
 * it. The gauge names the direction of the turn; the HUD's velocity arrows, measured per wrist,
 * show where each hand is heading.
 */
export const armCirclesOverlay: ExerciseOverlay = {
  exercise: 'armCircles',
  help: 'Točení rukama: kolem ramene nejmenší kruh, který analyzátor uzná (čárkovaně), a skutečný '
    + 'dosah zápěstí; oranžová, když je kruh malý. Směr točení píše měřítko nahoře.',
  marks(i) {
    // The analyser's own thresholds: a laboratory may have tuned them.
    const { CIRCLE_RADIUS, CIRCLING_SPEED } = i.coach.armCircles.tuning;
    const s = i.coach.armCircles.snapshot();
    const out: Mark[] = [];
    const { x, y } = i.pose;
    for (const [sh, el, wr] of ARMS) {
      if (seen(i, [sh, el, wr]) < MARK_VISIBILITY) continue;
      const arm = Math.hypot(x[sh] - x[el], y[sh] - y[el]) + Math.hypot(x[el] - x[wr],
        y[el] - y[wr]);
      const reach = Math.hypot(x[wr] - x[sh], y[wr] - y[sh]);
      const target = CIRCLE_RADIUS * arm;
      const small = reach < target;
      out.push({ kind: 'circle', x: x[sh], y: y[sh], r: target, tone: 'muted', dash: true });
      out.push({ kind: 'circle', x: x[sh], y: y[sh], r: reach, tone: small ? 'warn' : 'ok' });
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
      status: statusOf(i, dir, s.rpm ? `${s.rpm}/min` : ''),
      tone: turning ? 'ok' : 'muted',
    });
    return out;
  },
};
