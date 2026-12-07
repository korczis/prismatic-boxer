import { lungeShape } from '../../analysis/lunges';
import { LM } from '../../vision/types';
import {
  depthTone, jointArc, MARK_VISIBILITY, PHASE, seen, type ExerciseOverlay, type Mark,
} from './marks';

const LEG = {
  left: [LM.lHip, LM.lKnee, LM.lAnkle],
  right: [LM.rHip, LM.rKnee, LM.rAnkle],
} as const;

/**
 * Lunges: the knee angle of each seen leg as an arc at the knee; the front leg (the one the
 * analyser counts) in the zone it puts it, the rear one muted; the gauge reads the front knee
 * against LUNGE_DOWN, LUNGE_SHALLOW and LUNGE_UP.
 */
export const lungesOverlay: ExerciseOverlay = {
  exercise: 'lunges',
  help: 'Výpady: oblouk úhlu kolena u obou nohou; přední noha v pásmu, kam ji analyzátor řadí '
    + '(hluboko, mělce, propnuto), zadní šedě; ukazatel čte přední koleno.',
  marks(i) {
    const s = i.coach.lunges.snapshot();
    const out: Mark[] = [];
    const { LUNGE_DOWN, LUNGE_SHALLOW, LUNGE_UP } = i.coach.lunges.tuning;
    // On the way down the front leg is the one the picture shows; at the bottom, the analyser's.
    const lead = s.front ?? (s.kneeAngles.left === null ? null : lungeShape(i.frame).front.side);
    const front = lead && s.kneeAngles[lead];
    // Standing, neither leg leads: both arcs stay muted.
    const bent = front !== null && front < LUNGE_UP ? lead : null;
    const tone = depthTone(front, LUNGE_DOWN, LUNGE_SHALLOW);
    for (const side of ['left', 'right'] as const) {
      const ids = LEG[side];
      if (seen(i, ids) < MARK_VISIBILITY) continue;
      const t = side === bent ? tone : 'muted';
      out.push(jointArc(i, ids, 24 * i.s, t));
      const a = s.kneeAngles[side];
      if (a !== null && side === bent) {
        out.push({ kind: 'label', x: i.pose.x[ids[1]], y: i.pose.y[ids[1]] + 30 * i.s,
          text: `${Math.round(a)}°`, tone: t });
      }
    }
    out.push({
      kind: 'gauge', title: 'Přední koleno', value: front, unit: '°', min: 60, max: 180,
      zones: [
        { from: 60, to: LUNGE_DOWN, tone: 'ok' },
        { from: LUNGE_DOWN, to: LUNGE_SHALLOW, tone: 'warn' },
        { from: LUNGE_UP, to: 180, tone: 'info' },
      ],
      ticks: [
        { at: LUNGE_DOWN, name: 'LUNGE_DOWN' }, { at: LUNGE_SHALLOW, name: 'LUNGE_SHALLOW' },
        { at: LUNGE_UP, name: 'LUNGE_UP' },
      ],
      status: `${s.left} L · ${s.right} P · ${PHASE[s.phase]}`, tone,
    });
    return out;
  },
};
