import { LM } from '../../vision/types';
import {
  MARK_VISIBILITY, seen, statusOf, type ExerciseOverlay, type Mark, type Tone,
} from './marks';

const THIGH = { left: [LM.lHip, LM.lKnee], right: [LM.rHip, LM.rKnee] } as const;
const RAISED = { left: 'levá nahoře', right: 'pravá nahoře' } as const;

/**
 * High knees: each seen thigh from hip to knee, green once its lift reaches HIGH_KNEE_UP, and a
 * dashed line at hip height, where the knee should get; the gauge reads the higher thigh against
 * HIGH_KNEE_DOWN, HIGH_KNEE_HALF and HIGH_KNEE_UP.
 */
export const highKneesOverlay: ExerciseOverlay = {
  exercise: 'highKnees',
  help: 'Vysoká kolena: čára obou stehen, zelená, když je koleno dost vysoko; přerušovaná čára '
    + 've výšce boků je cíl; ukazatel čte zdvih vyššího stehna.',
  marks(i) {
    const { HIGH_KNEE_DOWN, HIGH_KNEE_HALF, HIGH_KNEE_UP } = i.coach.highKnees.tuning;
    const s = i.coach.highKnees.snapshot();
    const out: Mark[] = [];
    const { x, y } = i.pose;
    const toneOf = (lift: number | null): Tone => (lift === null ? 'muted'
      : lift >= HIGH_KNEE_UP ? 'ok' : lift >= HIGH_KNEE_HALF ? 'warn' : 'info');
    const { left, right } = s.lift;
    const lead = left === null || right === null ? null : left >= right ? 'left' : 'right';
    const top = lead && s.lift[lead];
    if (seen(i, [LM.lHip, LM.rHip]) >= MARK_VISIBILITY) {
      const [a, b] = [Math.min(x[LM.lHip], x[LM.rHip]), Math.max(x[LM.lHip], x[LM.rHip])];
      const level = (y[LM.lHip] + y[LM.rHip]) / 2;
      out.push({ kind: 'line', x1: a - 40 * i.s, y1: level, x2: b + 40 * i.s, y2: level,
        tone: toneOf(top) === 'ok' ? 'ok' : 'muted', dash: true });
    }
    for (const side of ['left', 'right'] as const) {
      const [hip, knee] = THIGH[side];
      if (seen(i, [hip, knee]) < MARK_VISIBILITY) continue;
      const lift = s.lift[side];
      const tone = toneOf(lift);
      out.push({ kind: 'line', x1: x[hip], y1: y[hip], x2: x[knee], y2: y[knee], tone });
      if (lift !== null && side === lead && lift > HIGH_KNEE_DOWN) {
        out.push({ kind: 'label', x: x[knee], y: y[knee] - 18 * i.s, text: `${Math.round(lift)}°`,
          tone });
      }
    }
    out.push({
      kind: 'gauge', title: 'Zdvih stehna', value: top, unit: '°', min: 0, max: 120,
      zones: [
        { from: 0, to: HIGH_KNEE_DOWN, tone: 'info' },
        { from: HIGH_KNEE_HALF, to: HIGH_KNEE_UP, tone: 'warn' },
        { from: HIGH_KNEE_UP, to: 120, tone: 'ok' },
      ],
      ticks: [
        { at: HIGH_KNEE_DOWN, name: 'HIGH_KNEE_DOWN' },
        { at: HIGH_KNEE_HALF, name: 'HIGH_KNEE_HALF' },
        { at: HIGH_KNEE_UP, name: 'HIGH_KNEE_UP' },
      ],
      status: statusOf(i, s.perMinute === null ? '' : `${s.perMinute}/min`,
        s.raised ? RAISED[s.raised] : ''),
      tone: toneOf(top),
    });
    return out;
  },
};
