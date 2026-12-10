#!/usr/bin/env node
// The existence gate (owner order 2026-12-05 and 2026-12-10: "je to tested? documented? na github
// pages? vysvetleno v ui? ma to mcp? api? je to v landing? pokud ne, tak pokracuj"). It reads the
// existence matrix (scripts/existence.mjs) and refuses, ratcheted against the committed baseline
// of the gaps that existed when the gate came (scripts/gates/existence-baseline.json):
//   - a gap the baseline does not list: a new feature, or a feature that lost its evidence
//   - a baseline entry that is no longer a gap: write the smaller baseline down (--shrink)
//   - a baseline that grew against the base commit (EXISTENCE_BASE, else COVERAGE_BASE, else the
//     merge base with origin/main): the list only ever shrinks
//   - a baseline entry naming no feature or no column
//   - a record whose `## Existence` declaration is malformed or has no reason, a "not
//     applicable" cell that has evidence after all, a record that names no place (`- Opens:`)
// Without a build (dist/) the columns that read it (deployed, landing) are not judged, and said.
// Every "not applicable" declaration is listed in every run, with its reason.
//
// usage: node scripts/gates/existence.mjs [--root <dir>] [--shrink | --init] [--self-test]
//        --init writes the first baseline and refuses when one exists
//        exit 0 holds, 1 refused
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { BASELINE, BUILT, COLUMNS, gapsOf, matrix, readBaseline } from '../existence.mjs';
import { report, ROOT, shell } from './lib.mjs';

/** The baseline at the base commit, or null when there is none (the gate's own first change). */
export function baseBaseline(run, env = process.env) {
  let base = env.EXISTENCE_BASE || env.COVERAGE_BASE;
  if (!base) {
    const mb = run(['git', 'merge-base', 'HEAD', 'origin/main']);
    base = mb.status === 0 ? mb.stdout.trim() : '';
  }
  if (!base) return null;
  const shown = run(['git', 'show', `${base}:${BASELINE}`]);
  if (shown.status !== 0) return null;
  try {
    return JSON.parse(shown.stdout).gaps ?? {};
  } catch {
    return null;
  }
}

const pairs = (gaps) => Object.entries(gaps).flatMap(([f, cols]) => cols.map((c) => `${f}:${c}`));

/** The findings of the gate on a matrix, its baseline and the baseline at the base commit. */
export function judge(m, baseline, before) {
  const findings = [];
  const judged = (col) => m.built === 'dist' || !BUILT.includes(col);
  const ids = new Set(m.rows.map((r) => r.id));
  const now = new Set(pairs(gapsOf(m)));
  const listed = new Set(pairs(baseline));
  for (const r of m.rows) {
    for (const e of r.errors) findings.push({ path: r.path, message: e });
    for (const c of COLUMNS) {
      const cell = r.cells[c];
      if (cell.state === 'gap' && !listed.has(`${r.id}:${c}`)) {
        findings.push({ path: r.path, message: `${c}: a new gap (${cell.looked}); give it its `
          + 'evidence, or declare it not applicable with a reason under ## Existence' });
      }
    }
  }
  for (const p of listed) {
    const [id, col] = p.split(':');
    if (!ids.has(id) || !COLUMNS.includes(col)) {
      findings.push({ path: BASELINE, message: `${p} names no feature or no column` });
    } else if (judged(col) && !now.has(p)) {
      findings.push({ path: BASELINE, message: `${p} is no longer a gap; write the smaller `
        + 'baseline down: node scripts/gates/existence.mjs --shrink' });
    }
  }
  if (before) {
    const was = new Set(pairs(before));
    for (const p of listed) {
      if (!was.has(p)) findings.push({ path: BASELINE, message: `${p} was added: the baseline only shrinks` });
    }
  }
  return findings;
}

/** The baseline written: the gaps of today that it already lists; never one more. */
export function shrunk(m, baseline) {
  const now = gapsOf(m);
  const judged = (col) => m.built === 'dist' || !BUILT.includes(col);
  const out = {};
  for (const [id, cols] of Object.entries(baseline)) {
    const keep = cols.filter((c) => (judged(c) ? (now[id] ?? []).includes(c) : true));
    if (keep.length) out[id] = keep;
  }
  return out;
}

const DESCRIPTION = 'The gaps of the existence matrix (scripts/existence.mjs) the gate '
  + 'scripts/gates/existence.mjs tolerates: each pair feature:column is a capability that is not yet '
  + 'tested, documented, deployed, explained, on the landing, served by the API or MCP, or verified '
  + 'on production. The list only shrinks; write it with --shrink, never by hand.';

/** Writes the baseline, one feature a line, in id order. */
export function writeBaseline(root, gaps) {
  const lines = Object.entries(gaps).sort(([a], [b]) => a.localeCompare(b))
    .map(([id, cols]) => `    ${JSON.stringify(id)}: ${JSON.stringify(cols).replace(/,/g, ', ')}`);
  writeFileSync(join(root, BASELINE), `{\n  "description": ${JSON.stringify(DESCRIPTION)},\n`
    + `  "gaps": {${lines.length ? `\n${lines.join(',\n')}\n  ` : ''}}\n}\n`);
}

/** Prints every "not applicable" declaration with its reason (listed in every run). */
export function declarations(m) {
  return m.rows.flatMap((r) => COLUMNS.filter((c) => r.cells[c].state === 'na')
    .map((c) => `not applicable: ${r.id} ${c}: ${r.cells[c].reason}`));
}

/** The whole gate on a tree. */
export function check(root, run = shell(root), env = process.env) {
  const m = matrix(root);
  const stale = m.rows.flatMap((r) => COLUMNS.filter((c) => r.cells[c].state === 'na'
    && r.cells[c].evidence.length).map((c) => ({ path: r.path,
    message: `${c} is declared not applicable but has evidence: drop the declaration` })));
  return { m, findings: [...judge(m, readBaseline(root).gaps ?? {}, baseBaseline(run, env)),
    ...stale] };
}

// ---------------------------------------------------------------------------------------------
// Self-test: a fixture repository with two features and a build, broken one way at a time.

const FEATURE = (id, extra = '') => `---\nschema: feature/v1\nid: ${id}\nkind: feature\n`
  + `short_title: ${id}\nheadline: The ${id} headline.\nsummary: The ${id} summary.\n`
  + `status: stable\ndomain: training\ndocs: [docs/${id}.md]\ntags: [${id}]\n---\n\n`
  + `## What it does\n\nIt is tested in \`tests/unit/${id}.test.ts\`.\n\n## On the landing\n\n`
  + `- Opens: \`app/#/${id}\`\n${extra}`;

const quote = (xs) => xs.map((x) => `'${x}'`).join(', ');
/** An API contract (src/api/schema.ts) with a resource per [id, features], as the real one reads. */
export const SCHEMA = (resources, catalogue = []) => 'export const CATALOGUE_FEATURES: '
  + `readonly string[] = [${quote(catalogue)}];\nexport const ENDPOINTS: readonly Endpoint[] = [\n`
  + resources.map(([id, features, item]) => `  { id: '${id}', schema: 'Row', key: 'id',`
    + `${item ? ` item: '${item}',` : ''} sources: [],\n    features: [${quote(features)}] },\n`)
    .join('') + '];\n';
/** The MCP tools (src/api/tools.ts): the replay's features. */
export const TOOLS = (replay = []) => `export const REPLAY_FEATURES: readonly string[] = [${
  quote(replay)}];\n`;

/** A fixture tree in which every cell of `alpha` holds and `beta` lacks only api and mcp. */
export function fixture(change = {}) {
  const root = mkdtempSync(join(tmpdir(), 'boxer-existence-'));
  const routes = ['alpha', 'beta'];
  const page = `<html><body><section id="funkce">${routes.map((r) =>
    `<a href="/app/#/${r}">x</a>`).join('')}</section></body></html>`;
  const files = {
    '.ai/repo/features/alpha.md': FEATURE('alpha'),
    '.ai/repo/features/beta.md': FEATURE('beta'),
    'docs/alpha.md': 'The alpha feature, at #/alpha.\n',
    'docs/beta.md': 'The beta feature, at #/beta.\n',
    'tests/unit/alpha.test.ts': "import { x } from '../../src/ui/alpha';\n",
    'tests/unit/beta.test.ts': "import { x } from '../../src/ui/beta';\n",
    'tests/e2e/alpha.spec.ts': "await page.goto('app/#/alpha');\n",
    'tests/e2e/beta.spec.ts': "await page.goto('app/#/beta');\n",
    'tests/e2e/prod.spec.ts': 'for (const r of ROUTES) await page.goto(r.path);\n',
    'src/ui/routes.ts': routes.map((r) => `{ path: '/${r}' },`).join('\n'),
    'src/ui/places.ts': `import { renderAlpha } from './alpha';\nimport { renderBeta } from './beta';\n`
      + "const VIEWS = {\n  '/alpha': renderAlpha,\n  '/beta': renderBeta,\n};\n",
    'src/ui/alpha.ts': '<div data-testid="explain-alpha"></div>',
    'src/ui/beta.ts': '<div data-testid="beta-guide"></div>',
    'src/api/schema.ts': SCHEMA([['alpha', ['alpha']]]),
    'src/api/tools.ts': TOOLS(),
    'dist/index.html': page,
    'dist/en/index.html': page.replaceAll('/app/', '/en/app/'),
    'dist/app/index.html': '<html></html>',
    'dist/en/app/index.html': '<html></html>',
    'dist/assets/app.js': routes.map((r) => `path:"/${r}"`).join(','),
    [BASELINE]: JSON.stringify({ gaps: { beta: ['api', 'mcp'] } }),
    ...change,
  };
  for (const [p, content] of Object.entries(files)) {
    if (content === null) continue;
    mkdirSync(dirname(join(root, p)), { recursive: true });
    writeFileSync(join(root, p), content);
  }
  return root;
}

/** A runner whose git answers come from `base` (the baseline at the base commit, or none). */
const gitWith = (base) => ([, sub]) => (sub === 'merge-base' ? { status: 0, stdout: 'abc\n' }
  : base ? { status: 0, stdout: JSON.stringify({ gaps: base }) } : { status: 128, stdout: '' });

const NA_API = '\n## Existence\n\n- api: not applicable, beta is a gesture the camera reads and has no data to serve\n';

/** Each way a change breaks the matrix or its ratchet, and the finding it must give. */
export const BREAKAGES = [
  ['a feature without a unit test', { 'tests/unit/alpha.test.ts': null,
    '.ai/repo/features/alpha.md': FEATURE('alpha').replace('tests/unit/alpha.test.ts', 'x') },
  'unit: a new gap'],
  ['a feature without an e2e spec', { 'tests/e2e/alpha.spec.ts': null }, 'e2e: a new gap'],
  ['a feature no document names', { 'docs/alpha.md': 'Nothing here.\n' }, 'docs: a new gap'],
  ['a declared document that is missing', { 'docs/alpha.md': null }, 'declared document(s) missing'],
  ['a route the build lacks', { 'dist/assets/app.js': 'path:"/beta"' }, 'deployed: a new gap'],
  ['a view that explains nothing', { 'src/ui/alpha.ts': '<div></div>' }, 'explained: a new gap'],
  ['a landing without its link', { 'dist/en/index.html': '<html></html>' }, 'landing: a new gap'],
  ['a resource that no longer serves the feature', { 'src/api/schema.ts': SCHEMA([['alpha', []]]) },
    'api: a new gap'],
  ['the API contract taken away', { 'src/api/schema.ts': null }, 'api: a new gap'],
  ['the MCP tools taken away', { 'src/api/tools.ts': null }, 'mcp: a new gap'],
  ['production that visits no route', { 'tests/e2e/prod.spec.ts': "await page.goto('./');\n" },
    'prod: a new gap'],
  ['a gap that closed but stays listed', { 'src/api/schema.ts': SCHEMA([['alpha', ['alpha']],
    ['beta', ['beta']]]) }, 'beta:api is no longer a gap'],
  ['a baseline entry naming nothing', { [BASELINE]: JSON.stringify({ gaps: { beta: ['api', 'mcp'],
    gamma: ['api'] } }) }, 'gamma:api names no feature or no column'],
  ['a not-applicable without a reason', { '.ai/repo/features/beta.md': `${FEATURE('beta')}`
    + '\n## Existence\n\n- api: not applicable\n' }, 'needs a written reason'],
  ['a not-applicable for no column', { '.ai/repo/features/beta.md': `${FEATURE('beta')}`
    + '\n## Existence\n\n- apis: not applicable, the reason is long enough here\n' },
  'names no column "apis"'],
  ['a not-applicable cell that has evidence', { '.ai/repo/features/alpha.md': FEATURE('alpha')
    + '\n## Existence\n\n- api: not applicable, alpha would have no data to serve at all\n' },
  'api is declared not applicable but has evidence'],
  ['a not-applicable MCP cell a tool serves', { 'src/api/tools.ts': TOOLS(['beta']),
    '.ai/repo/features/beta.md': `${FEATURE('beta')}\n## Existence\n\n- mcp: not applicable, `
      + 'beta is a gesture the camera reads and has no data\n' },
  'mcp is declared not applicable but has evidence'],
  ['a record that names no place', { '.ai/repo/features/beta.md': FEATURE('beta')
    .replace(/## On the landing[\s\S]*$/, '') }, 'names no place'],
];

/** Proves the gate on fixtures: the clean tree holds, each breakage is refused by name. */
export function selfTest(log = console.log) {
  const failures = [];
  const attempt = (name, change, want, base = { beta: ['api', 'mcp'] }) => {
    const root = fixture(change);
    const got = check(root, gitWith(base), {}).findings.map((f) => f.message);
    rmSync(root, { recursive: true, force: true });
    if (want === null) {
      if (got.length) failures.push(`${name}: refused (${got.join('; ')})`);
      else log(`held: ${name}`);
    } else if (!got.some((m) => m.includes(want))) failures.push(`${name}: not refused (${got})`);
    else log(`refused: ${name}`);
  };
  attempt('the clean fixture', {}, null);
  attempt('the clean fixture, the gate\'s first change (no baseline at the base)', {}, null, null);
  attempt('a declared not-applicable cell, listed', { '.ai/repo/features/beta.md':
    `${FEATURE('beta')}${NA_API}`, [BASELINE]: JSON.stringify({ gaps: { beta: ['mcp'] } }) }, null);
  attempt('the baseline grew against the base', { [BASELINE]: JSON.stringify({ gaps: {
    alpha: ['api'], beta: ['api', 'mcp'] } }), 'src/api/schema.ts': SCHEMA([]) },
  'alpha:api was added: the baseline only shrinks');
  for (const [name, change, want] of BREAKAGES) attempt(name, change, want);
  // Without a build the built columns are not judged: their entries are neither stale nor new.
  const bare = fixture({ 'dist/index.html': null, 'dist/en/index.html': null,
    [BASELINE]: JSON.stringify({ gaps: { alpha: ['landing'], beta: ['api', 'mcp'] } }) });
  const unbuilt = check(bare, gitWith({ alpha: ['landing'], beta: ['api', 'mcp'] }), {}).findings;
  rmSync(bare, { recursive: true, force: true });
  if (unbuilt.length) failures.push(`without a build: refused (${unbuilt.map((f) => f.message)})`);
  else log('held: without a build, the built columns wait');
  // --shrink drops what closed and never adds what opened.
  const m = { built: 'dist', rows: [{ id: 'beta', cells: Object.fromEntries(COLUMNS.map((c) =>
    [c, { state: c === 'mcp' || c === 'unit' ? 'gap' : 'ok' }])) }] };
  const s = JSON.stringify(shrunk(m, { beta: ['api', 'mcp'] }));
  if (s !== JSON.stringify({ beta: ['mcp'] })) failures.push(`--shrink wrote ${s}`);
  else log('held: --shrink drops what closed and adds nothing');
  return failures;
}

export function main(argv, env = process.env) {
  if (argv.includes('--self-test')) {
    const failures = selfTest();
    for (const f of failures) console.error(f);
    console.log(`existence self-test: ${failures.length ? 'FAILED' : 'every breakage refused'}`);
    return failures.length ? 1 : 0;
  }
  const i = argv.indexOf('--root');
  const root = i >= 0 ? argv[i + 1] : ROOT;
  const { m, findings } = check(root, shell(root), env);
  for (const line of declarations(m)) console.log(line);
  if (m.built !== 'dist') {
    console.log(`existence: no build (dist/); ${BUILT.join(' and ')} not judged`);
  }
  if (argv.includes('--init')) {
    if (existsSync(join(root, BASELINE))) {
      console.error(`existence: ${BASELINE} exists; it only shrinks (--shrink)`);
      return 1;
    }
    writeBaseline(root, gapsOf(m));
    console.log(`existence: wrote ${BASELINE} (${pairs(gapsOf(m)).length} gap(s))`);
    return 0;
  }
  if (argv.includes('--shrink')) {
    const next = shrunk(m, readBaseline(root).gaps ?? {});
    writeBaseline(root, next);
    console.log(`existence: wrote ${BASELINE} (${pairs(next).length} gap(s))`);
    return 0;
  }
  const open = pairs(gapsOf(m)).length;
  return report('existence', findings, `${m.rows.length} features, ${open} gap(s), each in the `
    + 'baseline; no new gap, none closed and still listed');
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main(process.argv.slice(2));
}
