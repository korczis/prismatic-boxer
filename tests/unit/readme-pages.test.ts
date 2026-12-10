import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  accuracyRegion, agreementRegion, budgetsRegion, limitsRegion, shownText,
  // @ts-expect-error -- plain ESM script, no type declarations
} from '../../scripts/readme/accuracy.mjs';
import {
  appViews, assetsRegion, cameraRegion, featureCounts, gatesRegion, glossaryIndex, GROUP_EN,
  headerSentence, jitterRegion, lensRegion, libraryRegion, namedRegion, ROUTE_FILES,
  plansRegion, projectsRegion, recordRegion, replayRegion, signalRegion, suiteCell,
  testGroups,
  testTitles, typedCounts, VIEW_TEXT, viewsRegion,
  // @ts-expect-error -- plain ESM helpers of the README generator, no type declarations
} from '../../scripts/readme/pages.mjs';
// @ts-expect-error -- see above
import { constantSources } from '../../scripts/readme/guides.mjs';
// @ts-expect-error -- see above
import { docPages, docsTable, KEYS, openApp, storageKeys } from '../../scripts/readme.mjs';

const SITE = 'https://example.org/boxer/';

describe('the unit of a constant', () => {
  const unit = (text: string) =>
    constantSources([{ path: 'src/analysis/x.ts', text }]).PROBE?.unit;

  it('is the one its line ends with, else the one its comment names or describes', () => {
    expect(unit('/** Height (m) and hold (ms). */\nexport const PROBE = 110; // degrees'))
      .toBe('degrees');
    expect(unit('/** How long (ms) it lasts. */\nexport const PROBE = 2;')).toBe('ms');
    expect(unit('/** Elbow angle of a punch. */\nexport const PROBE = 2;')).toBe('degrees');
    expect(unit('/** Frames to wait. */\nexport const PROBE = 2;')).toBe('frames');
    expect(unit('/** A table. */\nexport const PROBE = {};')).toBeUndefined();
  });

  it('refuses a shared comment with two units, and a number without any', () => {
    expect(() => unit('/** Height (m) and hold (ms). */\nexport const PROBE = 110;'))
      .toThrow('names m and ms');
    expect(() => unit('/** Something. */\nexport const PROBE = 110;')).toThrow('no unit');
  });
});

describe('the suites table of docs/testing.md', () => {
  it('reads the groups that open a line, escapes and all, and no describe inside a string', () => {
    const text = [
      "describe('the owner\\'s projects', () => {",
      "  test.describe(\"in a 'quote'\", () => {});",
      "  expect(describes(\"describe('a', () => {}); describe( 'b', x)\")).toEqual([]);",
      '});',
      'for (const w of WIDTHS) test.describe(`at ${w.name}`, () => {});',
      'describe(`at ${w.name}`, () => {});',
    ].join('\n');
    expect(testGroups(text)).toEqual(["the owner's projects", "in a 'quote'"]);
  });

  it('falls back to the test titles, parameters shown as an ellipsis', () => {
    const text = [
      "test('one | two', async () => {});",
      "  it.skip('skipped', () => {});",
      'test(`at ${w}px`, () => {});',
      "const x = 'test(\\'not a test\\')';",
    ].join('\n');
    expect(testTitles(text)).toEqual(['one | two', 'skipped', 'at …px']);
    expect(suiteCell(text)).toBe(
      '<details><summary>its tests</summary>one \\| two · skipped · at …px</details>',
    );
    expect(suiteCell("describe('g', () => { test('t', () => {}); });")).toBe('g');
    expect(suiteCell('// nothing here')).toBe('—');
  });
});

describe('the views of docs/app.md', () => {
  const main = [
    "import { renderA } from './ui/a';",
    "import { renderB, other } from './ui/b';",
    'export const NAV = [',
    "  { path: '/', label: 'A', icon: 'home', tab: true },",
    "  { path: '/b', label: 'B', icon: 'book', tab: false },",
    "  { path: '/c', label: 'C', icon: 'x', tab: true },",
    '] as const;',
    'const VIEWS: Record<string, (r: Route) => () => void> = {',
    "  '/': (root) => renderA(root),",
    "  '/b': renderB,",
    "  '/c': (root) => {",
    "    void import('./ui/c').then(({ renderC }) => renderC(root));",
    '  },',
    '};',
  ].join('\n');

  it('reads every view with its module from NAV and VIEWS, lazy ones too', () => {
    expect(appViews(main)).toEqual([
      { path: '/', label: 'A', tab: true, module: 'src/ui/a.ts', lazy: false },
      { path: '/b', label: 'B', tab: false, module: 'src/ui/b.ts', lazy: false },
      { path: '/c', label: 'C', tab: true, module: 'src/ui/c.ts', lazy: true },
    ]);
  });

  it('says which view the menu leaves out', () => {
    const out = appViews(main.replace(/(path: '\/b'[^}]*tab: (?:true|false))/, '$1, group: null'));
    expect(out.map((v: { menu?: boolean }) => v.menu)).toContain(false);
    expect(appViews(main).map((v: { menu?: boolean }) => v.menu)).not.toContain(false);
  });

  it('ends a view at the next key even when that key is computed', () => {
    const computed = main.replace("  '/b': renderB,\n",
      "  '/b': renderB,\n  [ROOT]: () => { void import('./ui/other'); },\n");
    expect(computed).not.toBe(main);
    expect(appViews(computed)).toEqual(appViews(main));
  });

  it('refuses a source it cannot read, a view without a module and one nobody described', () => {
    expect(() => appViews('const NAV = [];')).toThrow(/no NAV entries/);
    expect(() => appViews(main.replace("  '/b': renderB,\n", ''))).toThrow(/\/b is in NAV/);
    expect(() => appViews(main.replace("import { renderA } from './ui/a';\n", '')))
      .toThrow(/no module found for \//);
    const views = appViews(main);
    expect(() => viewsRegion(views, SITE)).toThrow(/describe the view \/b in VIEW_TEXT/);
  });

  it('describes every view of the app and links each to its page and its module', () => {
    const views = appViews(ROUTE_FILES.map((f: string) => readFileSync(f, 'utf8')).join('\n'),
      'src/ui');
    expect(views.map((v: { path: string }) => v.path).sort())
      .toEqual(Object.keys(VIEW_TEXT).sort());
    const region = viewsRegion(views, SITE);
    expect(region).toContain(`[\`#/knihovna\`](${SITE}app/#/knihovna)`);
    expect(region).toContain('[`ui/library.ts`](../src/ui/library.ts) | sheet Víc |');
    expect(region).toMatch(/\(loaded when opened\) \| bottom bar \|/);
  });

  it('counts the library\'s shelves and names the table each kind is read from', () => {
    const sources: Record<string, string> = {
      exercise: 'src/vision/types.ts', plan: 'src/workout/plans.json',
      rank: 'src/analysis/glossary.ts',
    };
    const world = { kind: (id: string) => ({ source: sources[id] }) };
    const region = libraryRegion(
      [{ kind: 'exercise' }, { kind: 'plan' }, { kind: 'plan' }, { kind: 'rank' }],
      { exercise: 'Cviky', plan: 'Plány', rank: 'Hodnosti' },
      world,
    );
    expect(region.split('\n').slice(2)).toEqual([
      '| **Cviky** | [`exercise`](entities.md) | 1 '
        + '| [`src/vision/types.ts`](../src/vision/types.ts) |',
      '| **Plány** | [`plan`](entities.md) | 2 '
        + '| [`src/workout/plans.json`](../src/workout/plans.json) |',
      '| **Hodnosti** | [`rank`](entities.md) | 1 '
        + '| [`src/analysis/glossary.ts`](../src/analysis/glossary.ts) |',
    ]);
  });
});

describe('the catalogues of docs/routine.md and docs/getting-started.md', () => {
  it('lists each plan with its first and last day', () => {
    const plans = [
      { id: 'a', name: 'A | b', level: 'beginner', days: [{}, {}] },
      { id: 'd', name: 'Desk', level: 'break', days: [{}] },
    ];
    const totals = (p: { id: string }, day: number) => (p.id === 'a'
      ? { workS: 90 + day * 60, restS: 30, reps: day ? 12 : 0, squats: day ? 20 : 0 }
      : { workS: 150, restS: 0, reps: 0, squats: 0 });
    const camera = (p: { id: string }) => (p.id === 'd' ? 'desk' : 'room');
    expect(plansRegion(plans, totals, camera).split('\n').slice(2)).toEqual([
      '| **A \\| b** (`a`) | `beginner` | 2 | whole body, in a room | 1.5 min work, 0.5 min rest '
        + '| 2.5 min work, 0.5 min rest, 12 push-ups, 20 squats |',
      '| **Desk** (`d`) | `break` | 1 | upper body, at a desk | 2.5 min work, 0 min rest '
        + '| 2.5 min work, 0 min rest |',
    ]);
  });

  it('says where the camera goes for each exercise, from the guides', () => {
    const region = cameraRegion({
      pushups: { camera: { body: 'full', facing: 'side' } },
      other: { camera: { body: 'upper', facing: 'front' } },
    }, { pushups: 'Push-ups' }, SITE);
    const guide = (ex: string) => `[\`#/navody?ex=${ex}\`](${SITE}app/#/navody?ex=${ex})`;
    expect(region.split('\n').slice(2)).toEqual([
      `| Push-ups | the whole body | side-on | ${guide('pushups')} |`,
      `| other | the upper body is enough | front-on | ${guide('other')} |`,
    ]);
  });
});

describe('the edge cases of docs/app.md', () => {
  it('quotes the signal constants a technique score needs', () => {
    expect(signalRegion({
      SCORE_MIN_FPS: 24, SCORE_MAX_LATENCY: 100, SIGNAL_FRAMES: 60, SIGNAL_WARMUP: 15,
    })).toBe('Below `SCORE_MIN_FPS` (24 poses a second), or above `SCORE_MAX_LATENCY` (100 ms at '
      + 'the 95th percentile of pose latency), judged over the last `SIGNAL_FRAMES` (60) frames '
      + 'once `SIGNAL_WARMUP` (15) have arrived, a punch counts and gets no score.');
  });
});

describe('a constant added since sources.json was written', () => {
  it('is in the registry the generator loads, with its comment and unit', async () => {
    const files = [{ path: 'src/analysis/probe.ts',
      text: '/** How long (ms) it lasts. */\nexport const PROBE = 2;' }];
    const { sources, loader } = await openApp(process.cwd(), files);
    try {
      const { sourceOf } = await loader.load('/src/entities/derive.ts');
      expect(sourceOf('PROBE')).toMatchObject({ path: 'src/analysis/probe.ts', unit: 'ms' });
      expect(JSON.parse(sources).PROBE).toEqual(sourceOf('PROBE'));
      // Every other line comes from the files given too, none from the committed copy.
      expect(sourceOf('EXTENDED')).toBeUndefined();
    } finally {
      await loader.close();
    }
  });
});

describe('the lens table of docs/recognition.md', () => {
  it('gives recall and false punches a minute, the filter alone and as the app reads', () => {
    const none = { seconds: 30, punches: 0, read: 0, falsePunches: 0, moves: 0, readMoves: 0,
      falseMoves: 0 };
    const scores: Record<string, object> = {
      jab: { punches: 4 }, slip: { moves: 2, readMoves: 1 }, walk: {},
    };
    const text = lensRegion({
      LENS_ROWS: Object.keys(scores).map((name) => ({ name, motions: [name] })),
      noisy: ({ cm }: { cm: number }) => cm,
      lensScore: (_row: unknown, motion: string, fps: number, cm: number, path: string) => ({
        ...none, ...scores[motion], falsePunches: path === 'app' ? 0 : cm,
        read: motion === 'jab' ? (path === 'app' ? 4 : fps / 30) : 0,
      }),
      lensSum: (s: object[]) => s[0],
    }, [[30, 2]]);
    expect(text.split('\n').slice(2)).toEqual([
      '| jab | 25 % → 100 %, false 4 → 0 |',
      '| slip | 50 % → 50 %, false 4 → 0 |',
      '| walk | false 4 → 0 |',
    ]);
  });

  it('gives the share read as the right technique, for the motions with a punch', () => {
    const text = namedRegion({
      LENS_ROWS: ['jab', 'rest'].map((name) => ({ name, motions: [name] })),
      lensScore: (_row: unknown, motion: string, _fps: number, add: (f: object) => number,
        path: string) => ({ punches: motion === 'jab' ? 4 : 0,
        named: path === 'app' ? add({ t: 1 }) : 1 }),
      lensSum: (s: object[]) => s[0],
    }, (_f: object, _t: number, cm: number) => cm, [[30, 4], [30, 2]]);
    expect(text.split('\n').slice(2)).toEqual(['| jab | 25 % → 100 % | 25 % → 50 % |']);
  });

  it('lists under jitter only the motions with a punch that nobody threw', () => {
    const text = jitterRegion({
      LENS_ROWS: ['jog', 'rest'].map((name) => ({ name, motions: [name] })),
      lensScore: (_row: unknown, motion: string, _fps: number, add: (f: object) => number,
        path: string) => ({ seconds: 30, falsePunches: motion === 'jog' && path === 'app'
        ? add({ t: 1 }) : 0 }),
      lensSum: (s: object[]) => s[0],
    }, (_f: object, _t: number, cm: number) => cm, [[30, 2], [60, 4]]);
    expect(text.split('\n').slice(2)).toEqual(['| jog | 0 → 4 | 0 → 8 |']);
  });
});

describe('the replay report of docs/replay.md', () => {
  const report = (trace: string, falseStarts: number) => ({
    trace,
    falseStarts,
    negativeMinutes: 0.5,
    falseStartsPerNegativeMinute: falseStarts * 2,
    byExercise: { pushups: { labelled: 10, counted: 9, precision: 1, recall: 0.9,
      recallInterval: [0.5958, 0.9821], f1: 0.9474 } },
  });

  it('shows every trace against its baseline and the slack the replay allows', () => {
    const text = replayRegion({
      reports: [report('demo', 1), report('pilot', 2)],
      baseline: { demo: { recall: { pushups: 0.95 }, falseStarts: 1 } },
      slack: 0.02,
    });
    expect(text).toContain('| Precision | Recall | Recall 95 % CI | F1 | Baseline recall |');
    expect(text)
      .toContain('| `demo` | pushups | 10 | 9 | 100 % | 90 % | 59.6 – 98.2 % | 94.7 % | 95 % |');
    expect(text)
      .toContain('| `pilot` | pushups | 10 | 9 | 100 % | 90 % | 59.6 – 98.2 % | 94.7 % | none |');
    expect(text).toContain('`demo`: 1 false start in 0.5 min of labelled idle '
      + '(2 false-start session(s) per negative minute; baseline 1); '
      + '`pilot`: 2 false starts in 0.5 min of labelled idle '
      + '(4 false-start session(s) per negative minute; baseline none).');
    expect(text).toContain('more than 2 points below its baseline');
  });

  it('shows an empty class and a trace without idle as undefined, never as 100 %', () => {
    const text = replayRegion({
      reports: [{ trace: 'demo', falseStarts: 0, negativeMinutes: 0,
        falseStartsPerNegativeMinute: null,
        byExercise: { squats: { labelled: 0, counted: 0, precision: null, recall: null,
          recallInterval: null, f1: null } } }],
      baseline: { demo: { recall: { squats: null }, falseStarts: 0 } },
      slack: 0.02,
    });
    expect(text).toContain('| `demo` | squats | 0 | 0 | — | — | — | — | — |');
    expect(text)
      .toContain('`demo`: 0 false starts in 0 min of labelled idle (rate n/a; baseline 0)');
  });
});

describe('counts typed into a feature record', () => {
  it('finds numbers and number words, not names, identifiers or code', () => {
    expect(typedCounts('Four plans, 900 s of work, 2.5 min and six weeks')).toEqual(
      ['900', '2.5', 'Four', 'six'],
    );
    expect(typedCounts('the 1-2 and 1-1-2 combinations, wasm32, `33 landmarks`, ADR-0003, '
      + 'one record, v1.2')).toEqual([]);
  });

  it('reads the title, the headline, the summary and the body, never the other keys', () => {
    const text = [
      '---', 'id: x', 'weight: 20', 'title: Three things', 'headline: A thing',
      'summary: Done in 5 steps', '---', '', 'Six more.', '',
    ].join('\n');
    expect(featureCounts('.ai/repo/features/x.md', text)).toEqual([
      '.ai/repo/features/x.md types the count "5"',
      '.ai/repo/features/x.md types the count "Three"',
      '.ai/repo/features/x.md types the count "Six"',
    ]);
  });
});

describe('the index of the docs', () => {
  it('lists every page and the README of a folder of pages', () => {
    const root = mkdtempSync(join(tmpdir(), 'boxer-docs-'));
    try {
      mkdirSync(join(root, 'docs/audit'), { recursive: true });
      mkdirSync(join(root, 'docs/img'));
      writeFileSync(join(root, 'docs/b.md'), '# B');
      writeFileSync(join(root, 'docs/a.md'), '# A');
      writeFileSync(join(root, 'docs/audit/README.md'), '# Audit');
      writeFileSync(join(root, 'docs/img/x.svg'), '<svg/>');
      expect(docPages(root)).toEqual(['a.md', 'audit/README.md', 'b.md']);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
    expect(docsTable([{ title: 'A', file: 'a.md', first: 'First.' }], 'docs/'))
      .toBe('| Page | What it explains |\n| --- | --- |\n| [A](docs/a.md) | First. |');
  });
});

describe('the privacy page', () => {
  it('shows a record as stored, with its hash', () => {
    expect(recordRegion({ id: 'r', day: '2026-12-07' }, 'abc')).toBe(
      '```json\n{\n  "id": "r",\n  "day": "2026-12-07",\n  "hash": "abc"\n}\n```',
    );
  });

  it('reads the pose model\'s source and pin from scripts/assets.mjs', () => {
    const text = [
      "export const MODEL_URL = 'https://x.org/a/'",
      "  + 'b/model.task';",
      `export const MODEL_SHA256 = '${'a'.repeat(64)}';`,
    ].join('\n');
    const region = assetsRegion(text);
    expect(region).toContain('`model.task`');
    expect(region).toContain('<https://x.org/a/b/model.task>');
    expect(region).toContain(`\`${'a'.repeat(64)}\``);
    expect(assetsRegion(readFileSync('scripts/assets.mjs', 'utf8')))
      .toContain('`models/pose_landmarker_full.task`');
    expect(() => assetsRegion('nothing')).toThrow(/MODEL_URL or MODEL_SHA256/);
  });
});

describe('the gates and browser projects of docs/testing.md', () => {
  it('takes the first sentence of a header, answering a question that opens it', () => {
    expect(headerSentence('#!/usr/bin/env node\n// Holds a rule. More.\nimport x;')).toBe(
      'Holds a rule.',
    );
    expect(headerSentence('// Is it done? Three facts say. More.\n')).toBe(
      'Is it done? Three facts say.',
    );
    expect(headerSentence('// no full stop\n')).toBe('no full stop');
    expect(headerSentence('import x;')).toBe('');
  });

  it('lists every gate and whether yarn gates runs it', () => {
    const region = gatesRegion([
      { name: 'a', text: '// Gate a | holds. More.' },
      { name: 'b', text: '// Gate b.' },
    ], "import { main as a } from './a.mjs';");
    expect(region.split('\n').slice(2)).toEqual([
      '| [`a.mjs`](../scripts/gates/a.mjs) | Gate a \\| holds. | `yarn gates`, CI |',
      '| [`b.mjs`](../scripts/gates/b.mjs) | Gate b. | on its own (`node scripts/gates/b.mjs`) |',
    ]);
  });

  it('reads the browser projects from the config', () => {
    const config = [
      'projects: [',
      '  {', "    name: 'p',", '    testMatch: /prod\\.spec\\.ts/,',
      '    use: { viewport: { width: 10, height: 20 } },', '  },',
      '  {', "    name: 'q',", '    testMatch: pose,', '    workers: 1,', '  },',
      '  {', "    name: 'r',", '    testIgnore: [pose],', '    use: { hasTouch: true },', '  },',
      '  {', "    name: 's',", '  },',
      ']',
    ].join('\n');
    expect(projectsRegion(config).split('\n').slice(2)).toEqual([
      '| **p** | 10 × 20 | no | only `prod.spec.ts`, against `BASE_URL` | parallel |',
      '| **q** | — | no | only the specs that run the pose model on a video | 1 |',
      '| **r** | — | yes | every spec but `prod.spec.ts` and the pose specs | parallel |',
      '| **s** | — | no | every spec | parallel |',
    ]);
    expect(() => projectsRegion('nothing')).toThrow(/no projects found/);
  });
});

describe('the glossary index', () => {
  it('lists each group with its linked entries and the experimental ones', () => {
    const glossary = {
      GROUP_NAME: { technique: 'Techniky', other: 'Jiné' },
      GLOSSARY: [
        { id: 'jab', group: 'technique', name: 'Direkt', reliability: 'stable' },
        { id: 'slip', group: 'technique', name: 'Úklon', reliability: 'experimental' },
      ],
    };
    expect(() => glossaryIndex(glossary, GROUP_EN)).toThrow(/name the glossary group other/);
    expect(glossaryIndex(glossary, { ...GROUP_EN, other: 'Other' }).split('\n').slice(2)).toEqual([
      '| Techniques | **Techniky** | [Direkt](#jab) · [Úklon](#slip) | 1 |',
      '| Other | **Jiné** |  | 0 |',
    ]);
  });
});

describe('the storage keys of docs/privacy.md', () => {
  it('finds constants, key builders and literal keys, each once, and every one described', () => {
    const files = [
      { path: 'src/a.ts', text: [
        "const META_KEY = 'm.v1';",
        'localStorage.setItem(META_KEY, x);',
        "localStorage.setItem('theme', x);",
        "globalThis.localStorage?.getItem('theme');",
        'export const langKey = (l: string): string => `${l}-${V}`;',
        'localStorage.getItem(langKey(l));',
      ].join('\n') },
      { path: 'src/b.ts', text: "localStorage.setItem('m.v1', y);" },
    ];
    expect(storageKeys(files)).toEqual([
      { name: 'META_KEY', value: 'm.v1', path: 'src/a.ts', line: 1 },
      { name: 'langKey', value: '<l>-<V>', path: 'src/a.ts', line: 5 },
      { name: 'theme', value: 'theme', path: 'src/a.ts', line: 3 },
    ]);
    expect(() => storageKeys([{ path: 'src/c.ts', text: 'localStorage.getItem(key);' }]))
      .toThrow(/src\/c.ts:1: a storage key the docs cannot name \(key\)/);
  });

  it('describes every key the app really uses', async () => {
    const { sourceFiles } = await import('../../scripts/readme/graph.mjs' as string);
    for (const k of storageKeys(sourceFiles(process.cwd()))) {
      expect(KEYS[k.name], k.name).toBeTruthy();
    }
  });
});

describe('the accuracy tables', () => {
  const budgets = [
    { name: 'BUDGET_A', quantity: 'count', tier: 'count', mode: 'absolute', value: 1,
      unit: 'reps', sources: ['x2020'], doc: 'why A' },
    { name: 'BUDGET_B', quantity: 'repDuration', tier: 'biomech', mode: 'relative', value: 0.1,
      unit: 'share', sources: ['x2020', 'sim'], doc: 'why B' },
  ];
  const sources = [{ id: 'x2020', url: 'https://doi.org/x' }, { id: 'sim', url: 'scripts/s.py' }];
  const cell = (max: number | null, extra = {}) => ({ lagMs: 40, bias: -0.5, loa95: [-1, 0],
    rmse: 0.6, p95abs: 0.9, max, runs: 24, ...extra });
  const quality = [
    { id: 'squats.count', budget: 'BUDGET_A', minFps: 30, byFps: { 15: cell(2), 30: cell(1) } },
    { id: 'squats.rep.durationMs', budget: 'BUDGET_B', minFps: null,
      byFps: { 15: cell(null), 30: cell(0.25) } },
  ];
  const shownFrom = (q: { minFps: number | null }) => (q.minFps ? { fps: q.minFps, measured: true }
    : { fps: 30, measured: false });

  it('lists every budget with its tier, value and linked sources', () => {
    const rows = budgetsRegion({ budgets, sources });
    expect(rows).toContain('| `BUDGET_A` | count | count | 1 reps | [x2020](https://doi.org/x) | '
      + 'why A |');
    expect(rows).toContain('| `BUDGET_B` | repDuration | biomech (tempo) | 10 % | '
      + '[x2020](https://doi.org/x), [sim](../scripts/s.py) | why B |');
  });

  it('marks each error within its budget, and a lost rate', () => {
    const rows = accuracyRegion({ budgets, quality }, shownFrom);
    expect(rows).toContain('| `squats.count` | `BUDGET_A` 1 reps | 30 fps | 2 | **1** |');
    expect(rows).toContain('| `squats.rep.durationMs` | `BUDGET_B` 10 % | estimate from 30 fps '
      + '| lost | 25 % |');
    expect(shownText({ fps: null, measured: false })).toBe('never (no rate reads it)');
  });

  it('gives the agreement at 30 fps and the gate\'s limits per exercise', () => {
    expect(agreementRegion({ budgets, quality })).toContain(
      '| `squats.count` | -0.5 | -1 to 0 | 0.9 | 0.6 | 40 |');
    const limits = limitsRegion({ COUNT_MIN_FPS: { squats: 30 }, CUES_MIN_FPS: { squats: 30 },
      gaugesIn: (_: string, tier: string) => (tier === 'count' ? ['squats.count'] : []) },
    { squats: 'Squats' }, shownFrom, quality);
    expect(limits).toContain('| Squats | 30 fps | 30 fps | `count` 30 fps | none measured: '
      + 'corrected from its count\'s rate |');
  });
});

