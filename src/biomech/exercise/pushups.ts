import { LM } from '../../vision/types';
import {
  betterSide, depthTone, jointArc, PHASE, statusOf, type ExerciseOverlay, type Mark,
} from './marks';

const ARM_L = [LM.lShoulder, LM.lElbow, LM.lWrist];
const ARM_R = [LM.rShoulder, LM.rElbow, LM.rWrist];
const LINE_L = [LM.lShoulder, LM.lHip, LM.lAnkle];
const LINE_R = [LM.rShoulder, LM.rHip, LM.rAnkle];

/**
 * Push-ups: the elbow angle of the better-seen arm as an arc at the elbow, in the zone the
 * analyser puts it (deep, shallow, locked out), and the shoulder-ankle line with the hip on it,
 * red when the body line breaks below PUSHUP_LINE.
 */
export const pushupsOverlay: ExerciseOverlay = {
  exercise: 'pushups',
  help: 'Kliky: oblouk úhlu lokte v pásmu, kam ho analyzátor řadí (hluboko, mělce, propnuto), a '
    + 'linie ramena–kotníky s bokem; červená, když se tělo prolomí.',
  marks(i) {
    // The analyser's own thresholds: a laboratory may have tuned them.
    const { PUSHUP_DOWN, PUSHUP_LINE, PUSHUP_SHALLOW, PUSHUP_UP } = i.coach.pushups.tuning;
    const s = i.coach.pushups.snapshot();
    const out: Mark[] = [];
    const tone = depthTone(s.elbowAngle, PUSHUP_DOWN, PUSHUP_SHALLOW);
    const arm = betterSide(i, ARM_L, ARM_R);
    if (arm) {
      out.push(jointArc(i, arm, 26 * i.s, tone));
      if (s.elbowAngle !== null) {
        out.push({ kind: 'label', x: i.pose.x[arm[1]], y: i.pose.y[arm[1]] - 34 * i.s,
          text: `${Math.round(s.elbowAngle)}°`, tone });
      }
    }
    const line = betterSide(i, LINE_L, LINE_R);
    if (line) {
      const broken = s.bodyLine !== null && s.bodyLine < PUSHUP_LINE;
      const lt = s.bodyLine === null ? 'muted' : broken ? 'bad' : 'ok';
      const [a, h, k] = line;
      out.push({ kind: 'line', x1: i.pose.x[a], y1: i.pose.y[a], x2: i.pose.x[k],
        y2: i.pose.y[k], tone: lt, dash: true });
      out.push({ kind: 'dot', x: i.pose.x[h], y: i.pose.y[h], tone: lt });
      if (s.bodyLine !== null) {
        // Between hip and ankle: the hip carries the centre-of-mass readouts.
        out.push({ kind: 'label', x: (i.pose.x[h] + 3 * i.pose.x[k]) / 4,
          y: (i.pose.y[h] + 3 * i.pose.y[k]) / 4 + 16 * i.s,
          text: `linie ${Math.round(s.bodyLine)}°`, tone: lt });
      }
    }
    out.push({
      kind: 'gauge', title: 'Loket', value: s.elbowAngle, unit: '°', min: 60, max: 180,
      zones: [
        { from: 60, to: PUSHUP_DOWN, tone: 'ok' },
        { from: PUSHUP_DOWN, to: PUSHUP_SHALLOW, tone: 'warn' },
        { from: PUSHUP_UP, to: 180, tone: 'info' },
      ],
      ticks: [
        { at: PUSHUP_DOWN, name: 'PUSHUP_DOWN' }, { at: PUSHUP_SHALLOW, name: 'PUSHUP_SHALLOW' },
        { at: PUSHUP_UP, name: 'PUSHUP_UP' },
      ],
      status: statusOf(i, PHASE[s.phase]), tone,
    });
    return out;
  },
};
