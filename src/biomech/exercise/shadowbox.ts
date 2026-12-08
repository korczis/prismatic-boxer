import { LM, type PoseFrame } from '../../vision/types';
import { MARK_VISIBILITY, seen, statusOf, type ExerciseOverlay, type Mark } from './marks';

const ARMS = [
  ['left', [LM.lShoulder, LM.lElbow, LM.lWrist]],
  ['right', [LM.rShoulder, LM.rElbow, LM.rWrist]],
] as const;

const d3 = (f: PoseFrame, a: number, b: number) => Math.hypot(f.world[a].x - f.world[b].x,
  f.world[a].y - f.world[b].y, f.world[a].z - f.world[b].z);

/** Reach of a hand as a share of its arm's length, measured in the world, not on the screen. */
export function reachShare(f: PoseFrame, [sh, el, wr]: readonly number[]): number {
  const arm = d3(f, sh, el) + d3(f, el, wr);
  return arm > 0 ? d3(f, sh, wr) / arm : 0;
}

/**
 * Shadowboxing: the guard zone round each shoulder (GUARD_REACH), green while the analyser has
 * that hand in guard (the fist in the zone and at chin height), and each hand's reach as a share
 * of its arm: a fist past EXTENDED is a thrown straight.
 */
export const shadowboxOverlay: ExerciseOverlay = {
  exercise: 'shadowbox',
  help: 'Shadowboxing: zóna krytu kolem ramene, zelená, když je v ní pěst ve výši '
    + 'brady, a dosah každé ruky jako podíl délky paže; za hranicí propnutí je přímý úder.',
  marks(i) {
    // The analyser's own thresholds: a laboratory may have tuned them.
    const { EXTENDED, GUARD_REACH, RETRACTED } = i.coach.shadowbox.tuning;
    const s = i.coach.shadowbox.snapshot();
    const out: Mark[] = [];
    const { x, y } = i.pose;
    let reach: number | null = null;
    for (const [side, arm] of ARMS) {
      const [sh, , wr] = arm;
      if (seen(i, arm) < MARK_VISIBILITY) continue;
      const share = reachShare(i.frame, arm);
      reach = Math.max(reach ?? 0, share);
      if (i.ppm > 0) {
        out.push({ kind: 'circle', x: x[sh], y: y[sh], r: GUARD_REACH * i.ppm,
          tone: i.coach.shadowbox.handUp(i.frame, side) ? 'ok' : 'muted', dash: true });
      }
      const tone = share >= EXTENDED ? 'info' : share <= RETRACTED ? 'ok' : 'warn';
      out.push({ kind: 'line', x1: x[sh], y1: y[sh], x2: x[wr], y2: y[wr], tone, dash: true });
      out.push({ kind: 'label', x: x[wr], y: y[wr] - 18 * i.s, text: `${Math.round(share * 100)} %`,
        tone });
    }
    const guard = s.guard === null ? '' : `kryt ${Math.round(s.guard * 100)} %`;
    out.push({
      kind: 'gauge', title: 'Dosah', value: reach === null ? null : reach * 100, unit: '%',
      min: 0, max: 110,
      zones: [
        { from: 0, to: RETRACTED * 100, tone: 'ok' },
        { from: EXTENDED * 100, to: 110, tone: 'info' },
      ],
      ticks: [
        { at: RETRACTED * 100, name: 'RETRACTED' }, { at: EXTENDED * 100, name: 'EXTENDED' },
      ],
      status: statusOf(i, s.ppm ? `${s.ppm}/min` : '', guard),
      tone: s.guardUp === false ? 'bad' : 'ok',
    });
    return out;
  },
};
