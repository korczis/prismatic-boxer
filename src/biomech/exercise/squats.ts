import { LM } from '../../vision/types';
import {
  betterSide, depthTone, jointArc, PHASE, statusOf, type ExerciseOverlay, type Mark,
} from './marks';

const LEG_L = [LM.lHip, LM.lKnee, LM.lAnkle];
const LEG_R = [LM.rHip, LM.rKnee, LM.rAnkle];

/**
 * Squats: the knee angle of the better-seen leg as an arc at the knee, in the zone the analyser
 * puts it, and the depth line: a level line through the knee the hip has to reach, green once
 * the knee closes to SQUAT_DOWN.
 */
export const squatsOverlay: ExerciseOverlay = {
  exercise: 'squats',
  help: 'Dřepy: oblouk úhlu kolena v pásmu, kam ho analyzátor řadí, a vodorovná čára hloubky '
    + 'kolenem, kam má dojít bok; zelená, když koleno dosáhne hloubky.',
  marks(i) {
    // The analyser's own thresholds: a laboratory may have tuned them.
    const { SQUAT_DOWN, SQUAT_SHALLOW, SQUAT_UP } = i.coach.squats.tuning;
    const s = i.coach.squats.snapshot();
    const out: Mark[] = [];
    const tone = depthTone(s.kneeAngle, SQUAT_DOWN, SQUAT_SHALLOW);
    const leg = betterSide(i, LEG_L, LEG_R);
    if (leg) {
      const [h, k] = leg;
      const { x, y } = i.pose;
      const thigh = Math.hypot(x[h] - x[k], y[h] - y[k]);
      out.push({ kind: 'line', x1: x[k] - thigh, y1: y[k], x2: x[k] + thigh, y2: y[k],
        tone: s.kneeAngle !== null && s.kneeAngle <= SQUAT_DOWN ? 'ok' : 'muted', dash: true });
      out.push({ kind: 'dot', x: x[h], y: y[h], tone });
      out.push(jointArc(i, leg, 26 * i.s, tone));
      if (s.kneeAngle !== null) {
        out.push({ kind: 'label', x: x[k], y: y[k] + 30 * i.s, text: `${Math.round(s.kneeAngle)}°`,
          tone });
      }
    }
    out.push({
      kind: 'gauge', title: 'Koleno', value: s.kneeAngle, unit: '°', min: 60, max: 180,
      zones: [
        { from: 60, to: SQUAT_DOWN, tone: 'ok' },
        { from: SQUAT_DOWN, to: SQUAT_SHALLOW, tone: 'warn' },
        { from: SQUAT_UP, to: 180, tone: 'info' },
      ],
      ticks: [
        { at: SQUAT_DOWN, name: 'SQUAT_DOWN' }, { at: SQUAT_SHALLOW, name: 'SQUAT_SHALLOW' },
        { at: SQUAT_UP, name: 'SQUAT_UP' },
      ],
      status: leg ? statusOf(i, PHASE[s.phase]) : 'nohy nejsou vidět', tone,
    });
    return out;
  },
};
