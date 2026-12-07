import { LM } from '../../vision/types';
import { MARK_VISIBILITY, seen, type ExerciseOverlay, type Mark, type Tone } from './marks';

const ARMS = [[LM.lShoulder, LM.lWrist], [LM.rShoulder, LM.rWrist]] as const;
const PHASE_TEXT = { in: 'u sebe', out: 'roznožení', unknown: 'čekám na start' } as const;

/**
 * Jumping jacks: each seen arm from shoulder to wrist, green above JACK_ARMS_UP; the line
 * between the ankles, green wider than JACK_FEET_OPEN hip widths; the gauge reads the arm
 * elevation against JACK_ARMS_DOWN, JACK_ARMS_HALF and JACK_ARMS_UP.
 */
export const jumpingJacksOverlay: ExerciseOverlay = {
  exercise: 'jumpingJacks',
  help: 'Panáky: čáry paží od ramene k zápěstí a čára mezi kotníky; zelené, když ruce jdou nad '
    + 'hlavu a nohy dost od sebe; ukazatel čte výšku paží.',
  marks(i) {
    const {
      JACK_ARMS_DOWN, JACK_ARMS_HALF, JACK_ARMS_UP, JACK_FEET_CLOSED, JACK_FEET_OPEN,
    } = i.coach.jumpingJacks.tuning;
    const s = i.coach.jumpingJacks.snapshot();
    const out: Mark[] = [];
    const { x, y } = i.pose;
    const arms: Tone = s.arms === null ? 'muted' : s.arms >= JACK_ARMS_UP ? 'ok'
      : s.arms >= JACK_ARMS_HALF ? 'warn' : 'info';
    for (const [a, w] of ARMS) {
      if (seen(i, [a, w]) < MARK_VISIBILITY) continue;
      out.push({ kind: 'line', x1: x[a], y1: y[a], x2: x[w], y2: y[w], tone: arms });
    }
    if (seen(i, [LM.lAnkle, LM.rAnkle]) >= MARK_VISIBILITY) {
      const feet: Tone = s.feet === null ? 'muted' : s.feet >= JACK_FEET_OPEN ? 'ok'
        : s.feet > JACK_FEET_CLOSED ? 'warn' : 'info';
      out.push({ kind: 'line', x1: x[LM.lAnkle], y1: y[LM.lAnkle], x2: x[LM.rAnkle],
        y2: y[LM.rAnkle], tone: feet, dash: true });
      if (s.feet !== null) {
        out.push({ kind: 'label', x: (x[LM.lAnkle] + x[LM.rAnkle]) / 2,
          y: Math.max(y[LM.lAnkle], y[LM.rAnkle]) + 24 * i.s,
          text: `${s.feet.toFixed(1)}× boky`, tone: feet });
      }
    }
    out.push({
      kind: 'gauge', title: 'Paže', value: s.arms, unit: '°', min: 0, max: 180,
      zones: [
        { from: 0, to: JACK_ARMS_DOWN, tone: 'info' },
        { from: JACK_ARMS_HALF, to: JACK_ARMS_UP, tone: 'warn' },
        { from: JACK_ARMS_UP, to: 180, tone: 'ok' },
      ],
      ticks: [
        { at: JACK_ARMS_DOWN, name: 'JACK_ARMS_DOWN' },
        { at: JACK_ARMS_HALF, name: 'JACK_ARMS_HALF' },
        { at: JACK_ARMS_UP, name: 'JACK_ARMS_UP' },
      ],
      status: `${s.reps}${s.perMinute !== null ? ` · ${s.perMinute}/min` : ''}`
        + ` · ${PHASE_TEXT[s.phase]}`,
      tone: arms,
    });
    return out;
  },
};
