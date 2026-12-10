import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  apiContract, BASELINE, block, type Column, COLUMNS, counts, frontMatter, gapsOf, importsOf,
  issuesFor, main, matrix, namedDirs, namedPaths, notApplicable, parseOpens, readBaseline, text,
  viewModules,
} from '../../scripts/existence.mjs';
import {
  baseBaseline, BREAKAGES, check, declarations, fixture, judge, main as gateMain, SCHEMA,
  selfTest, shrunk, TOOLS,
} from '../../scripts/gates/existence.mjs';
import { CATALOGUE_FEATURES, ENDPOINTS, listPath } from '../../src/api/schema';
import { FEATURES_META, toolDefinitions, TOOL_NAMES } from '../../src/api/tools';
import { cellHref, evidenceHref, renderCell, renderExistence } from '../../src/landing/existence';
import { passes, readFilter, writeFilter } from '../../src/landing/existence-view';
import { renderProject, renderSidebar } from '../../src/landing/project';

// The existence matrix (scripts/existence.mjs), its ratcheted gate (scripts/gates/existence.mjs)
// and its section of the project page (src/landing/existence.ts), on fixture repositories and on
// this repository itself.

const dirs: string[] = [];
const keep = (root: string) => (dirs.push(root), root);
afterEach(() => {
  while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
  vi.restoreAllMocks();
});
const quiet = () => {
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  const err = vi.spyOn(console, 'error').mockImplementation(() => {});
  return { log, err };
};
const git = (base: object | null) => ([, sub]: string[]) => (sub === 'merge-base'
  ? { status: 0, stdout: 'abc\n' }
  : base ? { status: 0, stdout: JSON.stringify({ gaps: base }) } : { status: 128, stdout: '' });

describe('existence matrix: reading the records', () => {
  it('reads front matter, a body block and the place a feature opens', () => {
    expect(frontMatter('---\nid: a\ntags: [x, y]\nq: "z"\n---\n')).toEqual({ id: 'a',
      tags: ['x', 'y'], q: 'z' });
    expect(frontMatter('no front matter')).toEqual({});
    const body = '## On the landing\n\n- Opens: `app/#/a`\n- not a line\n\n## Next\n- Opens: x\n';
    expect(block(body, 'On the landing')).toEqual([['Opens', 'app/#/a']]);
    expect(block(body, 'Missing')).toEqual([]);
    expect(parseOpens('app/#/navody?ex=squats')).toEqual({ opens: 'app/#/navody?ex=squats',
      page: 'app/', route: '/navody' });
    expect(parseOpens('app/#/k/exercise/x')?.route).toBe('/k');
    expect(parseOpens('projekt/#f-x')).toEqual({ opens: 'projekt/#f-x', page: 'projekt/',
      anchor: 'f-x' });
    expect(parseOpens('projekt/')).toEqual({ opens: 'projekt/', page: 'projekt/',
      anchor: undefined });
    expect(parseOpens(undefined)).toBeNull();
  });

  it('reads not-applicable declarations and refuses malformed ones', () => {
    const ok = notApplicable('## Existence\n\n- api: not applicable, nothing here to serve at all\n');
    expect(ok).toEqual({ na: { api: 'nothing here to serve at all' }, errors: [] });
    const bad = notApplicable('## Existence\n\n- nope: not applicable, a reason that is long\n'
      + '- mcp: maybe later\n- prod: not applicable\n');
    expect(bad.na).toEqual({});
    expect(bad.errors).toEqual([
      '## Existence names no column "nope"',
      '## Existence: "mcp" must say "not applicable, <reason>"',
      '## Existence: "prod" needs a written reason',
    ]);
  });

  it('reads the paths a record names and the modules a test imports', () => {
    const record = 'See `src/ui/a.ts`, [b](../../tests/e2e/b.spec.ts) and `src/workout/`.';
    expect(namedPaths(record)).toEqual(['src/ui/a.ts', 'tests/e2e/b.spec.ts']);
    expect(namedDirs(record)).toEqual(['src/workout/']);
    expect(importsOf("import { a } from '../../src/ui/a';\nimport b from '../../src/c.json';"))
      .toEqual(['src/ui/a', 'src/c']);
  });

  it('reads the view of every route from src/ui/places.ts, this repository included', () => {
    const views = viewModules(process.cwd());
    expect(views['/slovnik']).toBe('src/ui/glossary');
    expect(views['/galerie']).toBe('src/viz3d/gallery');
    expect(viewModules(keep(fixture({ 'src/ui/places.ts': null })))).toEqual({});
  });

  it('finds the plan issue that closes a column, skipping done ones', () => {
    const root = keep(fixture({
      '.ai/repo/project/issues/I1.yaml': 'id: "I1"\nslug: "existence-api-mcp"\n',
      '.ai/repo/project/issues/I2.yaml': 'id: "I2"\nslug: "existence-explained"\nstatus: "done"\n',
      '.ai/repo/project/issues/I3.yaml': 'id: "I3"\nslug: "other"\n',
    }));
    expect(issuesFor(root)).toEqual({ api: '.ai/repo/project/issues/I1.yaml',
      mcp: '.ai/repo/project/issues/I1.yaml' });
  });
});

describe('existence matrix: judging', () => {
  it('judges every column of a fixture with a build', () => {
    const m = matrix(keep(fixture()));
    expect(m.built).toBe('dist');
    const alpha = m.rows.find((r) => r.id === 'alpha')!;
    expect(COLUMNS.every((c) => alpha.cells[c].state === 'ok')).toBe(true);
    expect(alpha.cells.landing.evidence.map((e) => e.ref)).toEqual(['#funkce', 'en/#funkce']);
    expect(alpha.cells.api.evidence[0]).toEqual({ kind: 'site', label: '/api/v1/{lang}/alpha.json',
      ref: 'api/v1/en/alpha.json' });
    expect(alpha.cells.mcp.evidence[0]).toEqual({ kind: 'repo', label: 'boxer_alpha',
      ref: 'src/api/tools.ts' });
    expect(gapsOf(m)).toEqual({ beta: ['api', 'mcp'] });
    expect(counts(m).api).toEqual({ ok: 1, gap: 1, na: 0, unjudged: 0 });
  });

  it('leaves the built columns unjudged without a build, or reads them from the baseline', () => {
    const root = keep(fixture({ 'dist/index.html': null,
      [BASELINE]: JSON.stringify({ gaps: { alpha: ['landing'] } }) }));
    const bare = matrix(root);
    expect(bare.built).toBe('none');
    expect(bare.rows[0].cells.deployed.state).toBe('unjudged');
    const fromBaseline = matrix(root, { built: 'baseline' });
    expect(fromBaseline.built).toBe('baseline');
    expect(fromBaseline.rows[0].cells.landing.state).toBe('gap');
    expect(fromBaseline.rows[0].cells.deployed.evidence.map((e) => e.ref))
      .toEqual(['app/#/alpha', 'en/app/#/alpha']);
  });

  it('says what it looked for when there is no API contract or no MCP tools', () => {
    const none = matrix(keep(fixture({ 'src/api/schema.ts': null })));
    expect(none.rows[0].cells.api.looked).toBe('no API contract (src/api/schema.ts)');
    expect(none.rows[0].cells.mcp.looked).toBe('no API contract (src/api/schema.ts)');
    const toolless = matrix(keep(fixture({ 'src/api/tools.ts': null })));
    expect(toolless.rows[0].cells.api.state).toBe('ok');
    expect(toolless.rows[0].cells.mcp.state).toBe('gap');
    expect(toolless.rows[0].cells.mcp.looked).toMatch(/an MCP tool of src\/api\/tools\.ts/);
    expect(apiContract(keep(fixture({ 'src/api/schema.ts': 'export const X = 1;\n' }))))
      .toEqual({ paths: [{ path: '/api/v1/index.json', href: 'api/v1/index.json', features: [] },
        { path: '/api/v1/openapi.json', href: 'api/v1/openapi.json', features: [] }],
      tools: [{ name: 'boxer_catalogue', features: [] },
        { name: 'boxer_replay_score', features: [] }] });
  });

  it('closes a feature\'s api and mcp gaps by the features its resource names', () => {
    // beta lacks api and mcp until a resource names it; its tools inherit the resource's features.
    const root = keep(fixture({ 'src/api/schema.ts': SCHEMA([['alpha', ['alpha']],
      ['shelf', ['beta', 'alpha'], 'ShelfRow']], ['beta']) }));
    const m = matrix(root);
    expect(gapsOf(m)).toEqual({});
    const beta = m.rows.find((r) => r.id === 'beta')!;
    expect(beta.cells.api.evidence.map((e) => e.label)).toEqual(['/api/v1/index.json',
      '/api/v1/openapi.json', '/api/v1/{lang}/shelf.json', '/api/v1/{lang}/shelf/{id}.json']);
    expect(beta.cells.mcp.evidence.map((e) => e.label)).toEqual(['boxer_catalogue',
      'boxer_shelf', 'boxer_shelf_get']);
    // The replay's own features close an mcp gap and nothing else.
    const replay = matrix(keep(fixture({ 'src/api/tools.ts': TOOLS(['beta']) })));
    expect(gapsOf(replay)).toEqual({ beta: ['api'] });
    expect(replay.rows[1].cells.mcp.evidence.map((e) => e.label)).toEqual(['boxer_replay_score']);
  });

  it('reads the API contract of this repository as its modules declare it', () => {
    const api = apiContract(process.cwd())!;
    // Every tool the server lists, with the features it says it serves.
    expect(api.tools.map((t) => t.name)).toEqual([...TOOL_NAMES]);
    expect(Object.fromEntries(api.tools.map((t) => [t.name, t.features]))).toEqual(
      Object.fromEntries(toolDefinitions().map((d) => [d.name, d._meta[FEATURES_META]])));
    // Every resource's list, with the features of ENDPOINTS, and the catalogue's.
    for (const e of ENDPOINTS) {
      expect(api.paths.find((p) => p.path === `/${listPath(e.id, '{lang}')}`)?.features)
        .toEqual([...e.features]);
    }
    expect(api.paths[0].features).toEqual([...CATALOGUE_FEATURES]);
    expect(api.paths).toHaveLength(2 + ENDPOINTS.length + ENDPOINTS.filter((e) => e.item).length);
  });

  it('refuses a feature declared not applicable that a resource serves', () => {
    const na = '\n## Existence\n\n- api: not applicable, beta has no data a client could read\n';
    const beta = readFileSync(join(keep(fixture()), '.ai/repo/features/beta.md'), 'utf8') + na;
    const root = keep(fixture({ '.ai/repo/features/beta.md': beta,
      'src/api/schema.ts': SCHEMA([['alpha', ['alpha', 'beta']]]),
      [BASELINE]: JSON.stringify({ gaps: {} }) }));
    const { m, findings } = check(root, git(null), {});
    expect(m.rows[1].cells.api).toMatchObject({ state: 'na' });
    expect(findings.map((f) => f.message)).toEqual(
      ['api is declared not applicable but has evidence: drop the declaration']);
  });

  it('judges a feature opened on the project page by its card and its anchor', () => {
    const record = (id: string) => '---\nschema: feature/v1\nid: ' + id + '\nkind: feature\n'
      + 'headline: H.\nsummary: S.\ndocs: [README.md]\n---\n\n## On the landing\n\n'
      + `- Opens: \`projekt/#f-${id}\`\n`;
    const root = keep(fixture({
      '.ai/repo/features/alpha.md': null, '.ai/repo/features/beta.md': null,
      '.ai/repo/features/gamma.md': record('gamma'),
      'README.md': 'The gamma record: .ai/repo/features/gamma.md\n',
      'tests/e2e/prod.spec.ts': 'await page.getByTestId(`feature-${id}`);\n',
      'tests/e2e/x.spec.ts': "await page.goto('projekt/#f-gamma');\n",
      'dist/projekt/index.html': '<article id="f-gamma"></article>',
      'dist/en/projekt/index.html': '<article id="f-gamma"></article>',
      'dist/index.html': '<section id="jak"><a href="/projekt/#f-gamma">x</a></section>',
      'dist/en/index.html': '<a href="/en/projekt/#f-gamma">x</a>',
    }));
    const g = matrix(root).rows[0];
    for (const c of ['e2e', 'docs', 'deployed', 'explained', 'landing', 'prod'] as const) {
      expect([c, g.cells[c].state]).toEqual([c, 'ok']);
    }
    expect(g.cells.landing.evidence.map((e) => e.label)).toEqual(['cs landing #jak', 'en landing']);
    expect(g.cells.unit.state).toBe('gap');
  });

  it('flags a record that names no place and a route with no view', () => {
    const root = keep(fixture({ '.ai/repo/features/beta.md': readFileSync(join(process.cwd(),
      '.ai/repo/features/glossary.md'), 'utf8').replace(/## On the landing[\s\S]*$/, '') }));
    const m = matrix(root);
    expect(m.rows.find((r) => r.id === 'glossary')!.errors).toContain('names no place (- Opens:)');
    const noView = matrix(keep(fixture({ 'src/ui/places.ts': 'const VIEWS = {\n};\n' })));
    expect(noView.rows[0].cells.explained.looked).toMatch(/no view in src\/ui\/places\.ts/);
  });

  it('prints the matrix as text and JSON, with every declaration', () => {
    const root = keep(fixture({ '.ai/repo/features/beta.md': readFileSync(join(keep(fixture()),
      '.ai/repo/features/beta.md'), 'utf8') + '\n## Existence\n\n- api: not applicable, beta '
      + 'has no data a client could read\n' }));
    const m = matrix(root);
    expect(text(m)).toMatch(/n\/a beta api: beta has no data/);
    expect(text(m)).toMatch(/gaps: unit 0, e2e 0/);
    const { log } = quiet();
    expect(main(['--root', root])).toBe(0);
    expect(main(['--root', root, '--json'])).toBe(0);
    expect(JSON.parse(String(log.mock.calls[1][0])).rows).toHaveLength(2);
  });

  it('reads the baseline, empty when there is none', () => {
    expect(readBaseline(keep(fixture({ [BASELINE]: null })))).toEqual({ gaps: {} });
  });
});

describe('existence gate', () => {
  it('refuses every breakage of its self-test, and holds for the clean fixtures', () => {
    const lines: string[] = [];
    expect(selfTest((s) => lines.push(s))).toEqual([]);
    expect(lines.filter((l) => l.startsWith('refused:'))).toHaveLength(BREAKAGES.length + 1);
  });

  it('judges a matrix against its baseline and the baseline at the base', () => {
    const m = matrix(keep(fixture()));
    expect(judge(m, { beta: ['api', 'mcp'] }, { beta: ['api', 'mcp'] })).toEqual([]);
    expect(judge(m, { beta: ['api'] }, null).map((f) => f.message))
      .toEqual([expect.stringMatching(/^mcp: a new gap/)]);
    expect(judge(m, { beta: ['api', 'mcp', 'nope' as Column] }, null).map((f) => f.message))
      .toEqual(['beta:nope names no feature or no column']);
  });

  it('finds the baseline at the base commit, or says there is none', () => {
    const run = git({ a: ['api'] });
    expect(baseBaseline(run, { EXISTENCE_BASE: 'x' })).toEqual({ a: ['api'] });
    expect(baseBaseline(run, { COVERAGE_BASE: 'x' })).toEqual({ a: ['api'] });
    expect(baseBaseline(run, {})).toEqual({ a: ['api'] });
    expect(baseBaseline(() => ({ status: 1, stdout: '' }), {})).toBeNull();
    expect(baseBaseline(git(null), { EXISTENCE_BASE: 'x' })).toBeNull();
    expect(baseBaseline(() => ({ status: 0, stdout: '{' }), { EXISTENCE_BASE: 'x' })).toBeNull();
    expect(baseBaseline(() => ({ status: 0, stdout: '{}' }), { EXISTENCE_BASE: 'x' }))
      .toEqual({});
  });

  it('shrinks the baseline, keeping what it cannot judge without a build', () => {
    const root = keep(fixture({ 'dist/index.html': null }));
    const m = matrix(root);
    expect(shrunk(m, { alpha: ['landing'], beta: ['api', 'mcp', 'unit'] }))
      .toEqual({ alpha: ['landing'], beta: ['api', 'mcp'] });
  });

  it('lists every declaration and runs from the command line', () => {
    const na = '\n## Existence\n\n- api: not applicable, beta has no data a client could read\n';
    const beta = readFileSync(join(keep(fixture()), '.ai/repo/features/beta.md'), 'utf8') + na;
    const root = keep(fixture({ '.ai/repo/features/beta.md': beta,
      [BASELINE]: JSON.stringify({ gaps: { beta: ['mcp'] } }) }));
    const { m, findings } = check(root, git(null), {});
    expect(findings).toEqual([]);
    expect(declarations(m)).toEqual(['not applicable: beta api: beta has no data a client could '
      + 'read']);
    const { log, err } = quiet();
    const env = { EXISTENCE_BASE: 'none-such-commit' };
    expect(gateMain(['--root', root], env)).toBe(0);
    expect(gateMain(['--root', root, '--init'], env)).toBe(1);
    expect(err.mock.calls.flat().join('\n')).toMatch(/it only shrinks/);
    writeFileSync(join(root, 'src/api/tools.ts'), TOOLS(['beta']));
    expect(gateMain(['--root', root], env)).toBe(1);
    expect(gateMain(['--root', root, '--shrink'], env)).toBe(0);
    expect(readBaseline(root).gaps).toEqual({});
    expect(gateMain(['--root', root], env)).toBe(0);
    rmSync(join(root, BASELINE));
    rmSync(join(root, 'dist'), { recursive: true });
    expect(gateMain(['--root', root, '--init'], env)).toBe(0);
    expect(log.mock.calls.flat().join('\n')).toMatch(/no build \(dist\/\); deployed and landing/);
    expect(gateMain(['--self-test'], env)).toBe(0);
  });

  it('holds for this repository: its baseline lists exactly the gaps', () => {
    const { m, findings } = check(process.cwd(), git(null), {});
    expect(findings).toEqual([]);
    expect(m.rows.length).toBeGreaterThan(20);
  });
});

describe('existence matrix on the project page', () => {
  const base = '/prismatic-boxer/';

  it('leads each kind of evidence to its place', () => {
    expect(evidenceHref({ kind: 'site', label: 'x', ref: 'app/#/a' }, base))
      .toBe('/prismatic-boxer/app/#/a');
    expect(evidenceHref({ kind: 'repo', label: 'x', ref: 'docs/a.md' }, base))
      .toBe('https://github.com/korczis/prismatic-boxer/blob/main/docs/a.md');
    expect(evidenceHref({ kind: 'site', label: 'x', ref: 'api/v1/en/a.json' }, base))
      .toBe('/prismatic-boxer/api/v1/en/a.json');
    const rec = '.ai/repo/features/a.md';
    expect(cellHref({ state: 'gap', evidence: [], issue: 'i.yaml' }, rec, base))
      .toMatch(/blob\/main\/i\.yaml$/);
    expect(cellHref({ state: 'gap', evidence: [] }, rec, base)).toMatch(/features\/a\.md$/);
    expect(cellHref({ state: 'na', evidence: [], reason: 'r' }, rec, base))
      .toMatch(/features\/a\.md$/);
  });

  it('renders a cell with its state, its count and its evidence named', () => {
    const ok = renderCell('unit', { state: 'ok', evidence: [{ kind: 'repo', label: 'a.test.ts',
      ref: 'tests/unit/a.test.ts' }] }, 'r.md', base);
    expect(ok).toContain('data-state="ok"');
    expect(ok).toContain('title="a.test.ts"');
    expect(ok).toContain('{{t:existence.state.ok}}, </span>1');
    expect(ok).toMatch(/1<\/a>/);
    const na = renderCell('api', { state: 'na', evidence: [], reason: 'why' }, 'r.md', base);
    expect(na).toContain('title="why"');
    expect(na).toMatch(/n\/a<\/a>/);
    const unjudged = renderCell('landing', { state: 'unjudged', evidence: [] }, 'r.md', base);
    expect(unjudged).toContain('data-state="gap"');
    expect(renderCell('mcp', { state: 'na', evidence: [] }, 'r.md', base)).toContain('title=""');
  });

  it('renders the section from a fixture matrix: rows, filters, footer counts, rules', () => {
    const m = matrix(keep(fixture()), { built: 'baseline' });
    const html = renderExistence(base, m);
    expect(html).toContain('id="existence"');
    expect(html).toContain('lang="{{lang}}"');
    expect(html.match(/data-testid="existence-row"/g)).toHaveLength(2);
    expect(html).toContain('data-gaps="api mcp"');
    expect(html.match(/data-testid="existence-cell"/g)).toHaveLength(2 * COLUMNS.length);
    expect(html).toContain('{{t:showcase.domain.training.title}}');
    for (const c of COLUMNS) expect(html).toContain(`id="ex-rule-${c}"`);
    expect(html).toContain('data-testid="max-existence"');
  });

  it('renders on the project page and in its sidebar with the gaps counted', () => {
    const page = renderProject(base);
    expect(page.indexOf('id="existence"')).toBeGreaterThan(page.indexOf('id="funkce"'));
    expect(page.indexOf('id="existence"')).toBeLessThan(page.indexOf('id="rozhodnuti"'));
    const gaps = Object.values(readBaseline(process.cwd()).gaps).flat().length;
    const side = renderSidebar();
    expect(side).toContain('{{t:existence.sidebar}}');
    expect(side).toMatch(new RegExp(`data-testid="sidebar-existence"[\\s\\S]*?>${gaps}</span>`));
  });
});

describe('existence matrix filters', () => {
  const row = { search: 'glossary slovnik', domain: 'learning', gaps: 'api mcp' };
  const none = { q: '', domain: '', col: '', gaps: false, max: false };

  it('reads and writes the address, keeping other parameters', () => {
    expect(readFilter('?ex-q=glo&ex-domain=learning&ex-col=api&ex-gaps=1&ex-max=1')).toEqual({
      q: 'glo', domain: 'learning', col: 'api', gaps: true, max: true });
    expect(readFilter('')).toEqual(none);
    expect(writeFilter('?lang=x&ex-q=old', { ...none, q: ' new ', gaps: true }))
      .toBe('?lang=x&ex-q=new&ex-gaps=1');
    expect(writeFilter('?ex-q=a', none)).toBe('');
    expect(writeFilter('', { ...none, domain: 'd', col: 'c', max: true }))
      .toBe('?ex-domain=d&ex-col=c&ex-max=1');
  });

  it('passes a row by text, domain, a column gap and any gap', () => {
    expect(passes(row, none)).toBe(true);
    expect(passes(row, { ...none, q: ' GLOSS ' })).toBe(true);
    expect(passes(row, { ...none, q: 'nope' })).toBe(false);
    expect(passes(row, { ...none, domain: 'training' })).toBe(false);
    expect(passes(row, { ...none, col: 'api' })).toBe(true);
    expect(passes(row, { ...none, col: 'unit' })).toBe(false);
    expect(passes({ ...row, gaps: '' }, { ...none, gaps: true })).toBe(false);
    expect(passes(row, { ...none, gaps: true })).toBe(true);
  });
});
