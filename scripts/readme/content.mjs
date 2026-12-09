// The derived regions of docs/content.md (the definitions of content/, ADR 0012) and the exercise
// scripts' measured size and cost in docs/wasm.md (crates/kernel/measured.json).
import { HOST_FUNCTIONS } from '../content.mjs';
import { BUDGET } from '../wasm.mjs';
import { table } from './regions.mjs';

const file = (path, line) => `[\`${path}\`](../${path}${line ? `#L${line}` : ''})`;
const names = (xs) => xs.map((x) => `\`${x}\``).join(', ');

/** What each host function reports; a function missing here stops the build. */
export const REPORTS = {
  count_rep: 'a repetition: its depth and how long it took, in ms',
  count_partial: 'a movement that does not count as a repetition',
  name_fault: 'a fault of the interface',
  show: 'a gauge of the interface and its value on this frame',
  show_phase: 'the phase the exercise is in',
  floor: 'the largest whole number not above a number, as Math.floor gives it',
  cross_time: 'how long before this frame a signal crossed a threshold, by linear interpolation'
    + ' between its last two samples; 0 without a crossing',
  cross_sigma: 'the standard uncertainty of that time, from the signal\'s curvature, never below'
    + ' the frame interval over √12 nor above the interval',
  peak3: 'where the extreme of three samples lies, in frame intervals from the middle one, by the'
    + ' vertex of their parabola; within half an interval',
  peak3_sigma: 'the standard uncertainty of that place in time, from the cubic part a parabola'
    + ' cannot see, never below the frame interval over √12 nor above the interval',
  keep: 'a row of a window: every column of the interface named once, with its value',
  rows: 'how many rows a window holds',
  first: 'a column of the oldest row of a window, which must hold one',
  quantile: 'a quantile of a column of a window, which must hold a row',
  quantile_where: 'a quantile of a column over the rows whose other column is at most a limit',
  forget: 'every row of a window dropped',
  forget_before: 'the oldest rows of a window dropped while their time is before a limit',
};

export function contentRegions({ thresholds, exercises }) {
  return {
    exercises: table(['Exercise', 'Logic', 'Interface', 'Signals', 'Faults'],
      exercises.map((e) => [`\`${e.id}\``, file(e.script), file(e.path), names(e.signals),
        names(e.faults)])),
    thresholds: table(['Threshold', 'Value', 'Meaning', 'Scripts'], thresholds.map((t) => [
      `[\`${t.name}\`](../${t.path}#L${t.line})`, `${t.value} ${t.unit}`, t.doc,
      names(t.usedBy) || '—'])),
    host: table(['Function', 'Reports'], HOST_FUNCTIONS.map((f) => {
      if (!REPORTS[f]) throw new Error(`no description of the host function ${f}`);
      return [`\`${f}\``, REPORTS[f]];
    })),
  };
}

const bytes = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, ' ');

/** The shipped kernel as CI measured it: a dated measurement, never a property of the code. */
export const scriptsRegion = (m) => [
  `Measured on ${m.date} in [CI run ${m.run}]`
    + `(https://github.com/korczis/prismatic-boxer/actions/runs/${m.run}):`,
  '',
  table(['What', 'Measured', 'Refused above'], [
    ['`boxer_kernel.wasm`', `${bytes(m.raw)} bytes`,
      `${Math.round((BUDGET.growth - 1) * 100)} % more`],
    ['over the network', `${bytes(m.gzip)} bytes gzip, ${bytes(m.brotli)} brotli`, '—'],
    ['compiling the scripts, once', `${m.compileMs} ms`, '—'],
    [`a frame of the push-ups (${bytes(m.frames)} frames)`,
      `p50 ${m.p50} µs, p95 ${m.p95} µs, p99 ${m.p99} µs`, `p95 ${BUDGET.p95} µs`],
  ]),
].join('\n');
