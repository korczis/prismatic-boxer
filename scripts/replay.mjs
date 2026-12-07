#!/usr/bin/env node
// The replay harness (roadmap R02): every landmark trace under tests/fixtures/traces/ replayed
// through the coach the app ships, scored against its labels, and held to the committed
// baseline. CI runs the same replay in Vitest (tests/unit/replay.test.ts); this script is the
// way a person reads the report and the only writer of the fixtures.
//
//   node scripts/replay.mjs              the report; exit 1 when a trace breaks the baseline
//   node scripts/replay.mjs --record     record every synthetic programme (RECORDINGS) into
//                                        <name>.trace.json
//   node scripts/replay.mjs --baseline   write baseline.json from today's replay: a reviewed
//                                        commit, never a quiet edit (docs/roadmap.md)
//   node scripts/replay.mjs --scenario <file.json>
//                                        a Synthetic Athlete Engine scenario (docs/athlete.md)
//                                        through its observer into the coach: truth against
//                                        what was recognised; exit 2 on an invalid scenario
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

/** One scenario's comparison as text lines: synthetic, and said to be. */
export function scenarioReport(c) {
  const n = (xs) => String(xs.length).padStart(4);
  return [
    `scenario ${c.hash} (synthetic: not a measure of accuracy on people)`,
    `generated ${n(c.generated)}  recognised ${n(c.recognised)}  matched ${n(c.matched)}`
      + `  missed ${n(c.missed)}  extra ${n(c.extra)}  false starts ${c.falseStarts}`,
    `frames ${c.frames.total}  dropped ${c.frames.dropped}  with a hidden joint `
      + `${c.frames.withHidden}`,
    ...c.missed.map((a) => `  missed ${a.action} (${a.role ?? '-'}, ${a.hand ?? '-'}) at ${a.at} ms`),
    ...c.extra.map((r) => `  extra ${r.label} at ${Math.round(r.t)} ms`),
  ];
}

async function main(argv) {
  const loader = await openLoader(ROOT);
  try {
    const at = argv.indexOf('--scenario');
    if (at >= 0) {
      const athlete = await loader.load('/src/athlete/index.ts');
      const synthetic = await loader.load('/src/replay/synthetic.ts');
      let compiled;
      try {
        compiled = athlete.compile(JSON.parse(readFileSync(resolve(argv[at + 1]), 'utf8')));
      } catch (e) {
        console.error(`replay: ${e.message}`);
        return 2;
      }
      for (const line of scenarioReport(synthetic.compareScenario(compiled))) console.log(line);
      return 0;
    }
    const trace = await loader.load('/src/replay/trace.ts');
    const score = await loader.load('/src/replay/score.ts');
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
        console.log(`${r.trace.padEnd(12)} ${ex.padEnd(11)} labelled ${String(s.labelled).padStart(4)}`
          + `  counted ${String(s.counted).padStart(4)}  precision ${s.precision.toFixed(4)}`
          + `  recall ${s.recall.toFixed(4)}`);
      }
      console.log(`${r.trace.padEnd(12)} false starts ${r.falseStarts} in ${r.negativeMinutes} `
        + 'negative minute(s)');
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
