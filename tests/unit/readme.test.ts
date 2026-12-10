import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
// @ts-expect-error -- plain ESM helpers of the README generator, no type declarations
import { cardSvg } from '../../scripts/readme/figures.mjs';
// @ts-expect-error -- see above
import * as charts from '../../scripts/readme/charts.mjs';
// @ts-expect-error -- see above
import * as graph from '../../scripts/readme/graph.mjs';
// @ts-expect-error -- see above
import { regionNames, replaceRegions, table } from '../../scripts/readme/regions.mjs';
// @ts-expect-error -- see above
import * as skeleton from '../../scripts/readme/skeleton.mjs';
// @ts-expect-error -- see above
import { stackRows, stackTable } from '../../scripts/readme/stack.mjs';
// @ts-expect-error -- see above
import { esc, pathOf, r, roundSvg } from '../../scripts/readme/svg.mjs';
// @ts-expect-error -- see above
import * as ai from '../../scripts/readme/ai.mjs';
// @ts-expect-error -- see above
import * as records from '../../scripts/readme/records.mjs';
// @ts-expect-error -- see above
import * as bodymap from '../../scripts/readme/bodymap.mjs';
// @ts-expect-error -- see above
import * as data from '../../scripts/readme/data.mjs';
import {
  constantRows, describes, FOLDERS, pageSummary, rasters, storageKeys,
  // @ts-expect-error -- see above
} from '../../scripts/readme.mjs';
import { pose } from '../../src/demo/synth';
import { BONES } from '../../src/vision/types';

describe('svg helpers', () => {
  it('rounds the same way every time, without negative zero', () => {
    expect(r(1.25, 1)).toBe(1.3);
    expect(r(2.0)).toBe(2);
    expect(Object.is(r(-0.0001, 2), 0)).toBe(true);
    expect(roundSvg('<path d="M1.234567 -2.00001L3.5 4"/>')).toBe('<path d="M1.23 -2L3.5 4"/>');
    expect(roundSvg('x="1.23e-7"')).toBe('x="0"');
    expect(esc('<a & "b">')).toBe('&lt;a &amp; &quot;b&quot;&gt;');
    expect(pathOf([[0, 0], [1.26, 2]])).toBe('M0 0L1.3 2');
  });
});

describe('derived regions', () => {
  const text = 'a\n<!-- boxer:derived:begin x -->\nold\n<!-- boxer:derived:end x -->\nb\n';

  it('replaces only what is between the markers', () => {
    expect(regionNames(text)).toEqual(['x']);
    expect(replaceRegions(text, { x: 'new' })).toBe(
      'a\n<!-- boxer:derived:begin x -->\nnew\n<!-- boxer:derived:end x -->\nb\n',
    );
  });

  it('refuses a region without a generator, a generator without a region, an open region', () => {
    expect(() => replaceRegions(text, {})).toThrow(/no generator/);
    expect(() => replaceRegions(text, { x: '', y: '' })).toThrow(/no region for: y/);
    expect(() => replaceRegions('<!-- boxer:derived:begin x -->', { x: '' })).toThrow(/not closed/);
  });

  it('writes Markdown tables', () => {
    expect(table(['A', 'B'], [['1', '2']])).toBe('| A | B |\n| --- | --- |\n| 1 | 2 |');
  });
});

describe('stack table', () => {
  const pkg = { dependencies: { b: '1' }, devDependencies: { a: '2' } };
  const purposes = { a: ['Quality', 'tests'], b: ['UI', 'buttons'] };

  it('groups packages by role and links each one', () => {
    expect(stackRows(pkg, purposes).map((x: { name: string }) => x.name)).toEqual(['b', 'a']);
    expect(stackTable(pkg, purposes)).toContain('[`a`](https://www.npmjs.com/package/a)');
    expect(stackRows({}, purposes)).toEqual([]);
  });

  it('refuses a package nobody explained', () => {
    expect(() => stackRows({ devDependencies: { c: '1' } }, purposes)).toThrow(/no purpose.*c/);
  });
});

describe('module graph', () => {
  const files = [
    { path: 'src/ui/main.ts', text: "import { a } from '../core/a';\nimport './side';\n" },
    { path: 'src/ui/side.ts', text: "export { b } from '../core/b';\n" },
    { path: 'src/core/a.ts', text: "import type { B } from './b';\nimport x from 'pkg';\n" },
    { path: 'src/core/b.ts', text: "import { c } from './missing';\n" },
    { path: 'src/core/index.ts', text: '' },
    { path: 'src/entry.ts', text: "import './core';\n" },
  ];

  it('parses relative imports, re-exports and side-effect imports into edges', () => {
    const g = graph.importGraph(files);
    expect(g.edges).toEqual([
      { from: 'src/core/a.ts', to: 'src/core/b.ts' },
      { from: 'src/entry.ts', to: 'src/core/index.ts' },
      { from: 'src/ui/main.ts', to: 'src/core/a.ts' },
      { from: 'src/ui/main.ts', to: 'src/ui/side.ts' },
      { from: 'src/ui/side.ts', to: 'src/core/b.ts' },
    ]);
    expect(graph.groupOf('src/entry.ts')).toBe('root');
    expect(graph.columnOrder(g)).toEqual(['root', 'ui', 'core']);
  });

  it('cuts a cycle between folders instead of looping', () => {
    const g = graph.importGraph([
      { path: 'src/a/x.ts', text: "import '../b/y';" },
      { path: 'src/b/y.ts', text: "import '../a/x';" },
    ]);
    expect(graph.columnOrder(g)).toHaveLength(2);
  });

  it('lays the files out in columns and draws them', () => {
    const g = graph.importGraph(files);
    const { pos, columns, rows } = graph.layout(g, 600, 300);
    expect(columns).toEqual(['root', 'ui', 'core']);
    expect(rows).toBe(3);
    expect(pos['src/ui/main.ts'].x).toBeLessThan(pos['src/core/a.ts'].x);
    const svg = graph.graphSvg(g);
    expect(svg).toContain('>main</text>');
    expect(svg).toContain('>core/</text>');
    expect(svg.match(/marker-end/g)).toHaveLength(g.edges.length);
    expect(graph.graphSvg(g)).toBe(svg);
  });

  it('reads the source tree of this repository', () => {
    const own = graph.sourceFiles(process.cwd());
    expect(own.some((f: { path: string }) => f.path === 'src/analysis/coach.ts')).toBe(true);
    expect(own.every((f: { path: string }) => !f.path.endsWith('.d.ts'))).toBe(true);
  });
});

describe('skeleton figures', () => {
  const frames = [pose('circlesForward', 0)!, pose('circlesForward', 250)!];

  it('projects world landmarks through a turned camera', () => {
    const front = skeleton.project(frames[1], 0, 0);
    expect(front.image[15].x).toBeCloseTo(frames[1].world[15].x);
    const side = skeleton.project(frames[1], 90, 0);
    expect(side.image[15].x).toBeCloseTo(frames[1].world[15].z);
  });

  it('fits a trail into a box and draws it with a glow', () => {
    const seen = frames.map((f) => skeleton.project(f, 60, 8));
    const b = skeleton.bounds(seen, BONES);
    expect(b.x1).toBeGreaterThan(b.x0);
    const fit = skeleton.fitter(seen, BONES, { x: 0, y: 0, w: 100, h: 100 });
    const [x, y] = fit(seen[0].image[0]);
    expect(x).toBeGreaterThanOrEqual(0);
    expect(y).toBeLessThanOrEqual(100);
    const svg = skeleton.figure(seen, BONES, { x: 0, y: 0, w: 100, h: 100 }, { label: 'X' });
    expect(svg).toContain('filter="url(#glow)"');
    expect(svg).toContain('>X</text>');
    expect(skeleton.figure(seen, BONES, { x: 0, y: 0, w: 100, h: 100 })).not.toContain('<text');
    expect(skeleton.glowFilter('g', 2)).toContain('stdDeviation="2"');
  });

  it('composes the banner and the social card from panels', () => {
    const panels = [{ label: 'A', frames }];
    const banner = cardSvg({ width: 1280, height: 480, panels, bones: BONES, kicker: 'K',
      tagline: 'T', sub: 'S', facts: ['fact'], strip: ['a', 'b', 'c'], label: 'L' });
    expect(banner).toContain('Box<tspan');
    expect(banner).toContain('>fact</text>');
    expect(banner).toContain('marker-end="url(#arrow)"');
    expect(banner.startsWith('<svg')).toBe(true);
    const card = cardSvg({ width: 1200, height: 630, panels, bones: BONES, kicker: 'K',
      tagline: 'T', facts: [], url: 'x.test', label: 'L' });
    expect(card).toContain('width="1200" height="630"');
    expect(card).toContain('>x.test</text>');
  });
});

describe('charts', () => {
  const push = {
    duration: 2, elbow: [[0, 160], [1, 40], [2, 160]], line: [[0, 179]], sag: [[0, 155]],
    reps: [{ t: 2, value: 160 }], up: 150, down: 100, shallow: 130, lineLimit: 165,
  };

  it('draws the push-up thresholds from the constants it is given', () => {
    const o = charts.pushupsOption(push);
    const marks = o.series[0].markLine.data.map((d: { yAxis: number }) => d.yAxis);
    expect(marks).toEqual([150, 130, 100]);
    expect(o.title.subtext).toMatch(/^1 reps/);
    const svg = charts.renderSvg(o, 600, 300);
    expect(svg).toContain('PUSHUP_UP 150°');
    expect(svg).not.toMatch(/\d\.\d{3,}/);
  });

  it('builds the circles, shadowbox and accounting options', () => {
    const c = charts.circlesOption({
      duration: 2, turns: [[0, 0], [2, 1]], circles: [{ t: 1, turns: 1 }],
      phases: [{ direction: 'forward', from: 0, to: 1 }, { direction: 'backward', from: 1, to: 2 }],
    });
    expect(c.series[0].markArea.data).toHaveLength(2);
    expect(charts.renderSvg(c, 600, 300)).toContain('<svg');
    const s = charts.shadowboxOption({
      duration: 1, reach: { left: [[0, 0.4]], right: [[0, 0.4]] },
      punches: [{ t: 0.5, hand: 'left', kind: 'hook', reach: 0.7 }], extended: 0.85, retracted: 0.6,
    });
    expect(s.series[0].markPoint.data).toEqual([{ coord: [0.5, 0.7], value: 'hook' }]);
    expect(s.series[1].markPoint.data).toEqual([]);
    expect(charts.renderSvg(s, 600, 300)).toContain('EXTENDED 0.85');
    const a = charts.accountingOption({
      blocks: [
        { name: 'A', sets: 3, workMs: 540000, restMs: 120000, reps: null },
        { name: 'P', sets: 2, workMs: null, restMs: 45000, reps: 20 },
      ],
      totals: { workMs: 540000, restMs: 165000, reps: 20, sets: 5 },
    });
    expect(a.series[0].data).toEqual([540, 0]);
    expect(a.series[0].label.formatter({ value: 0 })).toBe('');
    expect(a.series[1].label.formatter({ value: 45, dataIndex: 1 })).toBe(
      '45 s rest · 20 reps · work untimed',
    );
    expect(charts.renderSvg(a, 600, 300)).toContain('540 s');
  });
});

describe('the generator', () => {
  it('reads the analysers\' numeric constants with their lines', () => {
    const rows = constantRows(
      [{ path: 'src/analysis/x.ts', text: 'const a = 1;\nexport const LIMIT = 3;\n' },
        { path: 'src/other/y.ts', text: 'export const NOPE = 1;\n' }],
      { 'src/analysis/x.ts': { LIMIT: 3 } },
    );
    expect(rows).toEqual([{ name: 'LIMIT', value: 3, path: 'src/analysis/x.ts', line: 2 }]);
    expect(Object.keys(FOLDERS)).toContain('analysis');
  });

  it('follows every relative import, export and import() of a file, JSON included', () => {
    const root = mkdtempSync(join(tmpdir(), 'closure-'));
    const put = (p: string, text: string) => {
      mkdirSync(dirname(join(root, p)), { recursive: true });
      writeFileSync(join(root, p), text);
    };
    put('src/a.ts', "import { b } from './b';\nimport x from './x.json' with { type: 'json' };\n"
      + "export * from './c';\nimport './side';\nconst v = () => import('./lazy');\n"
      + "import { gone } from './missing';\nimport y from 'vitest';\n");
    put('src/b/index.ts', "import { a } from '../a';\n");
    put('src/x.json', '{}');
    put('src/c.ts', '');
    put('src/side.ts', '');
    put('src/lazy.ts', '');
    put('src/unrelated.ts', '');
    try {
      expect(graph.closure(root, 'src/a.ts')).toEqual(['src/a.ts', 'src/b/index.ts', 'src/c.ts',
        'src/lazy.ts', 'src/side.ts', 'src/x.json']);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('finds the committed README and figures current', () => {
    const run = spawnSync(process.execPath, ['scripts/readme.mjs', '--check'], {
      encoding: 'utf8',
    });
    expect(run.stderr).toBe('');
    expect(run.status).toBe(0);
    expect(run.stdout).toMatch(/derived files current/);
    // The whole generator in a child process: 44-51 s on a CI runner with coverage before train 9
    // (runs 48103169180, 48104504965), 64 s once its pages, share pages and programme joined.
  }, 120000);

  it('reads storage keys, test groups and page summaries', () => {
    expect(storageKeys([{ path: 'src/a.ts', text: "x\nexport const DRAFT_KEY = 'k.v1';\n" }]))
      .toEqual([{ name: 'DRAFT_KEY', value: 'k.v1', path: 'src/a.ts', line: 2 }]);
    expect(describes("describe('a', () => {});\n  describe( 'b', x)")).toEqual(['a', 'b']);
    expect(pageSummary('<!-- c -->\n# Title\n\n![img](x)\n\nFirst one. Second.\n')).toEqual({
      title: 'Title', first: 'First one.',
    });
    expect(pageSummary('')).toEqual({ title: '', first: '' });
    expect(rasters([{ name: 'x' }])).toEqual([
      'docs/img/motion-x.png', 'docs/img/coach-summary.png', 'public/og/og.png',
      'public/icons/apple-touch-icon.png', 'public/icons/icon-192.png',
      'public/icons/icon-512.png',
    ]);
  });
});

describe('the .ai layer and the workflows', () => {
  it('reads front matter, rules, policy and workflow jobs', () => {
    expect(ai.frontmatter('---\nid: x.y\ntitle: "T"\nempty:\n---\nbody')).toEqual({
      id: 'x.y', title: 'T',
    });
    expect(ai.frontmatter('no front matter')).toEqual({});
    expect(ai.sourceOf('.ai/repo/rules/vendor/fleet/rules/a.md')).toBe('vendor/fleet');
    expect(ai.sourceOf('.ai/repo/rules/project/a.md')).toBe('project');
    const found = ai.rules(process.cwd());
    expect(found.length).toBeGreaterThan(0);
    expect(found.some((x: { id: string }) => x.id === 'ai.repo.rules')).toBe(false);
    expect(ai.rules('/nonexistent')).toEqual([]);
    const policy = ai.policySummary([
      'profiles:', '  default: implementation', 'verification:', '  finish_requires:',
      '    - a', '    - b', 'ui:', '  kit: ""', '  visibility: public', '',
    ].join('\n'));
    expect(policy).toEqual({
      profile: 'implementation', finishRequires: ['a', 'b'], kit: '', visibility: 'public',
    });
    expect(ai.policySummary('')).toEqual({
      profile: '', finishRequires: [], kit: '', visibility: '',
    });
    const jobs = ai.workflowJobs([
      'name: W', 'on: push', 'jobs:', '  a:', '    name: First', '    steps:',
      '      - name: S1', '      - run: x', '  b:', '    needs: [a, c]', '    uses: ./x.yml',
      '  c:', '    name: Shard ${{ matrix.shard }}/${{ strategy.job-total }}', '    strategy:',
      '      matrix:', '        shard: [1, 2, 3]', '        side: [l, r]', '    steps:',
      '      - name: S2',
      '  d:', '    name: Part ${{ matrix.part }} of ${{ strategy.job-total }}', '',
    ].join('\n'));
    expect(jobs).toEqual([
      { id: 'a', name: 'First', needs: [], steps: ['S1'] },
      { id: 'b', name: 'b', needs: ['a', 'c'], steps: [] },
      { id: 'c', name: 'Shard *shard*/6', needs: [], steps: ['S2'] },
      { id: 'd', name: 'Part *part* of N', needs: [], steps: [] },
    ]);
    expect(ai.workflows(process.cwd()).map((w: { name: string }) => w.name)).toContain('Pages');
  });
});

describe('the registers of the .ai layer', () => {
  const root = process.cwd();

  it('reads decisions, knowledge, features and the owner\'s records from the tree', () => {
    expect(ai.inlineList('[adr-0001, adr-0005]')).toEqual(['adr-0001', 'adr-0005']);
    expect(ai.inlineList('[]')).toEqual([]);
    expect(ai.inlineList('adr-0001')).toEqual([]);
    expect(ai.inlineList(undefined)).toEqual([]);

    const list = ai.adrs(root);
    expect(list.length).toBeGreaterThanOrEqual(10);
    expect(list.map((a: { id: string }) => a.id)).toEqual(
      [...list.map((a: { id: string }) => a.id)].sort());
    for (const a of list) {
      expect(a.id).toMatch(/^adr-\d{4}$/);
      expect(['proposed', 'accepted', 'superseded', 'rejected']).toContain(a.status);
      expect(existsSync(join(root, a.path))).toBe(true);
    }

    const notes = ai.knowledgeNotes(root);
    expect(notes.map((n: { id: string }) => n.id)).toContain('frame-times-from-the-stream');
    expect(notes.some((n: { path: string }) => n.path.endsWith('README.md'))).toBe(false);
    const dates = notes.map((n: { date: string }) => n.date);
    expect(dates).toEqual([...dates].sort().reverse());

    const features = ai.productFeatures(root);
    expect(features.map((f: { id: string }) => f.id)).toContain('boxing-techniques');
    const weights = features.map((f: { weight: number }) => f.weight);
    expect(weights).toEqual([...weights].sort((a, b) => a - b));

    const owner = ai.ownerDecisions(root);
    expect(owner.map((d: { date: string }) => d.date)).toContain('2026-12-07');
    expect(ai.adrs('/nonexistent')).toEqual([]);
    expect(ai.knowledgeNotes('/nonexistent')).toEqual([]);
    expect(ai.productFeatures('/nonexistent')).toEqual([]);
    expect(ai.ownerDecisions('/nonexistent')).toEqual([]);
  });

  const adr = { id: 'adr-0001', title: 'A | B', status: 'accepted', date: '2026-12-06',
    path: '.ai/repo/adrs/0001-a.md' };

  it('links every decision and counts them by status', () => {
    const out = records.decisionsRegion([adr, { ...adr, id: 'adr-0002', status: 'proposed' }],
      [{ title: 'Owner', path: 'docs/decisions/0001.md' }], '../');
    expect(out).toContain('[ADR 0001](../.ai/repo/adrs/0001-a.md)');
    expect(out).toContain('A \\| B');
    expect(out).toContain('2 decisions (1 accepted, 1 proposed)');
    expect(out).toContain('[Owner](../docs/decisions/0001.md)');
  });

  it('refuses a feature that names a decision which does not exist', () => {
    const feature = { name: 'F', headline: 'H', status: 'stable', path: 'f.md', adrs: ['adr-0001'] };
    expect(records.featuresRegion([feature], [adr], '')).toContain('[ADR 0001](.ai/repo/adrs/');
    expect(records.featuresRegion([{ ...feature, adrs: [] }], [adr], '')).toContain('| — |');
    expect(() => records.featuresRegion([{ ...feature, adrs: ['adr-0099'] }], [adr], ''))
      .toThrow(/adr-0099/);
  });

  it('lists the knowledge with when to read it', () => {
    const out = records.knowledgeRegion([{ title: 'T', class: 'lesson', when: 'Before X.',
      date: '2026-12-07', path: 'k.md' }], '');
    expect(out).toContain('| [T](k.md) | `lesson` | Before X. | 2026-12-07 |');
  });

  it('shows each project with the paths that prove its use, and refuses a missing one', () => {
    const eco = {
      ROLE_NAME: { ui: { en: 'UI layer' }, sibling: { en: 'Sibling' } },
      byRole: () => [
        { id: 'a', name: 'A', url: 'https://a/', role: 'ui', en: 'x', evidence: ['package.json'] },
        { id: 'b', name: 'B', url: 'https://b/', role: 'sibling', en: 'y', evidence: [] },
      ],
    };
    const out = records.ecosystemRegion(eco, root, '../');
    expect(out).toContain('[`package.json`](../package.json)');
    expect(out).toContain('a shared stance, no code');
    const broken = { ...eco, byRole: () => [{ ...eco.byRole()[0], evidence: ['nope.txt'] }] };
    expect(() => records.ecosystemRegion(broken, root, '')).toThrow(/nope\.txt/);
  });
});

describe('the body map', () => {
  it('derives the joints each analyser reads from its source', () => {
    const body = [
      'export function a(f) { return LM.lHip; }',
      'export function b(f) { return a(f) + LM.nose; }',
      'export function c(f) { return 1; }',
    ].join('\n');
    const helpers = bodymap.helperJoints(body);
    expect([...helpers.b].sort()).toEqual(['lHip', 'nose']);
    expect([...helpers.c]).toEqual([]);
    expect(bodymap.jointsRead('x = b(f); y = LM.rWrist;', helpers))
      .toEqual(['lHip', 'nose', 'rWrist']);
    expect(bodymap.jointLabel('lShoulder')).toBe('left shoulder');
    expect(bodymap.jointLabel('nose')).toBe('nose');
    expect(bodymap.roundPath('M1.234,5.678L-0.04,2e-7')).toBe('M1.2,5.7L0,0');
    const frame = skeleton.project(pose('pushups', 0)!, 25, 12).image;
    const svg = bodymap.bodyMapSvg({
      bones: BONES,
      panels: [{ title: 'P', file: 'p.ts', frame, read: [11, 13, 15], readNames: ['lShoulder'] }],
    });
    expect(svg).toContain('reads 3 of 13 tracked joints · p.ts');
    expect(svg).toContain('url(#bm-glow)');
    expect(svg).toContain('>left shoulder</text>');
  });
});

describe('the measurements behind the figures', () => {
  it('runs the control routine and the early stop through the engine', async () => {
    const m = {
      synth: await import('../../src/demo/synth'),
      types: await import('../../src/vision/types'),
      body: await import('../../src/analysis/body'),
      pushups: await import('../../src/analysis/pushups'),
      circles: await import('../../src/analysis/armCircles'),
      shadow: await import('../../src/analysis/shadowbox'),
      coach: await import('../../src/analysis/coach'),
      geometry: await import('../../src/analysis/geometry'),
      program: await import('../../src/workout/program'),
      runner: await import('../../src/workout/runner'),
      journal: await import('../../src/store/journal'),
      workoutTypes: await import('../../src/workout/types'),
      kernel: await import('../../src/kernel/index'),
    };
    const { jitter } = await import('./kernel-helpers');
    const kern = data.kernelMeasure(m, jitter, 600);
    // The tests' own threshold for the filter: more than 3x steadier on a still pose.
    expect(kern.factor).toBeGreaterThan(3);
    expect(kern.peaks.smooth).toBeGreaterThan(m.shadow.EXTENDED);
    const svg = charts.renderSvg(charts.kernelOption(kern), 600, 300);
    expect(svg).toContain('EXTENDED 0.85');
    expect(data.wobble([])).toBeNaN();
    expect(data.abi([
      '#[no_mangle]',
      'pub extern "C" fn a(x: u32) -> u32 {',
      'pub extern "C" fn b() {',
      'fn private() {}',
    ].join('\n'))).toEqual([
      { name: 'a', args: 'x: u32', ret: 'u32', line: 2 },
      { name: 'b', args: '', ret: '', line: 3 },
    ]);
    // The owner's numbers, typed: never computed by the code under test.
    expect(data.accounting(m).totals).toEqual({
      workMs: 900000, restMs: 285000, reps: 20, sets: 8, workIncomplete: true,
    });
    expect(data.earlyStop(m).totals).toMatchObject({ workMs: 137000, restMs: 60000 });
    expect(data.programPhases(m)[0].kind).toBe('countdown');
    const push = data.pushupSeries(m, 4000);
    expect(push.reps).toHaveLength(2);
    expect(push.up).toBe(m.pushups.PUSHUP_UP);
    const circles = data.circleSeries(m, 2200);
    expect(circles.circles.map((c: { direction: string }) => c.direction))
      .toEqual(['forward', 'forward', 'backward', 'backward']);
    expect(data.shadowSeries(m).punches.map((p: { kind: string }) => p.kind))
      .toEqual(['straight', 'straight', 'hook', 'uppercut']);
    expect(data.coachSummary(m).sessions.map((x: { name: string }) => x.name))
      .toEqual(['Push-ups', 'Arm circles', 'Shadowboxing']);
    // The learned-recognition plan (docs/ml.md): the corpus is every programme of the athlete,
    // and the rules count a clean push-up programme's ten reps (20 s at one rep per 2 s).
    const corpus = data.corpus(m);
    expect(corpus.map((p: { name: string }) => p.name)).toEqual(Object.keys(m.synth.PROGRAMMES));
    const plank = corpus.find((p: { name: string }) => p.name === 'pushups');
    expect(plank).toMatchObject({ seconds: 21, frames: 630 });
    expect(plank.sessions).toEqual([{ exercise: 'pushups', count: 10 }]);
    const layout = data.featureLayout(m, [{ read: [11, 13] }, { read: [13, 0] }]);
    expect(layout.joints).toEqual([0, 11, 13]);
    expect(layout.width).toBe(3 * 3 + m.kernel.ANGLES.length);
    const net = data.networkLayers(2, {
      channels: 1, kernel: 3, dilations: [1, 2], exercises: ['a'], events: ['b', 'c'],
    });
    // conv1 3*2*1+1, conv2 3*1*1+1, heads 1*1+1 and 1*2+2: typed, not computed.
    expect(net.layers.map((l: { params: number }) => l.params)).toEqual([7, 4, 2, 4]);
    expect(net).toMatchObject({ params: 17, bytes: 68, field: 7 });
    expect(data.thin([1, 2, 3, 4], 2)).toEqual([1, 3, 4]);
    expect(data.times(100)).toHaveLength(3);
  }, 60000);
});

describe('the social card counts exercises in Czech', () => {
  it('declines the noun by the plural Intl.PluralRules picks', async () => {
    // @ts-expect-error -- plain ESM helper of the README generator, no type declarations
    const { exercisesCs } = await import('../../scripts/readme/illustrations.mjs');
    expect([1, 3, 4, 5, 7].map(exercisesCs)).toEqual(['1 cvik', '3 cviky', '4 cviky', '5 cviků',
      '7 cviků']);
  });
});
