import { LM } from '../../vision/types';
import { betterSide, statusOf, type ExerciseOverlay, type Mark, type Tone } from './marks';

const LINE_L = [LM.lShoulder, LM.lHip, LM.lAnkle];
const LINE_R = [LM.rShoulder, LM.rHip, LM.rAnkle];

/**
 * Plank: the shoulder-ankle line of the better-seen side with the hip on it, green while the
 * line holds at PLANK_LINE or straighter (the only time the clock runs), yellow when the arms do
 * not carry the body or the knees rest on the floor, red when it breaks;
 * the gauge reads the body line and says the seconds held.
 */
export const plankOverlay: ExerciseOverlay = {
  exercise: 'plank',
  help: 'Plank: linie ramena–kotníky s bokem; zelená, dokud tělo drží v rovině a čas běží, '
    + 'žlutá, když je rovné, ale leží nebo se opírá o kolena, '
    + 'červená, když se prolomí nebo zvedne; ukazatel čte úhel linie.',
  marks(i) {
    const { PLANK_LINE } = i.coach.plank.tuning;
    const s = i.coach.plank.snapshot();
    const out: Mark[] = [];
    // In line but on the knees or the floor: no fault, and no time either.
    const inLine: Tone = s.holding ? 'ok' : 'warn';
    const tone: Tone = s.bodyLine === null ? 'muted' : s.bodyLine >= PLANK_LINE ? inLine : 'bad';
    const line = betterSide(i, LINE_L, LINE_R);
    if (line) {
      const [a, h, k] = line;
      const { x, y } = i.pose;
      out.push({ kind: 'line', x1: x[a], y1: y[a], x2: x[k], y2: y[k], tone, dash: true });
      out.push({ kind: 'line', x1: x[a], y1: y[a], x2: x[h], y2: y[h], tone });
      out.push({ kind: 'line', x1: x[h], y1: y[h], x2: x[k], y2: y[k], tone });
      out.push({ kind: 'dot', x: x[h], y: y[h], tone });
      if (s.bodyLine !== null) {
        out.push({ kind: 'label', x: x[h], y: y[h] - 30 * i.s,
          text: `linie ${Math.round(s.bodyLine)}°`, tone });
      }
    }
    out.push({
      kind: 'gauge', title: 'Linie těla', value: s.bodyLine, unit: '°', min: 120, max: 180,
      zones: [
        { from: 120, to: PLANK_LINE, tone: 'bad' },
        { from: PLANK_LINE, to: 180, tone: 'ok' },
      ],
      ticks: [{ at: PLANK_LINE, name: 'PLANK_LINE' }],
      status: statusOf(i, s.holding ? 'drží' : 'čas stojí'), tone,
    });
    return out;
  },
};
