// The derived parts of the newcomer pages: the app's views (docs/app.md), the library's shelves,
// the plan catalogue (docs/routine.md), the replay harness's report (docs/replay.md) and the
// suites' groups (docs/testing.md). Everything is read from the source or computed by the app's
// own modules; the only words typed here are what each view is for, and a view without them
// stops the build.
import { frontmatter } from './ai.mjs';
import { table } from './regions.mjs';

/** What each view of the app is for; a view missing here stops the build. */
export const VIEW_TEXT = {
  '/': 'The overview: the weekly goal, a quick start, this week, the latest records, the active '
    + 'plan and the rank, with the way into everything else',
  '/trenink': 'The training view: the camera (or the demo athlete), the live diagnosis, the '
    + 'biomechanics overlay, and the guided routine',
  '/plany': 'Training plans: a series of days with targets, ticked off from the journal',
  '/knihovna': 'The library: one searchable shelf over exercises, plans, techniques, faults, '
    + 'metrics, grades and ranks',
  '/navody': 'Exercise guides: where the camera goes, what good form looks like, the faults '
    + 'watched for and the thresholds behind them',
  '/historie': 'The history: a calendar and weekly bars of the journal, down to one session; '
    + 'backup export and import, deleting a record',
  '/nastaveni': 'Settings: each exercise\'s sets and lengths, the routine\'s order, the weekly '
    + 'goal, the body mass, sound and appearance',
  '/slovnik': 'The glossary: every technique, fault, metric, grade and rank, with its figure',
};

const cell = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();
const unescape = (s) => s.replace(/\\(.)/g, '$1');
/** A template literal's interpolations shown as an ellipsis: the title of a parameterised test. */
const plain = (s) => unescape(s).replace(/\$\{[^}]*\}/g, '…');

/** A JS string literal's body after an opening quote: escapes kept, closed by the same quote. */
const LITERAL = String.raw`(['"\x60])((?:\\.|(?!\1)[^\\])*)\1`;

/** The titles of the describe() groups of a test file that open a line, in order. A
 *  `describe(` inside a string (a test of this very parser) is not a group, and neither is one
 *  repeated per parameter (`at ${w.name}`): it names no part of the suite. */
export const testGroups = (text) => [...text.matchAll(
  new RegExp(String.raw`^[ \t]*(?:test\.)?describe\(\s*${LITERAL}`, 'gm'),
)].map((m) => m[2]).filter((t) => !t.includes('${')).map(unescape);

/** The titles of the test() calls that open a line, for a file without groups. */
export const testTitles = (text) => [...text.matchAll(
  new RegExp(String.raw`^[ \t]*(?:test|it)(?:\.(?:only|skip|fixme|slow))?\(\s*${LITERAL}`, 'gm'),
)].map((m) => plain(m[2]));

/** The cell of a suite: its groups, or else its test titles folded away. No count is written. */
export function suiteCell(text) {
  const groups = testGroups(text);
  if (groups.length) return groups.map(cell).join(' · ');
  const titles = testTitles(text);
  if (!titles.length) return '—';
  return `<details><summary>its tests</summary>${titles.map(cell).join(' · ')}</details>`;
}

/** The views of the app, read from `NAV` and `VIEWS` of src/main.ts, each with its module. */
export function appViews(main) {
  const imports = Object.fromEntries([...main.matchAll(
    /^import \{([^}]+)\} from '\.\/([^']+)';/gm,
  )].flatMap((m) => m[1].split(',').map((n) => [n.trim(), `src/${m[2]}.ts`])));
  const views = /const VIEWS\b[^\n]*= \{\n([\s\S]*?)\n\};/.exec(main)?.[1] ?? '';
  const nav = [...main.matchAll(
    /\{ path: '([^']+)', label: '([^']+)', icon: '[^']*', tab: (true|false) \}/g,
  )];
  if (!nav.length) throw new Error('src/main.ts: no NAV entries found');
  return nav.map(([, path, label, tab]) => {
    const at = views.indexOf(`'${path}':`);
    if (at < 0) throw new Error(`src/main.ts: ${path} is in NAV but not in VIEWS`);
    const next = views.slice(at + 1).search(/\n {2}'\//);
    const body = views.slice(at, next < 0 ? undefined : at + 1 + next);
    const lazy = /import\('\.\/([^']+)'\)/.exec(body);
    const name = /\b(render\w+)\b/.exec(body)?.[1];
    const module = lazy ? `src/${lazy[1]}.ts` : imports[name];
    if (!module) throw new Error(`src/main.ts: no module found for ${path}`);
    return { path, label, tab: tab === 'true', module, lazy: Boolean(lazy) };
  });
}

/** The table of the app's views, each linked to the live page and to its module. */
export function viewsRegion(views, site, b = '../') {
  return table(['View', 'Address', 'What it is for', 'Module', 'Phone'], views.map((v) => {
    if (!VIEW_TEXT[v.path]) {
      throw new Error(`describe the view ${v.path} in VIEW_TEXT (scripts/readme/pages.mjs)`);
    }
    return [
      `**${v.label}**`,
      `[\`#${v.path}\`](${site}app/#${v.path})`,
      VIEW_TEXT[v.path],
      `[\`${v.module.replace(/^src\//, '')}\`](${b}${v.module})`
        + (v.lazy ? ' (loaded when opened)' : ''),
      v.tab ? 'bottom bar' : 'drawer',
    ];
  }));
}

/** Where each shelf of the library takes its items from. */
const SHELF_SOURCE = {
  exercise: 'src/guides/catalogue.ts',
  plan: 'src/workout/plans.json',
};

/** The library's shelves: what each holds and the file it is read from. */
export function libraryRegion(library, kindName, b = '../') {
  const kinds = Object.keys(kindName);
  return table(['Shelf', 'Kind', 'Items', 'Read from'], kinds.map((k) => {
    const source = SHELF_SOURCE[k] ?? 'src/analysis/glossary.ts';
    return [
      `**${kindName[k]}**`,
      `\`${k}\``,
      String(library.filter((x) => x.kind === k).length),
      `[\`${source}\`](${b}${source})`,
    ];
  }));
}

const minutes = (s) => `${Math.round((s / 60) * 10) / 10} min`;

/** The plan catalogue: each plan's level, length, camera, and its first and last day. */
export function plansRegion(plans, dayTotals, planCamera) {
  const day = (p, i) => {
    const t = dayTotals(p, i);
    return `${minutes(t.workS)} work, ${minutes(t.restS)} rest${t.reps ? `, ${t.reps} reps` : ''}`;
  };
  return table(['Plan', 'Level', 'Days', 'Camera', 'First day', 'Last day'], plans.map((p) => [
    `**${cell(p.name)}** (\`${p.id}\`)`,
    `\`${p.level}\``,
    String(p.days.length),
    planCamera(p) === 'desk' ? 'upper body, at a desk' : 'whole body, in a room',
    day(p, 0),
    day(p, p.days.length - 1),
  ]));
}

const pct = (x) => `${Math.round(x * 1000) / 10} %`;

/** The replay of every committed trace against its baseline. */
export function replayRegion({ reports, baseline, slack }) {
  const rows = reports.flatMap((r) => Object.entries(r.byExercise).map(([ex, s]) => [
    `\`${r.trace}\``,
    ex,
    String(s.labelled),
    String(s.counted),
    pct(s.precision),
    pct(s.recall),
    baseline[r.trace] ? pct(baseline[r.trace].recall[ex]) : 'none',
  ]));
  const starts = reports.map((r) => `\`${r.trace}\`: ${r.falseStarts} false start`
    + `${r.falseStarts === 1 ? '' : 's'} in ${r.negativeMinutes} min of labelled idle `
    + `(baseline ${baseline[r.trace]?.falseStarts ?? 'none'})`).join('; ');
  return [
    table(['Trace', 'Exercise', 'Labelled', 'Counted', 'Precision', 'Recall', 'Baseline recall'],
      rows),
    '',
    `${starts}. A replay fails when recall falls more than ${Math.round(slack * 1000) / 10} `
      + 'points below its baseline or false starts rise above it.',
  ].join('\n');
}

/** Number words a record would use to type a count. "one" is left out: "one record" is a design,
 *  not a count. */
const NUMBER_WORDS = 'two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|thirty|'
  + 'forty|fifty|hundred|thousand';

/** The counts typed into a record's prose: standalone numbers and number words. Inline code,
 *  combination names such as 1-2-3 and identifiers such as wasm32 are not counts. */
export function typedCounts(prose) {
  const text = prose.replace(/`[^`]*`/g, '');
  const digits = [...text.matchAll(/(?<![\w.-])\d+(?:[.,]\d+)?(?![\w-]|\.\d)/g)].map((m) => m[0]);
  const words = [...text.matchAll(new RegExp(`\\b(?:${NUMBER_WORDS})\\b`, 'gi'))]
    .map((m) => m[0]);
  return [...digits, ...words];
}

/** A product feature's counted claims: a count belongs on a page the generator derives. */
export function featureCounts(path, text) {
  const fm = frontmatter(text);
  const body = text.replace(/^---\n[\s\S]*?\n---\n?/, '');
  const prose = [fm.title, fm.short_title, fm.headline, fm.summary, body].join('\n');
  return typedCounts(prose).map((c) => `${path} types the count "${c}"`);
}

/** Where the camera goes for each exercise, from the guides the app shows. */
export function cameraRegion(guides, names, site) {
  return table(['Exercise', 'In the picture', 'Facing the camera', 'Guide'],
    Object.entries(guides).map(([ex, g]) => [
      names[ex] ?? ex,
      g.camera.body === 'full' ? 'the whole body' : 'the upper body is enough',
      g.camera.facing === 'side' ? 'side-on' : 'front-on',
      `[\`#/navody?ex=${ex}\`](${site}app/#/navody?ex=${ex})`,
    ]));
}

/** When a technique score is withheld, from the signal constants of src/analysis/quality.ts. */
export function signalRegion(q) {
  return `Below \`SCORE_MIN_FPS\` (${q.SCORE_MIN_FPS} poses a second), or above `
    + `\`SCORE_MAX_LATENCY\` (${q.SCORE_MAX_LATENCY} ms at the 95th percentile of pose latency), `
    + `judged over the last \`SIGNAL_FRAMES\` (${q.SIGNAL_FRAMES}) frames once `
    + `\`SIGNAL_WARMUP\` (${q.SIGNAL_WARMUP}) have arrived, a punch counts and gets no score.`;
}
