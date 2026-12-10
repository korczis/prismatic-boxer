// The derived parts of the newcomer pages: the app's views (docs/app.md), the library's shelves,
// the plan catalogue (docs/routine.md), the replay harness's report (docs/replay.md) and the
// suites' groups (docs/testing.md). Everything is read from the source or computed by the app's
// own modules; the only words typed here are what each view is for, and a view without them
// stops the build.
import { readFileSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { frontmatter } from './ai.mjs';
import { table } from './regions.mjs';

/** What each view of the app is for; a view missing here stops the build. */
export const VIEW_TEXT = {
  '/': 'The overview: the weekly goal, a quick start, this week, the latest records, the active '
    + 'plan and the rank, with the way into everything else',
  '/trenink': 'The training view: the camera (or the demo athlete), the live diagnosis, the '
    + 'biomechanics overlay, and the guided routine',
  '/plany': 'Training plans: a series of days with targets, ticked off from the journal',
  '/po-porodu': 'After birth: a calm programme of breathing, pelvic floor, mobility, callanetics, '
    + 'yoga and pilates, behind a one-time confirmation of a clinician\'s clearance; it times '
    + 'what the camera cannot count ([postpartum](postpartum.md))',
  '/analyza': 'Analyses of the journal: trends per exercise, punch mix, grades, faults with their '
    + 'fixes, weekly load, personal bests, biomechanics and inferred insights, each drilling to '
    + 'its trainings ([analyses](analyses.md))',
  '/akademie': 'The academy: a course per exercise and technique kind, every lesson with its '
    + 'steps (read, watch the demo athlete, try it on camera), ordered from punches to '
    + 'combinations, done from the journal or ticked on the device',
  '/knihovna': 'The library: one searchable shelf over every page the app has (exercises, '
    + 'techniques, faults, metrics, thresholds, plans, terms), each card leading to its page',
  '/navody': 'Exercise guides: where the camera goes, what good form looks like, the faults '
    + 'watched for and the thresholds behind them',
  '/historie': 'The history: a calendar and weekly bars of the journal, down to one session; '
    + 'backup export and import, deleting a record',
  '/nastaveni': 'Settings: each exercise\'s sets and lengths, the routine\'s order, the weekly '
    + 'goal, the body mass, sound and appearance',
  '/zmeny': 'The changes: every release of CHANGELOG.md as a timeline, filtered by kind, '
    + 'area, version and words in the address, each issue and pull request linked',
  '/api': 'The API and MCP: every resource of the static API with its files in both languages, '
    + 'the features it serves and a button that fetches it from the site, the OpenAPI document, '
    + 'and the MCP server over the same documents with its tools; `#/zmeny?api` leads here '
    + '([API](api.md), [MCP](mcp.md))',
  '/slovnik': 'The glossary: every entry by group, with its figure, its signal and its limits',
  '/galerie': 'The 3D gallery: every technique as a transparent skeleton that plays by itself, '
    + 'each card a link into the laboratory, and how to embed it',
  '/laborator': 'The 3D laboratory: one skeleton with every control and layer, a live chart '
    + 'that seeks it, the values of the shown layers, the demo athlete live, and the skeleton in '
    + 'VR where the browser has WebXR ([VR and AR](embedding.md#vr-and-ar))',
  '/ar': 'AR pads: targets placed from the shoulders, hit only by a recognised punch, scored '
    + 'live with charts per pad and saved as one training; WebXR where the browser offers it',
  '/k': 'The index of the entity pages: every row of every table (exercise, technique, fault, '
    + 'metric, threshold, term, plan, session) has its own page under it, linked both ways',
  '/analyzator': 'The analyser laboratory: each exercise replayed through its real analyser and '
    + 'overlay, every threshold a slider that recounts the run, the tuning kept in the address',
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

/** The files the app's views are read from: the route table, then the views it maps to. */
export const ROUTE_FILES = ['src/ui/routes.ts', 'src/ui/places.ts'];

/** The Czech text of every route message (content/i18n/routes.json, ADR 0014), by full key. */
export function routeMessages(root = join(dirname(fileURLToPath(import.meta.url)), '../..')) {
  const file = JSON.parse(readFileSync(join(root, 'content/i18n/routes.json'), 'utf8'));
  return Object.fromEntries(Object.entries(file.messages).map(([k, e]) => [`routes.${k}`, e.cs]));
}

/**
 * The views of the app, read from the route table's entries (`path`, `label`, `tab`) and from
 * `VIEWS`, each with its module; `dir` is the folder the sources' relative imports start from
 * (src/ui for ROUTE_FILES). A label is a literal or a catalogue key (`t('routes.x.label')`),
 * named here in Czech, as the app's own addresses are.
 */
export function appViews(main, dir = 'src', labels = {}, messages = routeMessages()) {
  const imports = Object.fromEntries([...main.matchAll(
    /^import \{([^}]+)\} from '\.\/([^']+)';/gm,
  )].flatMap((m) => m[1].split(',').map((n) => [n.trim(), `${dir}/${m[2]}.ts`])));
  const views = /const VIEWS\b[^\n]*= \{\n([\s\S]*?)\n\};/.exec(main)?.[1] ?? '';
  const nav = [...main.matchAll(new RegExp("\\bpath: '([^']+)', label: (?:'([^']+)'|([^,]+?)), "
    + "icon: '[^']*', tab: (true|false)\\b(?:, group: (\\w+))?", 'g'))];
  if (!nav.length) throw new Error('the route table: no NAV entries found');
  // A label is a literal, a catalogue key (`t('routes.x.label')`, named here in Czech, as the
  // app's own addresses are) or computed from data, which `labels`, the real table's, names.
  return nav.map(([, path, literal, computed, tab, group]) => {
    const key = /^t\('([\w.-]+)'\)$/.exec(computed?.trim() ?? '')?.[1];
    const label = literal ?? labels[path] ?? (key ? messages[key] : computed.trim());
    if (!label) throw new Error(`the route table: ${path} names ${key}, which the catalogue lacks`);
    const at = views.indexOf(`'${path}':`);
    if (at < 0) throw new Error(`the route table: ${path} is in NAV but not in VIEWS`);
    // The next key may be computed (`[ENTITY_ROOT]:`); its module is not this view's.
    const next = views.slice(at + 1).search(/\n {2}(?:'\/|\[)/);
    const body = views.slice(at, next < 0 ? undefined : at + 1 + next);
    const lazy = /import\('(\.\.?\/[^']+)'\)/.exec(body);
    const name = /\b(render\w+)\b/.exec(body)?.[1];
    const module = lazy ? `${posix.join(dir, lazy[1])}.ts` : imports[name];
    if (!module) throw new Error(`the route table: no module found for ${path}`);
    const view = { path, label, tab: tab === 'true', module, lazy: Boolean(lazy) };
    // `group: null` keeps a route out of the menu.
    return group === 'null' ? { ...view, menu: false } : view;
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
      v.tab ? 'bottom bar' : v.menu === false ? 'from the library' : 'sheet Víc',
    ];
  }));
}

/** The library's shelves: what each holds and the file it is read from. Each shelf is a kind
 *  of entity page, so its source is the kind's own table (`source` in src/entities/). */
export function libraryRegion(library, kindName, world, b = '../') {
  return table(['Shelf', 'Kind', 'Items', 'Read from'], Object.keys(kindName).map((k) => {
    const source = world.kind(k).source;
    return [
      `**${kindName[k]}**`,
      `[\`${k}\`](entities.md)`,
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
    return `${minutes(t.workS)} work, ${minutes(t.restS)} rest${t.reps
      ? `, ${t.reps} push-ups` : ''}${t.squats ? `, ${t.squats} squats` : ''}`;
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

const pct = (x) => (x === null || x === undefined ? '—' : `${Math.round(x * 1000) / 10} %`);
/** A [low, high] interval as `51 – 100 %`; `—` when it is undefined (nothing labelled). */
const interval = (i) => (i ? `${Math.round(i[0] * 1000) / 10} – ${pct(i[1])}` : '—');

/** The replay of every committed trace against its baseline. */
export function replayRegion({ reports, baseline, slack }) {
  const rows = reports.flatMap((r) => Object.entries(r.byExercise).map(([ex, s]) => [
    `\`${r.trace}\``,
    ex,
    String(s.labelled),
    String(s.counted),
    pct(s.precision),
    pct(s.recall),
    interval(s.recallInterval),
    pct(s.f1),
    baseline[r.trace] ? pct(baseline[r.trace].recall[ex]) : 'none',
  ]));
  const starts = reports.map((r) => `\`${r.trace}\`: ${r.falseStarts} false start`
    + `${r.falseStarts === 1 ? '' : 's'} in ${r.negativeMinutes} min of labelled idle `
    + `(${r.falseStartsPerNegativeMinute === null ? 'rate n/a' : `${r.falseStartsPerNegativeMinute}`
      + ' false-start session(s) per negative minute'}; `
    + `baseline ${baseline[r.trace]?.falseStarts ?? 'none'})`).join('; ');
  return [
    table(['Trace', 'Exercise', 'Labelled', 'Counted', 'Precision', 'Recall',
      'Recall 95 % CI', 'F1', 'Baseline recall'],
      rows),
    '',
    `${starts}. A replay fails when recall falls more than ${Math.round(slack * 1000) / 10} `
      + 'points below its baseline or false starts rise above it.',
  ].join('\n');
}

/** The demo athlete's recording as the landing page replays it: counts only, each with its n. */
export function demoReplayRegion(view) {
  const counts = view.rows.map((r) => `${r.counted} of ${r.labelled} \`${r.exercise}\``).join(', ');
  return `The demo athlete's recording, read as the app reads a steady camera (with its filter): ${
    counts}; false starts: ${view.falseStarts}. It is synthetic, so it says nothing about people. `
    + 'The landing page replays the same recording.';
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

/** Frame rate and noise (cm, white) of each column of the lens table. */
export const LENS_COLUMNS = [[15, 0], [30, 0], [15, 1], [30, 1], [30, 2]];

/** Punches with the filter alone and as the app reads them (src/replay/lens.ts), one row per
 *  kind of motion: what was recognised, and the punches a minute that nobody threw. */
export function lensRegion({ LENS_ROWS, lensScore, lensSum, noisy }, columns = LENS_COLUMNS) {
  const percent = (n, of) => `${Math.round((100 * n) / of)} %`;
  const perMinute = (s) => Math.round((60 * s.falsePunches) / s.seconds);
  const cell = (row, fps, cm) => {
    const [before, app] = ['filtered', 'app'].map((path) => lensSum(row.motions.map((motion) =>
      lensScore(row, motion, fps, noisy({ cm, lasts: 0 }, 1), path))));
    const of = app.punches ? ['read', 'punches'] : ['readMoves', 'moves'];
    const read = app[of[1]]
      ? `${percent(before[of[0]], before[of[1]])} → ${percent(app[of[0]], app[of[1]])}, ` : '';
    return `${read}false ${perMinute(before)} → ${perMinute(app)}`;
  };
  return table(['Motion', ...columns.map(([fps, cm]) => `${fps} fps, ${cm} cm`)],
    LENS_ROWS.map((row) => [row.name, ...columns.map(([fps, cm]) => cell(row, fps, cm))]));
}

/** Frame rate and jitter (cm peak to peak) of each column of the jitter table. */
export const JITTER_COLUMNS = [
  [30, 4], [60, 4], [15, 6], [30, 6], [60, 6], [15, 10], [30, 10], [60, 10],
];

/** The punches a minute that nobody threw under the laboratory's jitter (src/landing/lab.ts), the
 *  filter alone and as the app reads; only the rows that have any. */
export function jitterRegion({ LENS_ROWS, lensScore, lensSum }, shake, columns = JITTER_COLUMNS) {
  const rate = (row, fps, cm, path) => {
    const s = lensSum(row.motions.map((motion) =>
      lensScore(row, motion, fps, (f) => shake(f, f.t, cm), path)));
    return Math.round((60 * s.falsePunches) / s.seconds);
  };
  const rows = LENS_ROWS.map((row) => [row.name, columns.map(([fps, cm]) =>
    ['filtered', 'app'].map((path) => rate(row, fps, cm, path)))]);
  return table(['False punches a minute', ...columns.map(([fps, cm]) => `${fps} fps, ${cm} cm`)],
    rows.filter(([, rates]) => rates.flat().some((n) => n > 0))
      .map(([name, rates]) => [name, ...rates.map(([before, app]) => `${before} → ${app}`)]));
}

/** The share of punches read as the technique they are, under the same jitter, the filter alone
 *  and as the app reads; only the rows with a punch. */
export function namedRegion({ LENS_ROWS, lensScore, lensSum }, shake,
  columns = [[30, 0], [30, 4], [30, 10]]) {
  const cell = (row, fps, cm) => ['filtered', 'app'].map((path) => {
    const s = lensSum(row.motions.map((motion) =>
      lensScore(row, motion, fps, (f) => shake(f, f.t, cm), path)));
    return s.punches ? `${Math.round((100 * s.named) / s.punches)} %` : '';
  }).join(' → ');
  const heads = columns.map(([fps, cm]) => `${fps} fps, ${cm} cm`);
  return table(['Read as the right technique', ...heads],
    LENS_ROWS.map((row) => [row.name, ...columns.map(([fps, cm]) => cell(row, fps, cm))])
      .filter(([, first]) => first.includes('%')));
}

/** One journal record as the browser stores it, from the control routine run by the engine. */
export function recordRegion(record, hash) {
  return ['```json', JSON.stringify({ ...record, hash }, null, 2), '```'].join('\n');
}

/** The pose model's source and pin, read from scripts/assets.mjs (which runs on import). */
export function assetsRegion(text) {
  const url = /export const MODEL_URL = ((?:'[^']*'\s*\+?\s*)+);/.exec(text);
  const sha = /export const MODEL_SHA256 = '([0-9a-f]{64})';/.exec(text);
  if (!url || !sha) throw new Error('scripts/assets.mjs: MODEL_URL or MODEL_SHA256 not found');
  const href = [...url[1].matchAll(/'([^']*)'/g)].map((m) => m[1]).join('');
  const name = href.split('/').pop();
  return `The pose model is \`${name}\`. The build downloads it from <${href}> and refuses it `
    + `unless its SHA-256 is \`${sha[1]}\`; the site then serves it as \`models/${name}\`, `
    + 'and the browser loads it from there, together with the MediaPipe WebAssembly runtime '
    + 'copied from the pinned `@mediapipe/tasks-vision` package.';
}

/** The first sentence of a file's leading `//` comment (after a shebang). */
export function headerSentence(text) {
  const lines = text.split('\n');
  const start = lines[0]?.startsWith('#!') ? 1 : 0;
  const comment = [];
  for (const l of lines.slice(start)) {
    if (!l.startsWith('//')) break;
    comment.push(l.replace(/^\/\/\s?/, ''));
  }
  const body = comment.join(' ').replace(/\s+/g, ' ').trim();
  // A header that opens with a question answers it in the next sentence.
  return /^.*?[.!](?=\s|$)|^.*?\?\s.*?[.!](?=\s|$)/.exec(body)?.[0] ?? body;
}

/** Every gate under scripts/gates/, what it holds, and whether `yarn gates` runs it. */
export function gatesRegion(gates, runText, b = '../') {
  const inRun = new Set([...runText.matchAll(/from '\.\/([\w-]+)\.mjs'/g)].map((m) => m[1]));
  return table(['Gate', 'What it holds', 'Runs in'], gates.map((g) => [
    `[\`${g.name}.mjs\`](${b}scripts/gates/${g.name}.mjs)`,
    cell(headerSentence(g.text)),
    inRun.has(g.name) ? '`yarn gates`, CI' : 'on its own (`node scripts/gates/'
      + `${g.name}.mjs\`)`,
  ]));
}

/** The browser projects of playwright.config.ts: viewport, touch, which specs, workers. */
export function projectsRegion(config) {
  const blocks = config.split(/\{\s*\n\s*name: '/).slice(1);
  if (!blocks.length) throw new Error('playwright.config.ts: no projects found');
  const specs = (blk) => {
    if (/testMatch: \/prod/.test(blk)) return 'only `prod.spec.ts`, against `BASE_URL`';
    if (/testMatch: pose/.test(blk)) return 'only the specs that run the pose model on a video';
    if (/testIgnore:/.test(blk)) return 'every spec but `prod.spec.ts` and the pose specs';
    return 'every spec';
  };
  return table(['Project', 'Viewport', 'Touch', 'Runs', 'Workers'], blocks.map((blk) => {
    const name = /^([\w-]+)'/.exec(blk)[1];
    const vp = /viewport: \{ width: (\d+), height: (\d+) \}/.exec(blk);
    const workers = /workers: (\d+)/.exec(blk);
    return [
      `**${name}**`,
      vp ? `${vp[1]} × ${vp[2]}` : '—',
      /hasTouch: true/.test(blk) ? 'yes' : 'no',
      specs(blk),
      workers ? workers[1] : 'parallel',
    ];
  }));
}

/** The glossary's index: each group with its entries, linked, and how many are experimental. */
export function glossaryIndex(glossary, groupEn) {
  return table(['Group', 'In the app', 'Entries', 'Experimental'],
    Object.entries(glossary.GROUP_NAME).map(([g, name]) => {
      const entries = glossary.GLOSSARY.filter((e) => e.group === g);
      return [
        groupEn[g] ?? (() => {
          throw new Error(`name the glossary group ${g} in GROUP_EN (scripts/readme/pages.mjs)`);
        })(),
        `**${name}**`,
        entries.map((e) => `[${cell(e.name)}](#${e.id})`).join(' · '),
        String(entries.filter((e) => e.reliability === 'experimental').length),
      ];
    }));
}

/** English names of the glossary's groups; the Czech ones come from GROUP_NAME. */
export const GROUP_EN = {
  technique: 'Techniques', fault: 'Faults', metric: 'Score and its parts', grade: 'Grades',
  rank: 'Ranks', term: 'Words of training and measuring',
};
