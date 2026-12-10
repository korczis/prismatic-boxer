#!/usr/bin/env node
// The content tree (ADR 0012): one file per definition under content/<kind>/, each kind with
// its JSON Schema in content/schema/. A threshold is content/thresholds/<NAME>.json; an exercise
// is its logic, content/exercises/<id>.rhai (a Rhai script the kernel runs), beside its
// interface, content/exercises/<id>.json (the thresholds, signals, state, phases, gauges and
// faults the script may name).
//
// This module reads the tree for the generators (scripts/readme.mjs), writes the two files
// derived from it (crates/kernel/src/content.rs, which embeds every script and its interface in
// the kernel, and src/content/generated.ts, which imports every definition into the app), and
// is the gate that refuses what the app could not run: a file outside a known kind, a key its
// schema does not declare, a value of the wrong type, a name that is not its file name, a
// script without its interface or the other way round, a dangling reference (a threshold,
// signal, state variable, phase, gauge, fault or host function the script names and the
// interface does not declare, a window or column it does not declare, a row kept without every
// column), a declaration the script never uses, a number written into a
// script instead of a threshold file, and a derived file edited by hand or left stale.
//
// The measurement science (I007) adds three kinds. An error budget, content/budgets/<NAME>.json,
// is the largest error a quantity may have, taken from the literature dossier and citing its
// sources in content/sources.json. A quality file, content/quality/<exercise>.<gauge>.json, is
// what scripts/quality.mjs measured of one gauge against the synthetic truth; nothing else
// writes it. The gate refuses a budget without sources or citing an unknown one, a budget whose
// tier is not its quantity's, a quality file whose budget does not exist, whose minFps does not
// follow from its own errors and the budget, whose corpus hash is not the harness's of now, or
// whose minFps grew past docs/measured/accuracy.json by more than GROWTH without a `because`
// there, and a gauge without a quality file. A source still "pending-dossier" is reported.
//
//   node scripts/content.mjs --check    exit 1 listing every problem, 0 when the tree holds
//   node scripts/content.mjs --write    rewrite the derived files
//   node scripts/content.mjs            print what the tree defines
//
// No dependency: the schema subset the kinds use (type, const, enum, pattern, minLength,
// minimum, maximum, exclusiveMinimum, minItems, maxItems, uniqueItems, required, properties,
// additionalProperties, items) is checked here.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { closure } from './readme/graph.mjs';
import { sourceHash } from './wasm.mjs';
import { i18nDerived, loadCatalogue } from './i18n.mjs';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** Every kind of definition: its folder under content/, its schema, the key naming a file. */
export const KINDS = {
  thresholds: { schema: 'threshold', key: 'name' },
  exercises: { schema: 'exercise', key: 'id' },
  budgets: { schema: 'budget', key: 'name' },
  quality: { schema: 'quality', key: null },
};

/** The sources a budget may cite: one file, not a kind. */
export const SOURCES = 'content/sources.json';
/** A source id a budget may carry until the literature dossier names the real one: reported. */
export const PENDING = 'pending-dossier';
/** The harness whose code the quality files are measured by. */
export const HARNESS = 'src/replay/accuracy.ts';
/** The record minFps may not grow past without a `because`, and by how much. */
export const RECORD = 'docs/measured/accuracy.json';
export const GROWTH = 1.05;
/** A quality file's name: the gauge's id, `<exercise>.<gauge>`. */
const QUALITY_ID = /^[a-z][A-Za-z]*\.[A-Za-z][A-Za-z.]*$/;

/** The tier of each quantity (src/replay/accuracy.ts TIER_OF): what a budget's tier must be. */
export const TIER_OF = {
  count: 'count', holdTime: 'count', extremeAngle: 'cues',
  repTime: 'biomech', repDuration: 'biomech', angularVelocity: 'biomech',
  linearSpeed: 'biomech', acceleration: 'biomech', force: 'biomech', power: 'biomech',
  energy: 'biomech', punchDuration: 'biomech', defenceWindow: 'biomech',
};

/** The lowest rate whose largest error is within `budget` at it and at every rate above; null
 *  when none is (src/replay/accuracy.ts minFps, which writes it). */
export function minFpsOf(byFps, budget) {
  let limit = null;
  for (const fps of Object.keys(byFps).map(Number).sort((a, b) => b - a)) {
    const max = byFps[fps].max;
    if (max === null || max > budget) break;
    limit = fps;
  }
  return limit;
}

/** What the quality files are measured from, 16 hex digits: every file the harness loads (the
 *  analysers, the synthetic athlete, the thresholds, not the derived index nor the files it
 *  writes), the mode of every budget, which decides whether an error is relative, and the
 *  sources of the kernel the push-up script runs in. */
export function corpusHash(root = ROOT) {
  const own = (p) => p === TS_OUT || p === SOURCES || /^content\/(quality|budgets)\//.test(p);
  const h = createHash('sha256');
  for (const p of closure(root, HARNESS).filter((x) => !own(x))) {
    h.update(`${p}\0`).update(readFileSync(join(root, p))).update('\0');
  }
  const dir = join(root, 'content/budgets');
  for (const f of existsSync(dir) ? readdirSync(dir).sort() : []) {
    const b = JSON.parse(readFileSync(join(dir, f), 'utf8'));
    h.update(`${b.name}\0${b.mode}\0`);
  }
  return h.update(`kernel\0${sourceHash(root)}`).digest('hex').slice(0, 16);
}

/** The files derived from the tree. */
export const RUST_OUT = 'crates/kernel/src/content.rs';
export const TS_OUT = 'src/content/generated.ts';

/** What the kernel offers a script (crates/kernel/src/scripts.rs). */
/**
 * The window functions, by name: how many arguments each takes (keep: the window, then a column
 * and its value per column) and which of them name a column of the window.
 */
export const WINDOW_FUNCTIONS = {
  keep: { arity: null, columns: [] },
  rows: { arity: 1, columns: [] },
  first: { arity: 2, columns: [1] },
  quantile: { arity: 3, columns: [1] },
  quantile_where: { arity: 5, columns: [1, 2] },
  forget: { arity: 1, columns: [] },
  forget_before: { arity: 2, columns: [] },
};
/** Sub-frame timing of an event and its standard uncertainty (crates/kernel/src/scripts.rs). */
export const TIMING_FUNCTIONS = ['cross_time', 'cross_sigma', 'peak3', 'peak3_sigma'];
export const HOST_FUNCTIONS = ['count_rep', 'count_partial', 'name_fault', 'show', 'show_phase',
  'floor', ...TIMING_FUNCTIONS, ...Object.keys(WINDOW_FUNCTIONS)];
/** The most windows one script may declare (crates/kernel/src/scripts.rs MAX_WINDOWS). */
export const MAX_WINDOWS = 4;
const KEYWORDS = new Set(['if', 'else', 'true', 'false', 'while', 'loop', 'break', 'continue']);
/** Numbers a script may write itself: comparisons with nothing and with a whole one. */
const LITERALS = new Set(['0', '1']);

const ANNOTATIONS = new Set(['$schema', '$id', 'title', 'description']);
const SUPPORTED = new Set(['type', 'const', 'enum', 'pattern', 'minLength', 'minimum', 'maximum',
  'exclusiveMinimum', 'minItems', 'maxItems', 'uniqueItems', 'required', 'properties',
  'additionalProperties', 'items']);

const typeOf = (v) => (Array.isArray(v) ? 'array' : v === null ? 'null' : typeof v);

/** Problems of `value` against a schema of the subset above, each as "path: message". */
export function validate(schema, value, path = '') {
  const out = [];
  const at = path || '/';
  for (const k of Object.keys(schema)) {
    if (!ANNOTATIONS.has(k) && !SUPPORTED.has(k)) {
      out.push(`${at}: schema keyword ${k} unsupported`);
    }
  }
  const t = typeOf(value);
  const types = schema.type === undefined ? null : [schema.type].flat();
  if (types && !types.includes(t)) return [...out, `${at}: ${t}, expected ${types.join(' or ')}`];
  if ('const' in schema && value !== schema.const) out.push(`${at}: must be ${schema.const}`);
  if (schema.enum && !schema.enum.includes(value)) {
    out.push(`${at}: ${JSON.stringify(value)} is none of ${schema.enum.join(', ')}`);
  }
  if (t === 'string') {
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) {
      out.push(`${at}: ${JSON.stringify(value)} does not match ${schema.pattern}`);
    }
    if (schema.minLength !== undefined && value.length < schema.minLength) {
      out.push(`${at}: shorter than ${schema.minLength}`);
    }
  }
  if (t === 'number') {
    if (!Number.isFinite(value)) out.push(`${at}: not finite`);
    if (schema.minimum !== undefined && value < schema.minimum) {
      out.push(`${at}: below ${schema.minimum}`);
    }
    if (schema.maximum !== undefined && value > schema.maximum) {
      out.push(`${at}: above ${schema.maximum}`);
    }
    if (schema.exclusiveMinimum !== undefined && value <= schema.exclusiveMinimum) {
      out.push(`${at}: not above ${schema.exclusiveMinimum}`);
    }
  }
  if (t === 'array') {
    if (schema.minItems !== undefined && value.length < schema.minItems) {
      out.push(`${at}: fewer than ${schema.minItems} items`);
    }
    if (schema.maxItems !== undefined && value.length > schema.maxItems) {
      out.push(`${at}: more than ${schema.maxItems} items`);
    }
    if (schema.uniqueItems && new Set(value.map((v) => JSON.stringify(v))).size !== value.length) {
      out.push(`${at}: items repeat`);
    }
    if (schema.items) {
      value.forEach((v, i) => out.push(...validate(schema.items, v, `${path}/${i}`)));
    }
  }
  if (t === 'object') {
    for (const k of schema.required ?? []) if (!(k in value)) out.push(`${at}: ${k} is missing`);
    for (const [k, v] of Object.entries(value)) {
      const sub = schema.properties?.[k];
      const extra = schema.additionalProperties;
      if (sub) out.push(...validate(sub, v, `${path}/${k}`));
      else if (extra === false) out.push(`${at}: unknown key ${k}`);
      else if (extra && typeof extra === 'object') out.push(...validate(extra, v, `${path}/${k}`));
    }
  }
  return out;
}

/** The 1-based line of a key in a JSON text, or 1. */
const lineOf = (text, key) => {
  const i = text.split('\n').findIndex((l) => l.trimStart().startsWith(`"${key}":`));
  return i + 1 || 1;
};

/**
 * A script's words: string literals, numbers, identifiers and the names it calls, with
 * comments dropped. Enough of Rhai's lexis for the gate; the kernel's parser judges the rest.
 */
export function lex(source) {
  const strings = [];
  const numbers = [];
  const words = [];
  const calls = [];
  const code = source
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\n]*/g, ' ')
    .replace(/"((?:[^"\\]|\\.)*)"/g, (_, s) => {
      strings.push(s);
      return ' "" ';
    });
  for (const m of code.matchAll(/[A-Za-z_][A-Za-z0-9_]*|\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?/g)) {
    const w = m[0];
    if (/^\d/.test(w)) numbers.push(w);
    else if (/^\s*\(/.test(code.slice(m.index + w.length))) calls.push(w);
    else words.push(w);
  }
  return { strings, numbers, words, calls };
}

/**
 * Every call of a window function in a script, with its arguments as written (comments dropped,
 * string literals kept, split at the commas outside parentheses and strings).
 */
export function windowCalls(source) {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, ' ');
  const calls = [];
  const names = Object.keys(WINDOW_FUNCTIONS).join('|');
  for (const m of code.matchAll(new RegExp(`\\b(${names})\\s*\\(`, 'g'))) {
    const args = [];
    let depth = 0;
    let arg = '';
    let i = m.index + m[0].length;
    for (; i < code.length; i++) {
      const c = code[i];
      if (c === '"') {
        const end = code.indexOf('"', i + 1);
        arg += code.slice(i, end + 1);
        i = end;
      } else if (c === '(') {
        depth++;
        arg += c;
      } else if (c === ')' && depth > 0) {
        depth--;
        arg += c;
      } else if (c === ')' || (c === ',' && depth === 0)) {
        args.push(arg.trim());
        arg = '';
        if (c === ')') break;
      } else arg += c;
    }
    calls.push({ fn: m[1], args: args.filter((a, k) => a !== '' || k < args.length - 1) });
  }
  return calls;
}

/** The string a literal argument writes, or null for any other expression. */
const literal = (a) => (/^"[^"\\]*"$/.test(a ?? '') ? a.slice(1, -1) : null);

/** What a script does with its windows that its interface does not allow. */
function windowProblems(ex, source) {
  const out = [];
  const windows = ex.windows ?? {};
  if (Object.keys(windows).length > MAX_WINDOWS) {
    out.push(`/windows: more than ${MAX_WINDOWS}`);
  }
  for (const w of Object.keys(windows)) {
    if (!/^[a-z][A-Za-z0-9]*$/.test(w)) out.push(`/windows: ${w} is not a camelCase name`);
  }
  const kept = new Set();
  for (const { fn, args } of windowCalls(source)) {
    const w = literal(args[0]);
    if (w === null) {
      out.push(`.rhai: ${fn}() names its window by a string`);
      continue;
    }
    const cols = windows[w];
    if (!cols) {
      out.push(`.rhai: window "${w}" is not declared`);
      continue;
    }
    const { arity, columns } = WINDOW_FUNCTIONS[fn];
    if (fn === 'keep') {
      kept.add(w);
      if (args.length % 2 === 0) out.push(`.rhai: keep("${w}") pairs every column with a value`);
      const named = args.slice(1).filter((_, k) => k % 2 === 0).map(literal);
      for (const [k, c] of named.entries()) {
        if (c === null) out.push(`.rhai: keep("${w}") names each column by a string`);
        else if (!cols.includes(c)) out.push(`.rhai: window "${w}" has no column "${c}"`);
        else if (named.indexOf(c) !== k) out.push(`.rhai: keep("${w}") names "${c}" twice`);
      }
      for (const c of cols) {
        if (!named.includes(c)) out.push(`.rhai: keep("${w}") misses the column "${c}"`);
      }
      continue;
    }
    if (args.length !== arity) out.push(`.rhai: ${fn}("${w}") takes ${arity} arguments`);
    for (const k of columns) {
      const c = literal(args[k]);
      if (c === null || !cols.includes(c)) {
        out.push(`.rhai: ${fn}("${w}") names no column of the window at argument ${k + 1}`);
      }
    }
  }
  for (const w of Object.keys(windows)) {
    if (!kept.has(w)) out.push(`.rhai: window "${w}" is declared and never kept`);
  }
  return out;
}

/** What a script names that its interface does not declare, and the other way round. */
export function scriptProblems(ex, source, thresholds) {
  const out = [];
  const { strings, numbers, words, calls } = lex(source);
  const constants = new Set(ex.constants);
  const variables = new Set([...ex.signals, ...Object.keys(ex.state), 't']);
  const named = new Set([...ex.phases, ...ex.gauges, ...ex.faults]);
  const windows = Object.entries(ex.windows ?? {});
  const allowed = new Set([...named, ...windows.flat(2)]);
  for (const n of ex.constants) {
    if (!thresholds.has(n)) out.push(`/constants: no content/thresholds/${n}.json`);
  }
  for (const k of Object.keys(ex.state)) {
    if (!/^[a-z][A-Za-z0-9]*$/.test(k)) out.push(`/state: ${k} is not a camelCase name`);
    if (ex.signals.includes(k)) out.push(`/state: ${k} is also a signal`);
  }
  for (const p of Object.values(ex.state)) {
    if (typeof p === 'string' && !ex.phases.includes(p)) out.push(`/state: ${p} is not a phase`);
  }
  for (const n of new Set(numbers)) {
    if (!LITERALS.has(n)) out.push(`.rhai: the number ${n} belongs in a threshold file`);
  }
  for (const c of new Set(calls)) {
    if (!HOST_FUNCTIONS.includes(c) && !KEYWORDS.has(c)) {
      out.push(`.rhai: ${c}() is no host function`);
    }
  }
  for (const w of new Set(words)) {
    if (w === 'let' || w === 'const' || w === 'fn' || w === 'import') {
      out.push(`.rhai: ${w} is not allowed; declare state in the interface`);
    } else if (/^[A-Z][A-Z0-9_]*$/.test(w)) {
      if (!constants.has(w)) out.push(`.rhai: ${w} is not in constants`);
    } else if (!variables.has(w) && !KEYWORDS.has(w)) {
      out.push(`.rhai: ${w} is not declared`);
    }
  }
  for (const s of new Set(strings)) if (!allowed.has(s)) out.push(`.rhai: "${s}" is not declared`);
  const used = new Set(words);
  for (const n of [...ex.constants, ...ex.signals, ...Object.keys(ex.state)]) {
    if (!used.has(n)) out.push(`.rhai: ${n} is declared and never used`);
  }
  for (const n of named) {
    if (!strings.includes(n)) out.push(`.rhai: "${n}" is declared and never used`);
  }
  return [...out, ...windowProblems(ex, source)];
}

/**
 * Reads and checks the tree under `root`/content. Returns every definition with the file and
 * line it comes from, and every problem found (an empty list when the tree holds).
 */
export function loadContent(root = ROOT, options = {}) {
  const dir = join(root, 'content');
  const errors = [];
  const thresholds = [];
  const exercises = [];
  const budgets = [];
  const quality = [];
  const sources = [];
  const pending = [];
  if (!existsSync(dir)) {
    const catalogue = { namespaces: [], errors: [] };
    return { thresholds, exercises, budgets, quality, sources, pending, catalogue,
      errors: ['content/ is missing'] };
  }
  for (const entry of readdirSync(dir).sort()) {
    // content/i18n is the message catalogue (ADR 0014), and content/postpartum a programme whose
    // words are LocalizedText; scripts/i18n.mjs reads both below.
    if (entry === 'schema' || entry === 'i18n' || entry === 'postpartum'
      || `content/${entry}` === SOURCES) continue;
    if (!KINDS[entry] || !statSync(join(dir, entry)).isDirectory()) {
      errors.push(`content/${entry}: not a kind of definition (${Object.keys(KINDS).join(', ')})`);
    }
  }
  for (const [kind, { schema: name, key }] of Object.entries(KINDS)) {
    const schemaPath = join(dir, 'schema', `${name}.schema.json`);
    if (!existsSync(schemaPath)) {
      errors.push(`content/schema/${name}.schema.json is missing`);
      continue;
    }
    const schema = JSON.parse(readFileSync(schemaPath, 'utf8'));
    const folder = join(dir, kind);
    const files = existsSync(folder) ? readdirSync(folder).sort() : [];
    for (const file of files) {
      const path = `content/${kind}/${file}`;
      const script = kind === 'exercises' && file.endsWith('.rhai');
      if (script) {
        if (!files.includes(file.replace(/\.rhai$/, '.json'))) {
          errors.push(`${path}: no interface ${file.replace(/\.rhai$/, '.json')} beside it`);
        }
        continue;
      }
      if (!file.endsWith('.json')) {
        errors.push(`${path}: not a definition of ${kind}`);
        continue;
      }
      const text = readFileSync(join(folder, file), 'utf8');
      let data;
      try {
        data = JSON.parse(text);
      } catch (e) {
        errors.push(`${path}: ${e.message}`);
        continue;
      }
      const problems = validate(schema, data);
      if (key && data?.[key] !== file.slice(0, -5)) {
        problems.push(`/${key}: must equal the file name`);
      }
      if (!key && !QUALITY_ID.test(file.slice(0, -5))) {
        problems.push(': not named <exercise>.<gauge>.json');
      }
      errors.push(...problems.map((p) => `${path}${/^[/:]/.test(p) ? '' : ' '}${p}`));
      if (problems.length) continue;
      if (kind === 'thresholds') {
        thresholds.push({ ...data, path, line: lineOf(text, 'value') });
        continue;
      }
      if (kind === 'budgets') {
        budgets.push({ ...data, path, line: lineOf(text, 'value') });
        continue;
      }
      if (kind === 'quality') {
        quality.push({ ...data, id: file.slice(0, -5), path });
        continue;
      }
      const scriptPath = path.replace(/\.json$/, '.rhai');
      if (!existsSync(join(root, scriptPath))) {
        errors.push(`${path}: no script ${scriptPath}`);
        continue;
      }
      const source = readFileSync(join(root, scriptPath), 'utf8');
      exercises.push({ ...data, path, script: scriptPath, source, line: lineOf(text, 'id') });
    }
  }
  const names = new Set(thresholds.map((t) => t.name));
  for (const ex of exercises) {
    errors.push(...scriptProblems(ex, ex.source, names).map((p) =>
      (p.startsWith('.rhai') ? `${ex.script}${p.slice(5)}` : `${ex.path}${p}`)));
  }
  const evidence = { budgets, quality, sources, pending };
  errors.push(...evidenceProblems(root, evidence, exercises, options));
  const catalogue = loadCatalogue(root);
  errors.push(...catalogue.errors);
  return { thresholds, exercises, ...evidence, catalogue, errors };
}

/** The gauges an exercise interface declares with a quantity (the Rhai side of I007), by id. */
const declaredGauges = (exercises) => exercises.flatMap((ex) => ex.gauges
  .filter((g) => g && typeof g === 'object' && g.quantity).map((g) => `${ex.id}.${g.name}`));

/** Reads content/sources.json into `sources`, and returns what is wrong with the budgets, the
 *  quality files and the gauges: see the head of this file. */
function evidenceProblems(root, { budgets, quality, sources, pending }, exercises, options) {
  const out = [];
  const path = join(root, SOURCES);
  if (existsSync(path)) {
    const schemaPath = join(root, 'content/schema/sources.schema.json');
    let data = null;
    try {
      data = JSON.parse(readFileSync(path, 'utf8'));
    } catch (e) {
      out.push(`${SOURCES}: ${e.message}`);
    }
    if (data && !existsSync(schemaPath)) out.push('content/schema/sources.schema.json is missing');
    else if (data) {
      const problems = validate(JSON.parse(readFileSync(schemaPath, 'utf8')), data);
      out.push(...problems.map((p) => `${SOURCES}${p}`));
      if (!problems.length) sources.push(...data.sources);
    }
  } else if (budgets.length) out.push(`${SOURCES} is missing; every budget cites it`);
  const ids = new Set(sources.map((x) => x.id));
  if (ids.size !== sources.length) out.push(`${SOURCES}: an id repeats`);
  for (const b of budgets) {
    for (const id of b.sources) {
      if (id === PENDING) pending.push(b.name);
      else if (!ids.has(id)) out.push(`${b.path}/sources: no source ${id} in ${SOURCES}`);
    }
    if (TIER_OF[b.quantity] !== b.tier) {
      out.push(`${b.path}/tier: ${b.quantity} is tier ${TIER_OF[b.quantity]}, not ${b.tier}`);
    }
  }
  const budget = new Map(budgets.map((b) => [b.name, b]));
  // While measuring, the files are about to be rewritten: only their budgets are judged.
  const measuring = options.measuring === true;
  const corpus = quality.length && !measuring ? options.corpus ?? corpusHash(root) : null;
  const recordPath = join(root, RECORD);
  const record = options.record
    ?? (existsSync(recordPath) ? JSON.parse(readFileSync(recordPath, 'utf8')).gauges : {});
  for (const q of quality) {
    const b = budget.get(q.budget);
    if (!b) out.push(`${q.path}/budget: no content/budgets/${q.budget}.json`);
    if (measuring) continue;
    for (const fps of Object.keys(q.byFps)) {
      if (!(Number(fps) > 0)) out.push(`${q.path}/byFps: ${fps} is not a pose rate`);
    }
    const derivedFps = b ? minFpsOf(q.byFps, b.value) : q.minFps;
    if (derivedFps !== q.minFps) {
      out.push(`${q.path}/minFps: ${q.minFps}, but its errors and ${q.budget} (${b.value}) give `
        + `${derivedFps}; run node scripts/quality.mjs`);
    }
    if (q.corpus !== corpus) {
      out.push(`${q.path}/corpus: measured on ${q.corpus}, the harness is now ${corpus}; `
        + 'run node scripts/quality.mjs');
    }
    const r = record[q.id];
    if (!r) {
      out.push(`${q.path}: not in ${RECORD}; run node scripts/quality.mjs --record`);
    } else if ((q.minFps ?? Infinity) > (r.minFps ?? Infinity) * GROWTH && !r.because) {
      out.push(`${q.path}/minFps: ${q.minFps ?? 'none'}, grown past the recorded `
        + `${r.minFps ?? 'none'} by more than ${GROWTH}x; write the reason as \`because\` in `
        + `${RECORD}, or fix what grew it`);
    }
  }
  const measured = new Set(quality.map((q) => q.id));
  for (const id of [...declaredGauges(exercises), ...(options.gauges ?? [])]) {
    if (!measured.has(id)) out.push(`content/quality/${id}.json is missing: a gauge is shown `
      + 'only with its measured accuracy; run node scripts/quality.mjs');
  }
  return out;
}

/** Which exercises read a threshold, by threshold name. */
export function usedBy(exercises) {
  const out = {};
  for (const ex of exercises) for (const n of ex.constants) (out[n] ??= []).push(ex.id);
  return out;
}

/** A number as a Rust f64 literal. */
const f64 = (v) => (Number.isInteger(v) ? `${v}.0` : String(v));
const str = (s) => JSON.stringify(s);
const HEADER = ['Generated by scripts/content.mjs from content/ (ADR 0012); do not edit.',
  '`node scripts/content.mjs --write` rewrites it; `--check` refuses a hand edit.'];

/** crates/kernel/src/content.rs: every script and its interface, embedded in the kernel. */
export function rustSource({ thresholds, exercises }) {
  const value = new Map(thresholds.map((t) => [t.name, t.value]));
  const list = (xs) => `&[${xs.map(str).join(', ')}]`;
  const state = (v) => (typeof v === 'number' ? `Value::Number(${f64(v)})`
    : typeof v === 'boolean' ? `Value::Flag(${v})` : `Value::Text(${str(v)})`);
  return [
    ...HEADER.map((l) => `//! ${l}`),
    '',
    'use crate::scripts::{Definition, Value};',
    '',
    '/// Every exercise script, in the order of its id.',
    'pub const DEFINITIONS: &[Definition] = &[',
    ...exercises.map((ex) => [
      '    Definition {',
      `        id: ${str(ex.id)},`,
      `        source: include_str!("../../../${ex.script}"),`,
      '        constants: &[',
      ...ex.constants.map((n) => `            (${str(n)}, ${f64(value.get(n))}),`),
      '        ],',
      `        signals: ${list(ex.signals)},`,
      '        state: &[',
      ...Object.entries(ex.state).map(([k, v]) => `            (${str(k)}, ${state(v)}),`),
      '        ],',
      `        phases: ${list(ex.phases)},`,
      `        gauges: ${list(ex.gauges)},`,
      `        faults: ${list(ex.faults)},`,
      `        windows: &[${Object.entries(ex.windows ?? {})
        .map(([w, cols]) => `(${str(w)}, ${list(cols)})`).join(', ')}],`,
      '    },',
    ].join('\n')),
    '];',
    '',
  ].join('\n');
}

/** src/content/generated.ts: every definition imported into the app, in file order. */
export function tsSource({ thresholds, exercises, budgets = [], quality = [], sources = [] }) {
  const id = (p) => p.replace(/^content\//, '').replace(/\.json$/, '').replace(/\W/g, '_');
  // The attribute is for Node, which loads this module unbundled under Playwright.
  const imports = [...thresholds, ...exercises, ...budgets, ...quality].map((d) =>
    `import ${id(d.path)} from '../../${d.path}' with { type: 'json' };`);
  const evidence = sources.length ? [`import sources from '../../${SOURCES}' with { type: 'json' };`]
    : [];
  return [
    ...HEADER.map((l) => `// ${l}`),
    ...imports,
    ...evidence,
    'import type {',
    '  BudgetFile, ExerciseFile, QualityFile, SourceFile, ThresholdFile,',
    "} from './types';",
    '',
    '/** Every threshold file, in the order of its name. */',
    'export const THRESHOLD_LIST = [',
    ...thresholds.map((t) => `  ${id(t.path)},`),
    '] as ThresholdFile[];',
    '',
    '/** Every exercise interface, in the order of its id. */',
    'export const EXERCISE_LIST = [',
    ...exercises.map((e) => `  ${id(e.path)},`),
    '] as ExerciseFile[];',
    '',
    '/** Every error budget, in the order of its name. */',
    'export const BUDGET_LIST = [',
    ...budgets.map((b) => `  ${id(b.path)},`),
    '] as BudgetFile[];',
    '',
    '/** Every gauge\'s measured accuracy, by the gauge\'s id, in its order. */',
    'export const QUALITY_LIST: Array<[string, QualityFile]> = [',
    ...quality.map((q) => `  [${str(q.id)}, ${id(q.path)} as QualityFile],`),
    '];',
    '',
    '/** Every source a budget may cite. */',
    `export const SOURCE_LIST = ${sources.length ? 'sources.sources' : '[]'} as SourceFile[];`,
    '',
  ].join('\n');
}

/** The derived files as they must read, by path. */
export const derived = (content) => ({
  [RUST_OUT]: rustSource(content),
  [TS_OUT]: tsSource(content),
  ...(content.catalogue ? i18nDerived(content.catalogue) : {}),
});

/** Derived files that differ from what the tree gives. */
export function stale(root, content) {
  return Object.entries(derived(content)).filter(([p, text]) =>
    !existsSync(join(root, p)) || readFileSync(join(root, p), 'utf8') !== text).map(([p]) => p);
}

export function main(argv, root = process.env.CONTENT_ROOT || ROOT, log = console,
  options = {}) {
  const content = loadContent(root, options);
  const { thresholds, exercises, errors } = content;
  if (!errors.length && argv.includes('--write')) {
    for (const [p, text] of Object.entries(derived(content))) writeFileSync(join(root, p), text);
  }
  if (!errors.length && argv.includes('--check')) {
    for (const p of stale(root, content)) {
      errors.push(`${p}: stale or edited by hand; run node scripts/content.mjs --write`);
    }
  }
  if (errors.length) {
    for (const e of errors) log.error(`content: ${e}`);
    log.error(`content: ${errors.length} problem(s); see ADR 0012 and content/schema/`);
    return 1;
  }
  const { budgets, quality, sources, pending } = content;
  const { namespaces } = content.catalogue;
  const keys = namespaces.reduce((n, ns) => n + Object.keys(ns.messages).length, 0);
  log.log(`content: ${thresholds.length} threshold(s), ${exercises.length} exercise(s), `
    + `${budgets.length} budget(s), ${quality.length} quality file(s), ${sources.length} source(s), `
    + `${keys} message(s) in ${namespaces.length} namespace(s)`
    + `${argv.includes('--check') ? '; the tree holds' : ''}`);
  for (const name of pending) log.log(`content: ${name} still cites ${PENDING}`);
  if (!argv.includes('--check') && !argv.includes('--write')) {
    for (const t of thresholds) log.log(`  ${t.name} = ${t.value} ${t.unit}  ${t.path}:${t.line}`);
    for (const e of exercises) log.log(`  ${e.id}  ${e.script}`);
    for (const b of budgets) {
      log.log(`  ${b.name} = ${b.value} ${b.unit} (${b.mode}, ${b.quantity})  `
        + `${b.sources.join(', ')}  ${b.path}:${b.line}`);
    }
    for (const q of quality) log.log(`  ${q.id}  ${q.budget}  from ${q.minFps ?? 'no'} fps`);
  }
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
