#!/usr/bin/env node
// The existence matrix (owner order 2026-12-05, repeated 2026-12-10: a capability exists only when
// it is tested, documented, deployed, explained, shown, served and verified). One row per feature
// record of .ai/repo/features, one column per kind of evidence, every cell derived from the
// repository or the build and never typed. A cell is
//   ok   evidence found, each item a link (a spec, a document, a page of the site, an endpoint)
//   gap  nothing found; what was looked for is said
//   na   not applicable, declared in the feature record with its reason (`## Existence`)
//   ?    not judged here: the column reads the build and there is no dist/ (only `deployed` and
//        `landing`; the project page and the docs then read the committed baseline, which the
//        gate scripts/gates/existence.mjs holds equal to the build's own answer in CI)
//
// usage: node scripts/existence.mjs [--root <dir>] [--json]   the matrix, as text or JSON
//        exit 0; the gate is scripts/gates/existence.mjs
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { literals, namer } from './gates/sections.mjs';
import { ROOT } from './gates/lib.mjs';

/** The columns, in the order the matrix shows them. */
export const COLUMNS = ['unit', 'e2e', 'docs', 'deployed', 'explained', 'landing', 'api', 'mcp',
  'prod'];
/** The columns that read the build (dist/). */
export const BUILT = ['deployed', 'landing'];
/** The committed baseline of today's gaps (the gate's ratchet). */
export const BASELINE = 'scripts/gates/existence-baseline.json';
/**
 * The static API's contract and the MCP tools derived from it (ADR 0015), read as source so no
 * build is needed: each resource of ENDPOINTS names the features it serves.
 */
export const API_CONTRACT = 'src/api/schema.ts';
export const MCP_TOOLS = 'src/api/tools.ts';

const FEATURES = '.ai/repo/features';
const read = (root, p) => readFileSync(join(root, p), 'utf8');
const has = (root, p) => existsSync(join(root, p));
const files = (root, dir, keep) => (has(root, dir) ? readdirSync(join(root, dir)).sort()
  .filter((n) => keep(n) && statSync(join(root, dir, n)).isFile()).map((n) => `${dir}/${n}`) : []);
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** `needle` in `text` not followed by a word character or a hyphen (`#/k` is not `#/knihovna`). */
const names = (text, needle) => new RegExp(`${escape(needle)}(?![\\w-])`).test(text);

/** Top-level scalars and inline lists of a record's front matter. */
export function frontMatter(text) {
  const m = /^---\n([\s\S]*?)\n---/.exec(text);
  const out = {};
  for (const line of m ? m[1].split('\n') : []) {
    const kv = /^([A-Za-z_][\w-]*):\s*(.+)$/.exec(line);
    if (!kv) continue;
    const v = kv[2].trim();
    out[kv[1]] = v.startsWith('[') && v.endsWith(']')
      ? v.slice(1, -1).split(',').map((x) => x.trim()).filter(Boolean)
      : v.replace(/^(['"])(.*)\1$/, '$2');
  }
  return out;
}

/** The `- key: value` lines under a `## <heading>` of a record's body. */
export function block(body, heading) {
  const at = body.indexOf(`## ${heading}\n`);
  if (at < 0) return [];
  return body.slice(at + heading.length + 4).split(/\n#{1,6} /)[0].split('\n')
    .map((l) => /^- ([\w-]+): (.+)$/.exec(l.trim())).filter(Boolean)
    .map((m) => [m[1], m[2].trim().replace(/^(["`])(.*)\1$/, '$2')]);
}

/**
 * Where a feature is used, from its `- Opens:` line: the page of the site (`app/`, `projekt/`,
 * `` for the landing), the hash route of the app (`/akademie`) or the anchor of the page (`f-x`).
 */
export function parseOpens(opens) {
  if (!opens) return null;
  const [page, hash = ''] = opens.split('#');
  if (hash.startsWith('/')) return { opens, page, route: `/${hash.slice(1).split(/[/?]/)[0]}` };
  return { opens, page, anchor: hash.split('?')[0] || undefined };
}

/**
 * `- <column>: not applicable, <reason>` under `## Existence` declares a cell not applicable;
 * every other line there is an error (unknown column, no reason).
 */
export function notApplicable(body) {
  const na = {};
  const errors = [];
  for (const [col, text] of block(body, 'Existence')) {
    const m = /^not applicable\b[\s,;:—–-]*(.*)$/i.exec(text);
    if (!COLUMNS.includes(col)) errors.push(`## Existence names no column "${col}"`);
    else if (!m) errors.push(`## Existence: "${col}" must say "not applicable, <reason>"`);
    else if (m[1].trim().length < 12) errors.push(`## Existence: "${col}" needs a written reason`);
    else na[col] = m[1].trim();
  }
  return { na, errors };
}

/** Every feature record: its id, words, address, declared documents and declarations. */
export function features(root) {
  return files(root, FEATURES, (n) => n.endsWith('.md') && n !== 'README.md').map((path) => {
    const text = read(root, path);
    const meta = frontMatter(text);
    const body = text.replace(/^---\n[\s\S]*?\n---\n/, '');
    const list = (v) => (Array.isArray(v) ? v : v ? [v] : []);
    const { na, errors } = notApplicable(body);
    return {
      id: String(meta.id), path, title: String(meta.short_title ?? meta.title ?? meta.id),
      status: String(meta.status ?? ''), domain: String(meta.domain ?? ''),
      docs: list(meta.docs), tags: list(meta.tags), headline: String(meta.headline ?? ''),
      summary: String(meta.summary ?? ''), at: parseOpens(Object.fromEntries(block(body, 'On the landing')).Opens),
      text, na, errors,
    };
  }).filter((f) => frontMatter(f.text).kind === 'feature');
}

/** The repository paths a record names in backticks or links (`src/x.ts`, `tests/e2e/y.spec.ts`). */
export const namedPaths = (text) => [...new Set([...text.matchAll(
  /(?:\.\.\/)*((?:src|tests|scripts|docs|content|crates)\/[\w./-]+\.\w+)/g)].map((m) => m[1]))];

/** The src directories a record names (`src/workout/`): every module under one is its own. */
export const namedDirs = (text) => [...new Set([...text.matchAll(/`(src\/[\w/-]+\/)`/g)]
  .map((m) => m[1]))];

/** The src modules a test file imports, as repository paths without their extension. */
export const importsOf = (src) => [...src.matchAll(/from\s+'((?:\.\.\/)+src\/[^']+)'/g)]
  .map((m) => m[1].replace(/^(?:\.\.\/)+/, '').replace(/\.(?:ts|mjs|js|json)$/, ''));

const stem = (p) => p.replace(/\.(?:ts|mjs|js|json)$/, '');
const base = (p) => p.split('/').pop().replace(/\.(?:spec|test)\.ts$/, '');

/** The view module(s) of every app route, read from src/ui/places.ts VIEWS. */
export function viewModules(root) {
  const src = has(root, 'src/ui/places.ts') ? read(root, 'src/ui/places.ts') : '';
  const imports = Object.fromEntries([...src.matchAll(/import \{([^}]+)\} from '(\.[^']+)'/g)]
    .flatMap((m) => m[1].split(',').map((n) => [n.trim(), m[2]])));
  const at = (spec) => stem(join('src/ui', spec).replace(/\\/g, '/'));
  const out = {};
  const views = src.slice(src.indexOf('const VIEWS'), src.indexOf('\n};', src.indexOf('const VIEWS')));
  for (const m of views.matchAll(/^\s*'(\/[^']*)':\s*(.+)$/gm)) {
    const lazy = /import\('(\.[^']+)'\)/.exec(m[2]);
    const named = Object.keys(imports).find((n) => new RegExp(`\\b${n}\\b`).test(m[2]));
    const spec = lazy?.[1] ?? (named ? imports[named] : undefined);
    if (spec) out[m[1]] = at(spec);
  }
  return out;
}

/** The source of a module and of the sibling modules it imports (one level). */
function moduleTree(root, mod) {
  const file = ['.ts', '.mjs'].map((e) => `${mod}${e}`).find((p) => has(root, p));
  if (!file) return [];
  const src = read(root, file);
  const dir = mod.split('/').slice(0, -1).join('/');
  const local = [...src.matchAll(/from '\.\/([^']+)'/g)].map((m) => `${dir}/${stem(m[1])}`)
    .map((p) => ['.ts', '.mjs'].map((e) => `${p}${e}`).find((x) => has(root, x))).filter(Boolean);
  return [[file, src], ...local.map((p) => [p, read(root, p)])];
}

/** A test id or helper of a page that explains it: the PageExplanation box, a guide, a help. */
export const EXPLAINS = /data-testid="(?:[\w-]*-)?(?:explain|explainer|guide|help|how|howto)(?:-[\w-]*)?"|\bexplain-\$\{|PageExplanation\b|from '\.\/[\w-]*-explain'/;

const item = (kind, label, ref) => ({ kind, label, ref });
const repo = (p) => item('repo', p, p);
const site = (p, label = p) => item('site', label, p);

const quoted = (list) => [...(list ?? '').matchAll(/'([^']+)'/g)].map((m) => m[1]);
/** The quoted strings of `export const <name>… = [ … ]` in `src`. */
const constList = (src, name) => quoted(
  new RegExp(`export const ${name}\\b[^=]*= \\[([^\\]]*)\\]`).exec(src)?.[1]);

/**
 * The API and its MCP tools as src/api/schema.ts and src/api/tools.ts declare them: every path
 * src/api/openapi.ts derives (the catalogue, a list per resource, a document per row where the
 * resource has `item`) and every tool src/api/tools.ts derives (boxer_catalogue, boxer_<id>,
 * boxer_<id>_get, boxer_replay_score), each with the features it serves. null without a contract.
 * tests/unit/existence.test.ts holds this reading equal to the modules' own answer.
 */
export function apiContract(root) {
  if (!has(root, API_CONTRACT)) return null;
  const src = read(root, API_CONTRACT);
  const at = src.indexOf('export const ENDPOINTS');
  const table = at < 0 ? '' : src.slice(at, src.indexOf('\n];', at));
  const resources = table.split(/\{\s*(?=id: ')/).slice(1).map((e) => ({
    id: /id: '([\w-]+)'/.exec(e)[1], key: /key: '(\w+)'/.exec(e)?.[1] ?? 'id',
    item: /item: '(\w+)'/.exec(e)?.[1] ?? null,
    features: quoted(/features: \[([^\]]*)\]/.exec(e)?.[1]),
  }));
  const catalogue = constList(src, 'CATALOGUE_FEATURES');
  const tools = has(root, MCP_TOOLS) ? read(root, MCP_TOOLS) : null;
  const v1 = 'api/v1/';
  const path = (p, href, features) => ({ path: `/${v1}${p}`, href: `${v1}${href}`, features });
  return {
    paths: [path('index.json', 'index.json', catalogue),
      path('openapi.json', 'openapi.json', catalogue),
      ...resources.flatMap((r) => [path(`{lang}/${r.id}.json`, `en/${r.id}.json`, r.features),
        ...(r.item ? [path(`{lang}/${r.id}/{${r.key}}.json`, `en/${r.id}.json`, r.features)]
          : [])])],
    tools: tools === null ? [] : [{ name: 'boxer_catalogue', features: catalogue },
      ...resources.flatMap((r) => [{ name: `boxer_${r.id}`, features: r.features },
        ...(r.item ? [{ name: `boxer_${r.id}_get`, features: r.features }] : [])]),
      { name: 'boxer_replay_score', features: constList(tools, 'REPLAY_FEATURES') }],
  };
}

/** The facts every judgement reads, gathered once. */
export function facts(root) {
  const specs = files(root, 'tests/e2e', (n) => n.endsWith('.spec.ts'))
    .map((p) => ({ path: p, src: read(root, p) }));
  const units = files(root, 'tests/unit', (n) => n.endsWith('.test.ts'))
    .map((p) => ({ path: p, src: read(root, p), imports: importsOf(read(root, p)) }));
  const docs = ['README.md', ...files(root, 'docs', (n) => n.endsWith('.md'))]
    .filter((p) => has(root, p)).map((p) => ({ path: p, src: read(root, p) }));
  const routes = has(root, 'src/ui/routes.ts')
    ? [...read(root, 'src/ui/routes.ts').matchAll(/path: '(\/[^']*)'/g)].map((m) => m[1]) : [];
  const prod = specs.find((s) => s.path.endsWith('/prod.spec.ts'));
  return {
    specs: specs.map((s) => ({ ...s, named: namer([s.src]), strings: literals(s.src) })),
    units, docs, routes, views: viewModules(root), prod,
    api: apiContract(root), dist: has(root, 'dist/index.html') ? distFacts(root) : null,
  };
}

/** The built pages in both languages and the strings of the built scripts. */
function distFacts(root) {
  const pages = {};
  for (const prefix of ['', 'en/']) {
    for (const page of ['', 'app/', 'projekt/', 'embed/']) {
      const p = `dist/${prefix}${page}index.html`;
      if (has(root, p)) pages[`${prefix}${page}`] = read(root, p);
    }
  }
  const scripts = files(root, 'dist/assets', (n) => n.endsWith('.js'))
    .map((p) => read(root, p)).join('\n');
  return { pages, scripts };
}

/** Does a spec name the place a feature opens: its route, its anchor or its card on /projekt/? */
function specNames(spec, at, id) {
  if (!at) return false;
  const texts = [...spec.strings.strings, ...spec.strings.templates.flat()];
  if (at.route) return texts.some((t) => names(t, `#${at.route}`));
  return !!at.anchor && (texts.some((t) => names(t, `#${at.anchor}`))
    || spec.named.testid(at.anchor) || (at.page === 'projekt/' && spec.named.testid(`feature-${id}`)));
}

/** The judges of each column: (feature, facts) -> { evidence, looked } (no evidence, a gap). */
export const JUDGES = {
  unit(f, x) {
    const named = namedPaths(f.text);
    const mods = named.filter((p) => p.startsWith('src/')).map(stem);
    const dirs = namedDirs(f.text);
    const keys = new Set([f.id, ...f.tags]);
    return {
      evidence: x.units.filter((u) => named.includes(u.path) || keys.has(base(u.path))
        || u.imports.some((m) => mods.includes(m) || dirs.some((d) => m.startsWith(d))))
        .map((u) => repo(u.path)),
      looked: 'a unit test named by the record, named after the feature or a tag, or importing '
        + 'a src module (or a module of a src directory) the record names',
    };
  },
  e2e(f, x) {
    const named = namedPaths(f.text);
    const keys = new Set([f.id, ...f.tags]);
    return {
      evidence: x.specs.filter((s) => named.includes(s.path) || keys.has(base(s.path))
        || specNames(s, f.at, f.id)).map((s) => repo(s.path)),
      looked: 'a Playwright spec named by the record, named after the feature or a tag, or '
        + 'naming the place it opens',
    };
  },
  docs(f, x) {
    const needles = [`features/${f.id}.md`, f.at?.route && `#${f.at.route}`,
      f.at?.anchor && `#${f.at.anchor}`, f.id.includes('-') && f.id].filter(Boolean);
    const word = new RegExp(`\\b${escape(f.title)}\\b`, 'i');
    const naming = x.docs.filter((d) => needles.some((n) => names(d.src, n)) || word.test(d.src));
    const declared = naming.filter((d) => f.docs.includes(d.path));
    const missing = f.docs.filter((d) => !x.docs.some((y) => y.path === d));
    return {
      evidence: missing.length ? [] : [...declared, ...naming.filter((d) => !declared.includes(d))]
        .map((d) => repo(d.path)),
      looked: missing.length ? `declared document(s) missing: ${missing.join(', ')}`
        : 'README.md or docs/*.md naming the feature (route, anchor, record, id or short title)',
    };
  },
  deployed(f, x) {
    const { pages, scripts } = x.dist;
    const at = f.at;
    const ok = at && ['', 'en/'].every((l) => pages[`${l}${at.page}`] !== undefined
      && (at.route ? new RegExp(`["'\`]${escape(at.route)}["'\`]`).test(scripts)
        : !at.anchor || pages[`${l}${at.page}`].includes(`id="${at.anchor}"`)));
    return {
      evidence: ok ? [site(at.opens), site(`en/${at.opens}`)] : [],
      looked: 'the page it opens built in both languages, with its route or anchor',
    };
  },
  explained(f, x) {
    const at = f.at;
    if (at?.route) {
      const mod = x.views[at.route];
      const hit = mod ? x.root && moduleTree(x.root, mod).find(([, src]) => EXPLAINS.test(src))
        : undefined;
      return {
        evidence: hit ? [repo(hit[0]), site(at.opens)] : [],
        looked: `an explanation (explain box, guide, help) in the view of #${at.route}`
          + (mod ? ` (${mod})` : ' (no view in src/ui/places.ts)'),
      };
    }
    const card = at?.page === 'projekt/' && f.headline && f.summary;
    return {
      evidence: card ? [site(at.opens)] : [],
      looked: 'the place it opens explains it (a card on the project page with its headline and '
        + 'summary)',
    };
  },
  landing(f, x) {
    const { pages } = x.dist;
    const at = f.at;
    const hits = at ? ['', 'en/'].map((l) => {
      const html = pages[l] ?? '';
      const href = new RegExp(`href="[^"]*${escape(at.opens.replace(/&/g, '&amp;'))}"`).exec(html);
      if (!href) return null;
      const sec = [...html.slice(0, href.index).matchAll(/<section\b[^>]*\sid="([^"]+)"/g)].pop();
      return site(`${l}${sec ? `#${sec[1]}` : ''}`, `${l ? 'en' : 'cs'} landing${sec ? ` #${sec[1]}` : ''}`);
    }) : [];
    return {
      evidence: hits.every(Boolean) && hits.length ? hits : [],
      looked: 'a link to the place it opens on the built landing, in both languages',
    };
  },
  api(f, x) {
    if (!x.api) return { evidence: [], looked: `no API contract (${API_CONTRACT})` };
    return {
      evidence: x.api.paths.filter((p) => p.features.includes(f.id))
        .map((p) => site(p.href, p.path)),
      looked: `a path of the static API whose resource in ${API_CONTRACT} serves the feature`,
    };
  },
  mcp(f, x) {
    if (!x.api) return { evidence: [], looked: `no API contract (${API_CONTRACT})` };
    return {
      evidence: x.api.tools.filter((t) => t.features.includes(f.id))
        .map((t) => item('repo', t.name, MCP_TOOLS)),
      looked: `an MCP tool of ${MCP_TOOLS} that serves the feature (its resource's features in `
        + `${API_CONTRACT}, or its own)`,
    };
  },
  prod(f, x) {
    const p = x.prod;
    const at = f.at;
    const loops = p && at?.route && x.routes.includes(at.route) && /\bof ROUTES\b/.test(p.src);
    const ok = p && (loops || specNames({ named: namer([p.src]), strings: literals(p.src) }, at, f.id));
    return {
      evidence: ok ? [repo(p.path)] : [],
      looked: 'tests/e2e/prod.spec.ts naming the place it opens, or visiting every route of ROUTES',
    };
  },
};

/**
 * The plan issues that close a column's gaps, by column: an issue under .ai/repo/project/issues
 * whose slug is `existence-<column>[-<column>...]` (`existence-api-mcp`) and is not done.
 */
export function issuesFor(root) {
  const dir = '.ai/repo/project/issues';
  const out = {};
  for (const p of files(root, dir, (n) => n.endsWith('.yaml'))) {
    const y = read(root, p);
    const slug = /^slug:\s*"?existence-([\w-]+?)"?\s*$/m.exec(y)?.[1];
    if (!slug || /^status:\s*"?(?:done|closed)"?\s*$/m.test(y)) continue;
    for (const c of slug.split('-').filter((x) => COLUMNS.includes(x))) out[c] ??= p;
  }
  return out;
}

/** The baseline: `{ gaps: { <feature>: [<column>...] } }`, empty when there is none. */
export function readBaseline(root) {
  if (!has(root, BASELINE)) return { gaps: {} };
  return JSON.parse(read(root, BASELINE));
}

/**
 * The matrix. `built` says how the build's columns are judged: 'dist' reads dist/ (unjudged
 * without one), 'baseline' takes them from the committed baseline (the project page and the docs,
 * deterministic with or without a build).
 */
export function matrix(root = ROOT, { built = 'dist' } = {}) {
  const x = { ...facts(root), root };
  const baseline = readBaseline(root).gaps ?? {};
  const issues = issuesFor(root);
  const rows = features(root).map((f) => {
    const cells = {};
    for (const col of COLUMNS) {
      // A declared cell is still judged where it can be: evidence makes the declaration stale.
      const judgeable = !BUILT.includes(col) || (built === 'dist' && x.dist);
      if (f.na[col]) {
        cells[col] = { state: 'na', reason: f.na[col],
          evidence: judgeable ? JUDGES[col](f, x).evidence : [] };
        continue;
      }
      if (BUILT.includes(col) && built === 'baseline') {
        const gap = (baseline[f.id] ?? []).includes(col);
        cells[col] = gap
          ? { state: 'gap', evidence: [], looked: 'listed in the baseline', issue: issues[col] }
          : { state: 'ok', evidence: f.at ? [site(f.at.opens), site(`en/${f.at.opens}`)] : [] };
        continue;
      }
      if (BUILT.includes(col) && !x.dist) {
        cells[col] = { state: 'unjudged', evidence: [], looked: 'no build (dist/)' };
        continue;
      }
      const { evidence, looked } = JUDGES[col](f, x);
      cells[col] = evidence.length ? { state: 'ok', evidence }
        : { state: 'gap', evidence, looked, issue: issues[col] };
    }
    return {
      id: f.id, title: f.title, headline: f.headline, domain: f.domain, status: f.status, path: f.path,
      opens: f.at?.opens ?? null, errors: f.at ? f.errors : [...f.errors, 'names no place (- Opens:)'],
      cells,
    };
  });
  return { columns: COLUMNS, built: built === 'baseline' ? 'baseline' : x.dist ? 'dist' : 'none', rows };
}

/** The gaps of a matrix: `{ <feature>: [<column>...] }`, judged cells only. */
export const gapsOf = (m) => Object.fromEntries(m.rows.map((r) => [r.id,
  COLUMNS.filter((c) => r.cells[c].state === 'gap')]).filter(([, g]) => g.length));

/** Per column: how many cells are ok, gaps, not applicable and unjudged. */
export function counts(m) {
  return Object.fromEntries(COLUMNS.map((c) => {
    const n = { ok: 0, gap: 0, na: 0, unjudged: 0 };
    for (const r of m.rows) n[r.cells[c].state]++;
    return [c, n];
  }));
}

/** The matrix as text: one line per feature, then the counts and the declarations. */
export function text(m) {
  const mark = { ok: '+', gap: '-', na: 'n', unjudged: '?' };
  const w = Math.max(...m.rows.map((r) => r.id.length));
  const lines = [`${''.padEnd(w)}  ${COLUMNS.map((c) => c.slice(0, 4).padEnd(5)).join('')}`];
  for (const r of m.rows) {
    lines.push(`${r.id.padEnd(w)}  ${COLUMNS.map((c) => mark[r.cells[c].state].padEnd(5)).join('')}`);
  }
  const n = counts(m);
  lines.push('', `gaps: ${COLUMNS.map((c) => `${c} ${n[c].gap}`).join(', ')}`);
  for (const r of m.rows) {
    for (const c of COLUMNS) {
      if (r.cells[c].state === 'na') lines.push(`n/a ${r.id} ${c}: ${r.cells[c].reason}`);
    }
  }
  return lines.join('\n');
}

export function main(argv) {
  const i = argv.indexOf('--root');
  const m = matrix(i >= 0 ? argv[i + 1] : ROOT);
  console.log(argv.includes('--json') ? JSON.stringify(m, null, 2) : text(m));
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main(process.argv.slice(2));
}
