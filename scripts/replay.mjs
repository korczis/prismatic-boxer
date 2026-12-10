#!/usr/bin/env node
// The replay harness (roadmap R02): every landmark trace under tests/fixtures/traces/ replayed
// through the coach the app ships, scored against its labels, and held to the committed
// baseline. CI runs the same replay in Vitest (tests/unit/replay.test.ts); this script is the
// way a person reads the report and the only writer of the fixtures.
//
//   node scripts/replay.mjs              the report; exit 1 when a trace breaks the baseline
//   node scripts/replay.mjs --record     record every synthetic programme (RECORDINGS) into
//                                        <name>.trace.json
//   node scripts/replay.mjs --definition path/to/pushup.json  replay four cycles of that variant
//   node scripts/replay.mjs --baseline   write baseline.json from today's replay: a reviewed
//                                        commit, never a quiet edit (docs/roadmap.md)
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openLoader } from './readme/load.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const DIR = 'tests/fixtures/traces';
export const BASELINE = join(DIR, 'baseline.json');

/** Every committed trace, by file name. */
export function traceFiles(root = ROOT) {
  return readdirSync(join(root, DIR)).filter((f) => f.endsWith('.trace.json')).sort();
}

async function main(argv) {
  const loader = await openLoader(ROOT);
  try {
    const trace = await loader.load('/src/replay/trace.ts');
    const score = await loader.load('/src/replay/score.ts');
    const definitionArg = argv.indexOf('--definition');
    if (definitionArg >= 0) {
      const path = argv[definitionArg + 1];
      if (!path || path.startsWith('--')) throw new Error('--definition requires a JSON file path');
      const { validatePushupDefinition, DEFAULT_PUSHUP_DEFINITIONS,
        withPushupDefinition } = await loader.load('/src/demo/pushup-definition.ts');
      let raw;
      try {
        raw = JSON.parse(readFileSync(resolve(process.cwd(), path), 'utf8'));
      } catch (error) {
        throw new Error(`Could not read push-up definition ${path}: ${String(error)}`);
      }
      const definition = validatePushupDefinition(raw);
      const definitions = withPushupDefinition(definition, DEFAULT_PUSHUP_DEFINITIONS);
      const { CIRCLE_MS } = await loader.load('/src/demo/synth.ts');
      const { demoTrace } = await loader.load('/src/replay/demo.ts');
      const cycles = 4;
      const programme = [
        { motion: 'idle', ms: 1000 },
        { motion: 'pushups', ms: definition.cycleMs * cycles, definitionId: definition.id },
        { motion: 'circlesForward', ms: 2 * CIRCLE_MS },
        { motion: 'idle', ms: 8000 },
      ];
      const report = score.score(demoTrace(programme, undefined, definition.id, definitions));
      for (const exercise of ['pushups', 'armCircles']) {
        const result = report.byExercise[exercise];
        console.log(`${exercise.padEnd(11)} labelled ${result.labelled}  counted ${result.counted}`
          + `  precision ${score.formatMetric(result.precision)}`
          + `  recall ${score.formatMetric(result.recall)}`
          + `  F1 ${score.formatMetric(result.f1)}`);
      }
      console.log(`${definition.id}: cycleMs=${definition.cycleMs}, `
        + `bottomHeightM=${definition.bottomHeightM} m; 4 push-ups and arm-circle flow expected`);
      return report.byExercise.pushups.labelled === cycles
        && report.byExercise.pushups.counted === cycles
        && report.byExercise.armCircles.labelled === 2
        && report.byExercise.armCircles.counted > 0
        && report.falseStarts === 0 ? 0 : 1;
    }
    if (argv.includes('--record')) {
      const { demoTrace, RECORDINGS } = await loader.load('/src/replay/demo.ts');
      for (const [name, programme] of Object.entries(RECORDINGS)) {
        writeFileSync(join(ROOT, DIR, `${name}.trace.json`),
          trace.serialise(demoTrace(programme, undefined, name)));
        console.log(`replay: recorded ${DIR}/${name}.trace.json`);
      }
    }
    const reports = traceFiles().map((f) =>
      score.score(trace.readTrace(JSON.parse(readFileSync(join(ROOT, DIR, f), 'utf8')))));
    if (argv.includes('--baseline')) {
      const all = Object.fromEntries(reports.map((r) => [r.trace, score.baselineOf(r)]));
      writeFileSync(join(ROOT, BASELINE), `${JSON.stringify(all, null, 2)}\n`);
      console.log(`replay: wrote ${BASELINE}`);
    }
    const baseline = JSON.parse(readFileSync(join(ROOT, BASELINE), 'utf8'));
    const broken = [];
    for (const r of reports) {
      for (const [ex, s] of Object.entries(r.byExercise)) {
        const interval = s.recallInterval?.map(score.formatMetric).join('-') ?? 'n/a';
        console.log(`${r.trace.padEnd(12)} ${ex.padEnd(11)} labelled ${String(s.labelled).padStart(4)}`
          + `  counted ${String(s.counted).padStart(4)}`
          + `  precision ${score.formatMetric(s.precision)}`
          + `  recall ${score.formatMetric(s.recall)}`
          + `  recall 95% CI ${interval}`
          + `  F1 ${score.formatMetric(s.f1)}`);
      }
      console.log(`${r.trace.padEnd(12)} false starts ${r.falseStarts} in ${r.negativeMinutes} `
        + `negative minute(s); rate ${r.falseStartsPerNegativeMinute ?? 'n/a'}`
        + ' false-start session(s) per negative minute');
      if (!baseline[r.trace]) broken.push(`${r.trace}: no baseline; run --baseline`);
      else broken.push(...score.regressions(r, baseline[r.trace]));
    }
    for (const b of broken) console.error(`replay: ${b}`);
    return broken.length ? 1 : 0;
  } finally {
    await loader.close();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await main(process.argv.slice(2));
}
