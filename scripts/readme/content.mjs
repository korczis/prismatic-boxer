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
