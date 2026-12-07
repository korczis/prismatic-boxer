import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  appViews, cameraRegion, featureCounts, libraryRegion, plansRegion, replayRegion, signalRegion,
  suiteCell, testGroups, testTitles, typedCounts, VIEW_TEXT, viewsRegion,
  // @ts-expect-error -- plain ESM helpers of the README generator, no type declarations
} from '../../scripts/readme/pages.mjs';
// @ts-expect-error -- see above
import { docPages, docsTable } from '../../scripts/readme.mjs';

const SITE = 'https://example.org/boxer/';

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

  it('refuses a source it cannot read, a view without a module and one nobody described', () => {
    expect(() => appViews('const NAV = [];')).toThrow(/no NAV entries/);
    expect(() => appViews(main.replace("  '/b': renderB,\n", ''))).toThrow(/\/b is in NAV/);
    expect(() => appViews(main.replace("import { renderA } from './ui/a';\n", '')))
      .toThrow(/no module found for \//);
    const views = appViews(main);
    expect(() => viewsRegion(views, SITE)).toThrow(/describe the view \/b in VIEW_TEXT/);
  });

  it('describes every view of the app and links each to its page and its module', () => {
    const views = appViews(readFileSync('src/main.ts', 'utf8'));
    expect(views.map((v: { path: string }) => v.path).sort())
      .toEqual(Object.keys(VIEW_TEXT).sort());
    const region = viewsRegion(views, SITE);
    expect(region).toContain(`[\`#/knihovna\`](${SITE}app/#/knihovna)`);
    expect(region).toContain('[`ui/library.ts`](../src/ui/library.ts) | drawer |');
    expect(region).toMatch(/\(loaded when opened\) \| bottom bar \|/);
  });

  it('counts the library\'s shelves and names the file each is read from', () => {
    const region = libraryRegion(
      [{ kind: 'exercise' }, { kind: 'plan' }, { kind: 'plan' }, { kind: 'rank' }],
      { exercise: 'Cviky', plan: 'Plány', rank: 'Hodnosti' },
    );
    expect(region.split('\n').slice(2)).toEqual([
      '| **Cviky** | `exercise` | 1 | [`src/guides/catalogue.ts`](../src/guides/catalogue.ts) |',
      '| **Plány** | `plan` | 2 | [`src/workout/plans.json`](../src/workout/plans.json) |',
      '| **Hodnosti** | `rank` | 1 | [`src/analysis/glossary.ts`](../src/analysis/glossary.ts) |',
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
      ? { workS: 90 + day * 60, restS: 30, reps: day ? 12 : 0 }
      : { workS: 150, restS: 0, reps: 0 });
    const camera = (p: { id: string }) => (p.id === 'd' ? 'desk' : 'room');
    expect(plansRegion(plans, totals, camera).split('\n').slice(2)).toEqual([
      '| **A \\| b** (`a`) | `beginner` | 2 | whole body, in a room | 1.5 min work, 0.5 min rest '
        + '| 2.5 min work, 0.5 min rest, 12 reps |',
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

describe('the replay report of docs/replay.md', () => {
  const report = (trace: string, falseStarts: number) => ({
    trace,
    falseStarts,
    negativeMinutes: 0.5,
    byExercise: { pushups: { labelled: 10, counted: 9, precision: 1, recall: 0.9 } },
  });

  it('shows every trace against its baseline and the slack the replay allows', () => {
    const text = replayRegion({
      reports: [report('demo', 1), report('pilot', 2)],
      baseline: { demo: { recall: { pushups: 0.95 }, falseStarts: 1 } },
      slack: 0.02,
    });
    expect(text).toContain('| `demo` | pushups | 10 | 9 | 100 % | 90 % | 95 % |');
    expect(text).toContain('| `pilot` | pushups | 10 | 9 | 100 % | 90 % | none |');
    expect(text).toContain('`demo`: 1 false start in 0.5 min of labelled idle (baseline 1); '
      + '`pilot`: 2 false starts in 0.5 min of labelled idle (baseline none).');
    expect(text).toContain('more than 2 points below its baseline');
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
