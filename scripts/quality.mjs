#!/usr/bin/env node
// The measured accuracy of every gauge (I007): runs the harness of src/replay/accuracy.ts, which
// films the synthetic athlete through the camera's path at every pose rate, pace, noise level and
// start and compares each reading with the exact truth, and writes one file per gauge,
// content/quality/<exercise>.<gauge>.json. Nothing else writes those files; scripts/content.mjs
// refuses one that is stale, inconsistent with its budget or grown past the record.
//
//   node scripts/quality.mjs            measure when the corpus hash changed, else only rederive
//                                       minFps from the budgets; then rewrite the content index
//   node scripts/quality.mjs --force    measure even when the corpus hash is the same
//   node scripts/quality.mjs --check    exit 1 unless every gauge has its file, every file its
//                                       gauge and the budget it names, and the content gate holds
//   node scripts/quality.mjs --record   write docs/measured/accuracy.json from the files, keeping
//                                       every `because` written there
//
// The output is deterministic: the same code, kernel and budgets give the same bytes (seeded
// noise, a fixed grid of rates, paces, noise levels and starts, four significant digits).
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  corpusHash, HARNESS, loadContent, main as content, minFpsOf, RECORD,
} from './content.mjs';
import { openLoader } from './readme/load.mjs';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const DIR = 'content/quality';

/** A quality file as written: the schema's key order, two-space JSON, a newline. */
export function qualityText(q) {
  const { budget, minFps, byFps, paces, noiseCm, truthFps, corpus } = q;
  return `${JSON.stringify({ $schema: '../schema/quality.schema.json', budget, minFps, byFps,
    paces, noiseCm, truthFps, corpus }, null, 2)}\n`;
}

/** The record: the minFps of every quality file, with the `because` of `previous` kept. */
export function recordText(quality, previous = {}) {
  const gauges = Object.fromEntries([...quality].sort((a, b) => (a.id < b.id ? -1 : 1))
    .map((q) => [q.id, { minFps: q.minFps,
      ...(previous[q.id]?.because ? { because: previous[q.id].because } : {}) }]));
  return `${JSON.stringify({ about: 'The lowest pose rate each gauge is within its error budget '
    + 'at, as last accepted. scripts/content.mjs refuses a quality file whose minFps grew past '
    + 'this by more than 1.05x unless its entry says `because`. Written by node '
    + 'scripts/quality.mjs --record.', gauges }, null, 2)}\n`;
}

/** What is wrong between the harness's gauges and the quality files and budgets. */
export function gaugeProblems(gauges, tree) {
  const out = [];
  const quality = new Map(tree.quality.map((q) => [q.id, q]));
  const budgets = new Map(tree.budgets.map((b) => [b.name, b]));
  const ids = new Set();
  for (const g of gauges) {
    const id = `${g.exercise}.${g.name}`;
    ids.add(id);
    const b = budgets.get(g.budget);
    if (!b) out.push(`${HARNESS}: ${id} names ${g.budget}, which content/budgets/ lacks`);
    else if (b.quantity !== g.quantity) {
      out.push(`${HARNESS}: ${id} is ${g.quantity}, its budget ${g.budget} ${b.quantity}`);
    }
    const q = quality.get(id);
    if (q && q.budget !== g.budget) {
      out.push(`${DIR}/${id}.json: measured against ${q.budget}, the gauge now names ${g.budget}`);
    }
  }
  for (const q of tree.quality) {
    if (!ids.has(q.id)) out.push(`${q.path}: no gauge ${q.id} in ${HARNESS}`);
  }
  return out;
}

/** Measures every exercise and returns the quality files' contents, by gauge id. */
async function measure(root, tree, corpus, log) {
  const loader = await openLoader(root);
  try {
    const acc = await loader.load(`/${HARNESS}`);
    const { PACES } = await loader.load('/src/replay/rates.ts');
    const budgets = new Map(tree.budgets.map((b) => [b.name, b]));
    const out = {};
    for (const ex of [...new Set(acc.GAUGES.map((g) => g.exercise))]) {
      const t0 = Date.now();
      for (const a of acc.measureExercise(ex, (g) => budgets.get(g.budget))) {
        out[acc.gaugeId(a.gauge)] = { budget: a.gauge.budget, minFps: a.minFps, byFps: a.byFps,
          paces: Object.values(PACES), noiseCm: [...acc.NOISE_CM], truthFps: acc.TRUTH_FPS,
          corpus };
      }
      log.log(`quality: ${ex} measured in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    }
    return { out, gauges: acc.GAUGES };
  } finally {
    await loader.close();
  }
}

async function harnessGauges(root) {
  const loader = await openLoader(root);
  try {
    return (await loader.load(`/${HARNESS}`)).GAUGES;
  } finally {
    await loader.close();
  }
}

export async function run(argv, root = ROOT, log = console) {
  const tree = loadContent(root, { measuring: true });
  if (tree.errors.length) {
    for (const e of tree.errors) log.error(`quality: ${e}`);
    return 1;
  }
  if (argv.includes('--check')) {
    const gauges = await harnessGauges(root);
    const problems = gaugeProblems(gauges, tree);
    for (const p of problems) log.error(`quality: ${p}`);
    const code = content(['--check'], root, log,
      { gauges: gauges.map((g) => `${g.exercise}.${g.name}`) });
    return problems.length ? 1 : code;
  }
  const path = join(root, RECORD);
  const previous = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')).gauges : {};
  const record = (quality) => {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, recordText(quality, previous));
  };
  if (argv.includes('--record')) {
    record(tree.quality);
    log.log(`quality: ${RECORD} records ${tree.quality.length} gauge(s)`);
    return 0;
  }
  const corpus = corpusHash(root);
  const fresh = tree.quality.length > 0 && tree.quality.every((q) => q.corpus === corpus);
  let files;
  if (fresh && !argv.includes('--force')) {
    // The same measurement: only a budget's value may have moved, and with it minFps.
    const budgets = new Map(tree.budgets.map((b) => [b.name, b]));
    files = Object.fromEntries(tree.quality.map((q) => [q.id,
      { ...q, minFps: minFpsOf(q.byFps, budgets.get(q.budget).value) }]));
    log.log(`quality: the corpus ${corpus} is measured already; minFps rederived`);
  } else {
    const { out, gauges } = await measure(root, tree, corpus, log);
    const problems = gaugeProblems(gauges, { ...tree, quality: [] });
    if (problems.length) {
      for (const p of problems) log.error(`quality: ${p}`);
      return 1;
    }
    files = out;
  }
  const dir = join(root, DIR);
  mkdirSync(dir, { recursive: true });
  for (const f of readdirSync(dir)) {
    if (!files[f.replace(/\.json$/, '')]) rmSync(join(dir, f));
  }
  for (const [id, q] of Object.entries(files)) writeFileSync(join(dir, `${id}.json`), qualityText(q));
  log.log(`quality: ${Object.keys(files).length} file(s) in ${DIR}`);
  // A gauge measured for the first time is recorded as it is; a recorded one keeps its entry.
  const added = Object.keys(files).filter((id) => !previous[id]);
  if (added.length) {
    const kept = Object.entries(previous).filter(([id]) => files[id])
      .map(([id, r]) => ({ id, minFps: r.minFps }));
    record([...kept, ...added.map((id) => ({ id, minFps: files[id].minFps }))]);
    log.log(`quality: recorded ${added.join(', ')} in ${RECORD}`);
  }
  return content(['--write'], root, log);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await run(process.argv.slice(2));
}
