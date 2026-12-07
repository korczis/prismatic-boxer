import { CIRCLE_REST } from '../../analysis/armCircles';
import { LM } from '../../vision/types';
import { MARK_VISIBILITY, seen, type ExerciseOverlay, type Mark } from './marks';

const ARMS = [
  [LM.lShoulder, LM.lElbow, LM.lWrist],
  [LM.rShoulder, LM.rElbow, LM.rWrist],
] as const;
/** The top of the arrow's sweep, as a share of a turn: enough to read, not a full ring. */
const SWEEP = 0.7 * Math.PI;

/**
 * Arm circles: around each shoulder the smallest circle the analyser accepts (CIRCLE_RADIUS of
 * the arm's length, dashed) and the wrist's own reach; the wrist's reach turns orange inside
 * it. An arrow round the shoulder says which way the arms turn.
 */
export const armCirclesOverlay: ExerciseOverlay = {
  exercise: 'armCircles',
  help: 'Točení rukama: kolem ramene nejmenší kruh, který analyzátor uzná (čárkovaně), a skutečný '
    + 'dosah zápěstí; oranžová, když je kruh malý. Šipka ukazuje směr točení.',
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
      if (s.direction) {
        const a = Math.atan2(y[wr] - y[sh], x[wr] - x[sh]);
        // The arrow trails the wrist, pointing the way it travels on the screen.
        const sign = s.speed >= 0 ? 1 : -1;
        out.push({ kind: 'arc', x: x[sh], y: y[sh], r: reach + 10 * i.s,
          from: sign > 0 ? a - SWEEP : a, to: sign > 0 ? a : a + SWEEP,
          tone: 'info', arrow: true });
      }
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
      status: `${s.forward + s.backward} · ${dir}${s.rpm ? ` · ${s.rpm}/min` : ''}`,
      tone: turning ? 'ok' : 'muted',
    });
    return out;
  },
};
