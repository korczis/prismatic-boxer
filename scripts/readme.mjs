#!/usr/bin/env node
// Builds the README, the docs under docs/ and their figures from the repository itself.
//
//   node scripts/readme.mjs                 write docs/img/*.svg and every derived region
//   node scripts/readme.mjs --with-raster   also render the p5.js and Chart.js PNGs (Chromium)
//   node scripts/readme.mjs --check         exit 1 when any SVG or region is not what it would
//                                           write; the PNGs only have to exist
//
// Every figure runs the app's own code: the TypeScript modules are loaded through Vite's SSR
// loader (scripts/readme/load.mjs), the demo athlete's poses go through the real analysers, the
// control routine through the real engine, the module graph is parsed from src/ and laid out by
// Cytoscape, the body map is drawn by D3 from the joints the analysers' source reads, the charts
// are ECharts rendered to SVG on the server, and the .ai tables are read from .ai/ and
// .github/workflows/. The p5.js and Chart.js figures are rasters, which differ by a few pixels
// between platforms, so they are kept out of the byte comparison (scripts/readme/raster.mjs).
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  adrs, knowledgeNotes, ownerDecisions, policySummary, productFeatures, rules, workflows,
} from './readme/ai.mjs';
import {
  accuracyRegion, agreementRegion, budgetsRegion, limitsRegion,
} from './readme/accuracy.mjs';
import { biomechRegions, punchSeries, punchSvg, repSeries, repSvg } from './readme/biomech.mjs';
import { bodyMapSvg, helperJoints, jointLabel, jointsRead } from './readme/bodymap.mjs';
import {
  accountingOption, circlesOption, kernelOption, pushupsOption, renderSvg, shadowboxOption,
} from './readme/charts.mjs';
import {
  abi, accounting, circleSeries, coachSummary, corpus, earlyStop, featureLayout, kernelMeasure,
  loadModules, NAMES, networkLayers, programPhases, pushupSeries, shadowSeries, trail,
} from './readme/data.mjs';
import { endpointsRegion, loadApi, toolsRegion } from './readme/api.mjs';
import { traceFiles } from './replay.mjs';
import { LOCALES } from '../src/i18n/scheme.mjs';
import { entitiesRegion } from './readme/entities.mjs';
import { existenceRegion, existenceSummary } from './readme/existence.mjs';
import { glossaryRegion, techniqueFigures } from './readme/glossary.mjs';
import { docRegions, entryPlates, readmeRegion } from './readme/plates.mjs';
import { daysRegion, movesRegion, themesRegion } from './readme/postpartum.mjs';
import { graphSvg, groupOf, importGraph, sourceFiles } from './readme/graph.mjs';
import { loadContent, usedBy } from './content.mjs';
import { contentRegions, scriptsRegion } from './readme/content.mjs';
import { ensureKernel } from './wasm.mjs';
import { constantSources, guideFigures } from './readme/guides.mjs';
import { cards, FIGURES, figPath, illustrations } from './readme/illustrations.mjs';
import { checkLinks } from './readme/links.mjs';
import { openLoader } from './readme/load.mjs';
import {
  appViews, assetsRegion, cameraRegion, featureCounts, gatesRegion, glossaryIndex, GROUP_EN,
  ROUTE_FILES,
  libraryRegion, plansRegion,
  demoReplayRegion, jitterRegion, lensRegion, namedRegion, projectsRegion,
  recordRegion,
  replayRegion, signalRegion,
  suiteCell, testGroups, viewsRegion,
} from './readme/pages.mjs';
import { renderChartJs, renderMotions, renderSvgs } from './readme/raster.mjs';
import {
  decisionsRegion, ecosystemRegion, featuresRegion, knowledgeRegion,
} from './readme/records.mjs';
import { replaceRegions, table } from './readme/regions.mjs';
import { fitter, project } from './readme/skeleton.mjs';
import { stackTable } from './readme/stack.mjs';
import { humansTxt, robotsTxt, sitemapXml } from './readme/site.mjs';
import {
  loadModules as loadShareModules, render as renderShare, routesIn as shareRoutesIn,
} from './share.mjs';
import { examplePath, examples, shareRegion, sitemapEntries } from './share/site.mjs';
import { r } from './readme/svg.mjs';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const IMG = 'docs/img';
/** What each folder under src/ owns; a folder missing here stops the build. */
export const FOLDERS = {
  academy: 'The academy\'s curriculum: a course per kind the app recognises, lessons ordered '
    + 'by what they are made of, done from the journal or a tick kept on the device',
  ambient: 'The living background of every page: a lazy p5 field stirred by the athlete, in '
    + 'the hue of the page\'s kind, within a contrast budget',
  api: 'The static API and the MCP server (ADR 0015): the contract of every resource, the '
    + 'documents derived from the registries, the OpenAPI document, the tools and the JSON-RPC '
    + 'server over stdio',
  ar: 'AR pads: targets placed from the body, the hit judge, the sparring demo, WebXR',
  analysis: 'Geometry, the analysers, boxing techniques and grading, and the coach that '
    + 'recognises the exercise',
  analyser: 'The analyser laboratory: each exercise replayed through its tuned analyser and '
    + 'overlay, the knobs, the run and its chart',
  content: 'The definitions of content/ in the app: thresholds and exercise interfaces, one '
    + 'file each, imported by a module derived from the tree (ADR 0012)',
  biomech: 'The metric table and what it drives: overlay, live charts, panels, hints',
  changelog: 'CHANGELOG.md as data: every release and change, read at build time for the '
    + 'changes page and the version badge',
  demo: 'The kinematic athlete that drives the demo and the tests',
  entities: 'The entity pages: every row of every table (exercise, technique, fault, metric, '
    + 'plan, term, session ...) as derived page data, and the relation graph between them',
  device: 'Sound cues, wake lock, full screen',
  guides: 'In-app guides: camera, form, faults, overlay tips; every number from the code',
  i18n: 'Texts in both languages of the site, cs and en: the LocalizedText pair and the page\'s '
    + 'language',
  postpartum: 'The Po porodu programme: its days, moves and every text as data, what is timed '
    + 'and what is counted, and the one-time confirmation of a clinician\'s clearance',
  privacy: 'The promise that nothing leaves the device, as code: the page policy, MediaPipe\'s usage '
    + 'report refused, the count of requests sent elsewhere, delete-all (roadmap R07)',
  replay: 'Landmark traces and the replay harness that scores the coach against their '
    + 'labels (roadmap R02)',
  kernel: 'The pose kernel: One Euro filter, joint angles and biomechanics, Rust→WASM with a '
    + 'TypeScript twin',
  i18n: 'The bilingual site (ADR 0014): the URL scheme, t() over the catalogue of '
    + 'content/i18n, the page\'s language for Intl and speech, the switcher, the root entry '
    + 'redirect, and the '
    + 'build plugin that makes the en/ mirrors',
  landing: 'The landing page: story, live hero athlete, vital-sign charts',
  pwa: 'The installable, offline app: the service worker, its build-derived precache list and '
    + 'the build plugin that writes sw.js',
  store: 'The journal: idempotent records, weekly goal, settings, routines',
  theme: 'The themes as data (dark, light, Růžová): colour families, chart tokens, the '
    + 'skeleton\'s accent, and the head script that applies one before the first paint',
  ui: 'The app\'s views on Flowbite Pro: overview, training, plans, library, guides, glossary, '
    + 'history, settings, the analyser laboratory',
  vision: 'Landmark types, the camera with the pose model, the demo source, drawing, framing',
  viz3d: 'The 3D skeleton (three.js): <boxer-skeleton>, the embed page, the 3D gallery and '
    + 'laboratory, one shared WebGL renderer',
  workout: 'Routine programme, phase runner, draft restore, accounting, training plans',
};

/** What each storage key holds; a key missing here stops the build. */
export const KEYS = {
  JOURNAL_KEY: 'The journal: records, weekly goal, settings and routines',
  HUD_KEY: 'The overlay switch, the open panel and the body mass, if the person set one',
  DRAFT_KEY: 'The training in progress, so a reload resumes it',
  META_KEY: 'The training view of a draft (mode, exercise, camera or demo), so it reopens as '
    + 'it was',
  SOUND_KEY: 'Sound on or off, and spoken corrections on or off',
  THEME_KEY: 'The theme (dark, light, Růžová or the system\'s), once the person chose one or '
    + 'opened a link that names one (the link\'s parameter is then taken out of the address); '
    + 'delete-all removes it with the boxer.* keys',
  ACADEMY_KEY: 'The academy lessons the person ticked off by hand, as a list of kind/id; a '
    + 'lesson the journal already holds needs no tick',
  POSTPARTUM_KEY: 'That the person confirmed a doctor or physiotherapist cleared her for the Po '
    + 'porodu programme: the word "cleared" and nothing else, no date',
  translationKey: 'An empty p5.js translation table, stored so that p5 does not fetch one from '
    + 'another origin (the landing\'s hero and the living background)',
  AMBIENT_KEY: 'The living background: on or off, and its intensity',
  LANG_KEY: 'The language chosen with the switcher (cs or en); the site\'s bare root address '
    + 'follows it (ADR 0014)',
  FOLDED_KEY: 'The sidebar\'s subgroups the person folded (their ids, nothing else)',
};

/** Exported numeric constants of the analysers, with the line that defines each. */
/** The files whose exported numbers are the recognition thresholds: the analysers, and the
 *  framing check that runs before them. */
export const isThresholdFile = (path) => path.startsWith('src/analysis/')
  || path === 'src/vision/framing.ts';

export function constantRows(files, modules, thresholds = []) {
  // The thresholds of content/ (ADR 0012) first: one file each, the line of its value.
  const rows = thresholds.map((t) => ({ name: t.name, value: t.value, path: t.path,
    line: t.line, usedBy: t.usedBy ?? [] }));
  for (const f of files.filter((x) => isThresholdFile(x.path))) {
    const mod = modules[f.path];
    f.text.split('\n').forEach((line, i) => {
      const m = /^export const ([A-Z][A-Z_]+) = /.exec(line);
      if (m && typeof mod?.[m[1]] === 'number') {
        rows.push({ name: m[1], value: mod[m[1]], path: f.path, line: i + 1 });
      }
    });
  }
  return rows;
}

/**
 * Every key the app keeps in the browser's storage, with its value and line: constants named
 * *_KEY, functions named *Key that build a key from a template, and string literals written
 * straight to localStorage. A localStorage call whose key none of these names stops the build,
 * so docs/privacy.md cannot miss a key.
 */
export function storageKeys(files) {
  const out = [];
  const add = (row) => {
    if (!out.some((k) => k.value === row.value)) out.push(row);
  };
  for (const f of files) {
    const lines = f.text.split('\n');
    const consts = new Set();
    lines.forEach((line, i) => {
      const c = /^(?:export )?const ([A-Z_]*KEY) = '([^']+)'/.exec(line);
      if (c) {
        consts.add(c[1]);
        add({ name: c[1], value: c[2], path: f.path, line: i + 1 });
      }
      const fn = /^export const (\w+Key) = \([^)]*\)[^=]*=> `([^`]+)`/.exec(line);
      if (fn) {
        consts.add(fn[1]);
        add({ name: fn[1], value: fn[2].replace(/\$\{(\w+)\}/g, '<$1>'), path: f.path,
          line: i + 1 });
      }
    });
    lines.forEach((line, i) => {
      for (const m of line.matchAll(/localStorage\??\.(?:get|set|remove)Item\(\s*([^,)]+)/g)) {
        const arg = m[1].trim();
        const literal = /^'([^']+)'$/.exec(arg);
        if (literal) add({ name: literal[1], value: literal[1], path: f.path, line: i + 1 });
        else if (!consts.has(arg.replace(/\(.*$/, ''))) {
          throw new Error(`${f.path}:${i + 1}: a storage key the docs cannot name (${arg})`);
        }
      }
    });
  }
  return out;
}

/** The describe() titles of a test file, in order (scripts/readme/pages.mjs). */
export const describes = testGroups;

/** The title and first sentence of a Markdown page (its first heading and paragraph). */
export function pageSummary(text) {
  const body = text.replace(/<!--[\s\S]*?-->/g, '');
  const title = /^# (.+)$/m.exec(body)?.[1] ?? '';
  const para = body.split(/\n\s*\n/).map((p) => p.trim())
    .find((p) => p && !p.startsWith('#') && !p.startsWith('<') && !p.startsWith('!'));
  const first = (para ?? '').replace(/\s+/g, ' ').match(/^.*?[.!?](?=\s|$)/)?.[0] ?? '';
  return { title, first };
}

/** The LM name of a landmark index. */
const jointName = (m, i) => Object.keys(m.types.LM).find((k) => m.types.LM[k] === i);

const link = (path, line, base = '') =>
  `[\`${path.replace(/^src\//, '')}:${line}\`](${base}${path}#L${line})`;
const secs = (ms) => `${r(ms / 1000)} s`;

const file = (path, label = path) => `[\`${label}\`](${path})`;

/** How one frame becomes a count, station by station, with every number read from the code.
 *  `b` is the way from the page to the repository root ('' for the README, '../' in docs/). */
export function journeyRegion({ m, kern, analysers }, b = '') {
  // The links of this region start from the page that holds it.
  const file = (path, label = path) => `[\`${label}\`](${b}${path})`;
  const wasmDoc = b ? 'wasm.md' : 'docs/wasm.md';
  const p = m.kernel.DEFAULT_PARAMS;
  const joints = analysers.map((a) => `${a.title} ${a.readNames.length}`).join(', ');
  return [
    `1. **Camera.** ${file('src/vision/camera.ts')} asks the browser for the camera with `
      + '`getUserMedia` and hands each video frame to the pose model. The frame stays in memory; '
      + 'nothing is recorded or uploaded.',
    `2. **Landmarks.** ${file('src/vision/pose.ts')} runs MediaPipe Pose Landmarker in `
      + `WebAssembly (GPU first, CPU as fallback) and returns ${m.types.LANDMARK_COUNT} `
      + 'landmarks twice: in image coordinates and in metres around the hips '
      + `(${file('src/vision/types.ts')}).`,
    `3. **Kernel.** ${file('crates/kernel/src/lib.rs', 'crates/kernel')} (Rust, compiled to `
      + `WebAssembly) runs a One Euro filter over all ${m.kernel.CHANNELS} coordinates `
      + `(\`minCutoff\` ${p.minCutoff} Hz, \`beta\` ${p.beta}, \`dCutoff\` ${p.dCutoff} Hz) and `
      + `measures ${m.kernel.ANGLES.length} joint angles. On a still pose it cuts frame-to-frame `
      + `jitter ${kern.factor}×. Its TypeScript twin ${file('src/kernel/index.ts')} is the `
      + `fallback and the test oracle ([docs/wasm.md](${wasmDoc})). Punches are read from the pose `
      + 'before the filter, which would flatten one thrown at the lens.',
    `4. **Analysers.** ${analysers.length} pure functions, one per exercise, read only the `
      + `landmarks they need (${joints}) and report counts and faults: `
      + analysers.map((a) => file(a.file)).join(', ') + '.',
    `5. **Coach.** ${file('src/analysis/coach.ts')} feeds every frame to every analyser, `
      + `accepts an exercise once its evidence has held for ${r(m.coach.DETECT_HOLD / 1000, 1)} s `
      + `and closes the session after ${r(m.coach.END_IDLE / 1000, 1)} s without it.`,
    `6. **Routine and journal.** ${file('src/workout/runner.ts')} runs a routine phase by `
      + `phase with sound cues (${file('src/device/audio.ts')}); ${file('src/store/journal.ts')} `
      + 'saves one record per training under the run\'s id, so a retry never writes a second.',
  ].join('\n');
}

/** Per exercise: its analyser, the landmarks it reads and the constants that decide. */
export function exercisesRegion({ analysers, constants, m }) {
  return table(['Exercise', 'Analyser', 'Landmarks it reads', 'Thresholds (defined at)'],
    analysers.map((a) => [
      a.title,
      file(a.file, a.file.replace(/^src\/analysis\//, '')),
      a.readNames.map((n) => `${n} (${m.types.LM[n]})`).join(', '),
      constants.filter((c) => c.path === a.file || c.usedBy?.includes(a.exercise)).map((c) =>
        `[\`${c.name}\` ${c.value}](${c.path}#L${c.line})`).join(', ') || '—',
    ]));
}

/**
 * What landed lately (src/landing/news.ts over the releases CHANGELOG.md holds): each release with
 * the features its feat changes name, in the feature's own card words, where it is used, its
 * document and the changes that made it news.
 */
export function newsRegion(entries, translate, site) {
  const word = (id, field) => translate(`showcase.feature.${id}.${field}`, undefined, 'en');
  const releases = [...new Set(entries.map((e) => e.version))];
  return releases.map((v) => {
    const list = entries.filter((e) => e.version === v);
    return [
      `### [v${v}](${site}app/#/zmeny?v=${v}) (${list[0].date})`,
      '',
      ...list.map((e) => `- **${word(e.id, 'title')}.** ${word(e.id, 'line')} `
        + `Open it: <${site}${e.opens}>.`
        + (e.doc ? ` How it works: [${e.doc}](${e.doc}).` : '')
        + ` Changes: ${e.changes.join('; ')}.`),
    ].join('\n');
  }).join('\n\n');
}

/** The Prismatic family, with the public site and source of each sibling. */
export function familyRegion(family) {
  const byId = Object.fromEntries(family.FAMILY.map((f) => [f.id, f]));
  return [
    table(['Project', 'What it is', 'Live', 'Source'], family.FAMILY.map((f) => [
      `**${f.name}**`, `${f.role.en}. ${f.body.en}`, `[site](${f.url})`, `[code](${f.source})`,
    ])),
    '',
    'What BoxER shares with them, and the file of this repository that holds it:',
    '',
    ...family.SHARED.map((x) => `- **${x.title.en}** (from [${byId[x.from].name}]`
      + `(${byId[x.from].url})). ${x.body.en} ${file(x.path)}`),
  ].join('\n');
}

/** The algoglyph plates that explain BoxER's mechanics, with the app's pages that link each. */
export const algoglyphRegion = (family, world, site) => readmeRegion(family, world, site);

/** The landing page's head as it is rendered: every social and search tag. */
export function headRegion(head) {
  const rows = [];
  for (const m of head.matchAll(/<meta (name|property)="([^"]+)" content="([^"]*)">/g)) {
    rows.push([`\`${m[2]}\``, m[3].replace(/\|/g, '\\|')]);
  }
  for (const m of head.matchAll(/<link rel="([^"]+)" href="([^"]*)"[^>]*>/g)) {
    rows.push([`\`link rel=${m[1]}\``, m[2]]);
  }
  return table(['Tag', 'Content'], rows);
}

/** Every illustrated figure, linked, in both languages. */
export function figuresRegion() {
  return table(['Figure', 'English', 'Czech (landing)'], FIGURES.map((f) => [
    f, `[svg](${figPath(f, 'en')})`, `[svg](${figPath(f, 'cs')})`,
  ]));
}

/** The derived regions of every Markdown page, by path. */
function regionsOf(d, base = (path) => (path === 'README.md' ? '' : '../')) {
  const { acc, flows, ruleList, policy, stop, phases, files, analysisModules, thresholds,
    analysers, groups,
    m, pkg, tests, docsIndex, kern, ffi, synthetic, features, family, story, head, root, adrList,
    news, translate,
    notes, products, owner, views, replays, world, refs, postpartumData, themeData, shared } = d;
  const registers = (b) => ({
    decisions: decisionsRegion(adrList, owner, b),
    features: featuresRegion(products, adrList, b),
    ecosystem: ecosystemRegion(m.ecosystem, root, b),
  });
  const params = m.kernel.DEFAULT_PARAMS;
  const paramText = `\`minCutoff\` ${params.minCutoff} Hz, \`beta\` ${params.beta}, `
    + `\`dCutoff\` ${params.dCutoff} Hz`;
  const accountingRegion = (b) => [
    `**${secs(acc.totals.workMs)} of measured work, ${secs(acc.totals.restMs)} of rest, `
      + `${acc.totals.reps} reps, ${acc.totals.sets} sets, one journal record.**`
      + (acc.totals.workIncomplete
        ? ' Push-up sets are counted, not timed, so the work total is a lower bound.' : ''),
    '',
    table(['Exercise', 'Sets', 'Work', 'Rest between sets', 'Reps'], acc.blocks.map((x) => [
      x.name,
      String(x.sets),
      x.workMs === null ? 'untimed' : secs(x.workMs),
      secs(x.restMs),
      x.reps === null ? '—' : String(x.reps),
    ])),
    '',
    `<sub>Run by [\`scripts/readme/data.mjs\`](${b}scripts/readme/data.mjs) through `
      + `[\`Runner\`](${b}src/workout/runner.ts) with `
      + `[\`DEFAULT_SETTINGS\`](${b}src/workout/types.ts). The unit suite asserts the same `
      + 'numbers, written by hand.</sub>',
  ].join('\n');
  const ciRegion = (b) => flows.map((w) => [
    `**[${w.name}](${b}${w.path})**`,
    '',
    table(['Job', 'Needs', 'Steps'], w.jobs.map((j) => [
      j.name,
      j.needs.length ? j.needs.map((n) => `\`${n}\``).join(', ') : '—',
      j.steps.length ? j.steps.join(' → ') : '(the reusable workflow above)',
    ])),
  ].join('\n')).join('\n\n');
  const bySource = Object.entries(ruleList.reduce((a, x) => {
    a[x.source] = (a[x.source] ?? 0) + 1;
    return a;
  }, {}));
  const finish = policy.finishRequires.map((x) => `\`${x}\``).join(', ');
  const kit = policy.kit ? `\`${policy.kit}\`` : '(none)';
  const pages = {
    'README.md': {
      journey: journeyRegion(d),
      exercises: exercisesRegion(d),
      'demo-replay': demoReplayRegion(replays.demo),
      news: newsRegion(news, translate, story.SITE_URL),
      family: familyRegion(family),
      algoglyph: algoglyphRegion(family, world, story.SITE_URL),
      head: headRegion(head),
      share: shareRegion({ ...shared.x, pages: shared.pages }),
      figures: figuresRegion(),
      accounting: accountingRegion(base('README.md')),
      stack: stackTable(pkg),
      ...registers(''),
      docs: docsTable(docsIndex, 'docs/'),
      existence: existenceSummary(root),
      ai: [
        `Default profile \`${policy.profile}\` · UI kit declared ${kit} · visibility `
          + `\`${policy.visibility}\` · ${ruleList.length} rules in force (`
          + `${bySource.map(([k, v]) => `${k}: ${v}`).join(', ')}).`,
        '',
        `A task finishes only when ${finish} hold. Every rule, linked: [docs/ai.md](docs/ai.md).`,
      ].join('\n'),
      kernel: `A One Euro filter over ${m.kernel.CHANNELS} coordinates per frame `
        + `(${m.types.LANDMARK_COUNT} landmarks × xyz × image and world; ${paramText}) and `
        + `${m.kernel.ANGLES.length} joint angles, behind ${ffi.length} C functions. On a still `
        + `pose it cuts frame-to-frame jitter **${kern.factor}×**; a jab's peak reach stays `
        + `${kern.peaks.smooth} against ${kern.peaks.clean} clean.`,
    },
    'docs/biomechanics.md': biomechRegions(m),
    'docs/wasm.md': {
      params: table(['Parameter', 'Value', 'Meaning'], [
        ['`minCutoff`', `${params.minCutoff} Hz`, 'cutoff when still: lower is steadier'],
        ['`beta`', String(params.beta), 'how fast the cutoff rises with speed'],
        ['`dCutoff`', `${params.dCutoff} Hz`, 'cutoff of the speed estimate'],
        ['channels', String(m.kernel.CHANNELS),
          `${m.types.LANDMARK_COUNT} landmarks × xyz × image and world`],
      ]),
      angles: table(['Angle', 'First', 'Vertex', 'Last'], m.kernel.ANGLES.map(([n, a, v, b]) =>
        [`\`${n}\``, `${a}`, `${v}`, `${b}`])),
      abi: table(['Function', 'Arguments', 'Returns', 'Defined at'], ffi.map((f) => [
        `\`${f.name}\``,
        f.args ? `\`${f.args}\`` : '—',
        f.ret ? `\`${f.ret}\`` : '—',
        `[\`lib.rs:${f.line}\`](../crates/kernel/src/lib.rs#L${f.line})`,
      ])),
      measure: `Still pose, ${kern.factor}× less frame-to-frame movement after the filter. A jab: `
        + `peak reach ${kern.peaks.clean} clean, ${kern.peaks.raw} with jitter, `
        + `${kern.peaks.smooth} smoothed, against \`EXTENDED\` ${kern.extended}.`,
      scripts: scriptsRegion(d.measured),
    },
    'docs/content.md': contentRegions(d.tree),
    'docs/recognition.md': {
      constants: table(['Constant', 'Value', 'Defined at'],
        constantRows(files, analysisModules, thresholds).map((c) =>
          [`\`${c.name}\``, `\`${c.value}\``, link(c.path, c.line, '../')])),
      joints: table(['Analyser', 'Landmarks it reads (index)'], analysers.map((a) => [
        `[${a.title}](../${a.file})`,
        a.readNames.map((n) => `${jointLabel(n)} (${m.types.LM[n]})`).join(', '),
      ])),
      lens: lensRegion(m.lens),
      limits: limitsRegion(analysisModules['src/analysis/gate.ts'], NAMES, m.content.shownFrom,
        d.tree.quality),
      budgets: budgetsRegion(d.tree),
      accuracy: accuracyRegion(d.tree, m.content.shownFrom),
      agreement: agreementRegion(d.tree),
      jitter: jitterRegion(m.lens, m.lab.shake),
      named: namedRegion(m.lens, m.lab.shake),
    },
    'docs/ml.md': {
      corpus: table(['Programme', 'Segments', 'Length', 'Frames', 'Rules count today'],
        synthetic.map((p) => [
          `\`${p.name}\``,
          p.segments.map((s) => `${s.motion} ${s.seconds} s`).join(' · '),
          `${p.seconds} s`,
          String(p.frames),
          p.sessions.length
            ? p.sessions.map((x) => `${NAMES[x.exercise]} ${x.count}`).join(' · ')
            : 'nothing',
        ])),
      features: table(['Part', 'Values per frame', 'From'], [
        [
          features.joints.map((i) => jointLabel(jointName(m, i))).join(', '),
          `${features.joints.length} × 3`,
          'the world landmarks the analysers read (`src/analysis/`)',
        ],
        [
          features.angles.map((n) => `\`${n}\``).join(', '),
          String(features.angles.length),
          '`ANGLES` of [`src/kernel/index.ts`](../src/kernel/index.ts)',
        ],
        ['**Width**', `**${features.width}**`, 'per frame, before windowing'],
      ]),
      network: (() => {
        const net = networkLayers(features.width);
        return [
          table(['Layer', 'Shape', 'Parameters'], [
            ...net.layers.map((l) => [`\`${l.name}\``, l.shape, String(l.params)]),
            ['**Total**', `receptive field ${net.field} frames (${r(net.field / 30)} s at 30 Hz)`,
              `**${net.params}** (${r(net.bytes / 1024)} KiB as f32)`],
          ]),
          '',
          'Sized by `networkLayers` in [`scripts/readme/data.mjs`](../scripts/readme/data.mjs) '
            + 'from the feature width above.',
        ].join('\n');
      })(),
    },
    'docs/glossary.md': {
      index: glossaryIndex(m.glossary, GROUP_EN),
      entries: glossaryRegion(m, constantRows(files, analysisModules, thresholds),
        (id) => entryPlates(family, refs.glossaryRef(id))),
    },
    'docs/entities.md': { kinds: entitiesRegion(world) },
    'docs/existence.md': { matrix: existenceRegion(root) },
    'docs/postpartum.md': { days: daysRegion(postpartumData), moves: movesRegion(postpartumData) },
    'docs/themes.md': { themes: themesRegion(themeData) },
    'docs/routine.md': {
      program: table(['#', 'Exercise', 'Phase', 'Length', 'Counts as'], phases.map((p) => [
        String(p.index),
        NAMES[p.exercise],
        [p.kind, p.direction, p.targetReps ? `target ${p.targetReps}` : '']
          .filter(Boolean).join(' · '),
        p.durationS === null ? 'until confirmed' : `${p.durationS} s`,
        !p.measured ? 'nothing (not timed)' : p.kind === 'work' ? 'work' : 'rest',
      ])),
      accounting: accountingRegion('../'),
      'early-stop': `Shadowboxing alone, after its countdown, stopped after one ${stop.roundS} s `
        + 'round, the '
        + `${stop.restS} s rest and ${stop.extraS} s of round two: **${secs(stop.totals.workMs)} `
        + `of work, ${secs(stop.totals.restMs)} of rest**, ${stop.block.sets} `
        + `round${stop.block.sets === 1 ? '' : 's'} started. `
        + 'The rounds never started count nothing.',
      plans: plansRegion(m.plans.PLANS, m.plans.dayTotals, m.plans.planCamera),
    },
    'docs/app.md': {
      views: viewsRegion(views, story.SITE_URL),
      library: libraryRegion(m.library.library(), m.library.kindNames(), world),
      signal: signalRegion(analysisModules['src/analysis/quality.ts']),
    },
    'docs/replay.md': { replay: replayRegion(replays) },
    'docs/getting-started.md': {
      camera: cameraRegion(m.guides.GUIDES, NAMES, story.SITE_URL),
      docs: docsTable(docsIndex, ''),
    },
    'docs/architecture.md': {
      journey: journeyRegion(d, '../'),
      modules: table(['Folder', 'Owns', 'Files'], groups.map((g) => [
        `[\`src/${g}/\`](../src/${g})`,
        FOLDERS[g],
        files.filter((f) => groupOf(f.path) === g).map((f) =>
          `[\`${f.path.split('/').pop()}\`](../${f.path})`).join(' '),
      ])),
    },
    'docs/privacy.md': {
      assets: assetsRegion(readFileSync(join(root, 'scripts/assets.mjs'), 'utf8')),
      record: recordRegion(acc.record, m.journal.hashSession(acc.record)),
      storage: table(['Key', 'Holds', 'Defined at'], storageKeys(files).map((k) => {
        if (!KEYS[k.name]) throw new Error(`describe ${k.name} in KEYS (scripts/readme.mjs)`);
        return [`\`${k.value}\``, KEYS[k.name], link(k.path, k.line, '../')];
      })),
    },
    'docs/testing.md': {
      suites: table(['File', 'Groups'], tests.map((t) =>
        [`[\`${t.path}\`](../${t.path})`, t.cell])),
      ci: ciRegion('../'),
      gates: gatesRegion(readdirSync(join(root, 'scripts/gates'))
        .filter((n) => n.endsWith('.mjs') && !['lib.mjs', 'run.mjs'].includes(n)).sort()
        .map((n) => ({
          name: n.replace(/\.mjs$/, ''),
          text: readFileSync(join(root, 'scripts/gates', n), 'utf8'),
        })), readFileSync(join(root, 'scripts/gates/run.mjs'), 'utf8')),
      projects: projectsRegion(readFileSync(join(root, 'playwright.config.ts'), 'utf8')),
    },
    'docs/ai.md': {
      policy: table(['Setting', 'Value'], [
        ['Default profile', `\`${policy.profile}\``],
        ['A task finishes only when', finish],
        ['UI kit declared', kit],
        ['Visibility', `\`${policy.visibility}\``],
      ]),
      rules: table(['Rule', 'Title', 'Class', 'Source'], ruleList.map((x) => [
        `[\`${x.id}\`](../${x.path})`,
        x.title.replace(/\|/g, '\\|'),
        x.class || '—',
        x.source,
      ])),
      ci: ciRegion('../'),
      ...registers('../'),
      knowledge: knowledgeRegion(notes, '../'),
    },
  };
  // Every document a plate names gets its `algoglyph` region, from the same declaration.
  for (const [path, regions] of Object.entries(docRegions(family,
    (f) => readFileSync(join(root, f), 'utf8')))) pages[path] = { ...pages[path], ...regions };
  return pages;
}

/** The index of the docs: a Markdown table of every page with its first sentence. */
export const docsTable = (index, prefix) => table(['Page', 'What it explains'], index.map((p) =>
  [`[${p.title}](${prefix}${p.file})`, p.first]));

/** The pages under docs/: every docs/*.md, and the README.md of a folder of pages (docs/audit/,
 *  say), so a page added there joins the index without a line typed. */
export function docPages(root) {
  const dir = join(root, 'docs');
  return readdirSync(dir).sort().flatMap((n) => {
    if (n.endsWith('.md')) return [n];
    const index = join(dir, n, 'README.md');
    return existsSync(index) ? [`${n}/README.md`] : [];
  });
}

/** Every committed landmark trace replayed through the coach, with the committed baseline. */
async function replayReports(loader, root) {
  const dir = 'tests/fixtures/traces';
  const trace = await loader.load('/src/replay/trace.ts');
  const score = await loader.load('/src/replay/score.ts');
  const files = readdirSync(join(root, dir)).filter((f) => f.endsWith('.trace.json')).sort();
  const { cameraTrace, replayView } = await loader.load('/src/landing/evidence.ts');
  const { createTsKernel } = await loader.load('/src/kernel/index.ts');
  const demo = cameraTrace(0, trace.readTrace(JSON.parse(
    readFileSync(join(root, dir, 'demo.trace.json'), 'utf8'))));
  return {
    demo: replayView(score.score(demo, score.replay(demo, createTsKernel())), 0),
    reports: files.map((f) =>
      score.score(trace.readTrace(JSON.parse(readFileSync(join(root, dir, f), 'utf8'))))),
    baseline: JSON.parse(readFileSync(join(root, dir, 'baseline.json'), 'utf8')),
    slack: score.RECALL_SLACK,
  };
}

const SOURCES = 'src/guides/sources.json';

/** The app's modules with the constants' source lines derived now: the registry reads them, and
 *  the committed file does not know a constant added since it was written. */
export async function openApp(root, files, thresholds) {
  const sources = `${JSON.stringify(constantSources(files, thresholds), null, 2)}\n`;
  return { sources, loader: await openLoader(root, { [SOURCES]: sources }) };
}

/** Every file the generator owns, as {path: content}, plus the raster inputs. */
export async function build(root = ROOT) {
  // The content tree first (ADR 0012): a tree its gate refuses derives nothing.
  const tree = loadContent(root);
  if (tree.errors.length) throw new Error(`content: ${tree.errors.join('; ')}`);
  const users = usedBy(tree.exercises);
  const thresholds = tree.thresholds.map((t) => ({ ...t, usedBy: users[t.name] ?? [] }));
  const files = sourceFiles(root);
  const { sources, loader } = await openApp(root, files, thresholds);
  try {
    const m = await loadModules(loader.load);
    const analysisModules = {};
    for (const f of files.filter((x) => isThresholdFile(x.path))) {
      analysisModules[f.path] = await loader.load(`/${f.path}`);
    }
    const bones = m.types.BONES;
    const out = {};

    // The guides: where each constant they quote is defined, and their figures.
    out[SOURCES] = sources;
    m.framing = await loader.load('/src/vision/framing.ts');
    m.guides = await loader.load('/src/guides/catalogue.ts');
    m.lens = await loader.load('/src/replay/lens.ts');
    m.content = await loader.load('/src/content/index.ts');
    m.lab = await loader.load('/src/landing/lab.ts');
    m.labels = await loader.load('/src/ui/labels.ts');
    m.ecosystem = await loader.load('/src/landing/ecosystem.ts');
    Object.assign(out, guideFigures(m));

    // How each motion is looked at: turned so the movement is visible, not foreshortened.
    const VIEW = { pushups: [25, 12], circlesForward: [62, 8], shadowbox: [48, 8] };
    const seen = (motion, from, to, step) =>
      trail(m, motion, from, to, step).map((f) => project(f, ...VIEW[motion]));
    // The glossary's figures: the app's own drawing of each technique (src/ui/figure.ts).
    m.glossary = analysisModules['src/analysis/glossary.ts'];
    Object.assign(out, techniqueFigures(m.glossary, await loader.load('/src/ui/figure.ts'), IMG));

    const acc = accounting(m);
    out[`${IMG}/pushups.svg`] = renderSvg(pushupsOption(pushupSeries(m)), 1200, 430);
    out[`${IMG}/arm-circles.svg`] = renderSvg(circlesOption(circleSeries(m)), 1200, 360);
    out[`${IMG}/shadowbox.svg`] = renderSvg(shadowboxOption(shadowSeries(m)), 1200, 380);
    out[`${IMG}/accounting.svg`] = renderSvg(accountingOption(acc), 1200, 300);
    out[`${IMG}/architecture.svg`] = graphSvg(importGraph(files));
    // The kernel figure uses the tests' own camera-like jitter, so the README shows what the
    // suite asserts.
    const { jitter } = await loader.load('/tests/unit/kernel-helpers.ts');
    const kern = kernelMeasure(m, jitter);
    out[`${IMG}/kernel.svg`] = renderSvg(kernelOption(kern), 1200, 380);
    out[`${IMG}/biomech-punches.svg`] = punchSvg(punchSeries(m));
    out[`${IMG}/biomech-pushups.svg`] = repSvg(repSeries(m));
    const ffi = abi(readFileSync(join(root, 'crates/kernel/src/lib.rs'), 'utf8'));

    // The body map: the joints each analyser reads, derived from its source.
    const text = (p) => files.find((f) => f.path === p).text;
    const helpers = helperJoints(text('src/analysis/body.ts'));
    const analysers = [
      { exercise: 'pushups', file: 'src/analysis/pushups.ts', motion: 'pushups', at: 0 },
      { exercise: 'armCircles', file: 'src/analysis/armCircles.ts', motion: 'circlesForward',
        at: 125 },
      { exercise: 'shadowbox', file: 'src/analysis/shadowbox.ts', motion: 'shadowbox', at: 150 },
    ].map((a) => {
      const names = jointsRead(text(a.file), helpers).filter((n) => n in m.types.LM);
      return {
        ...a, title: NAMES[a.exercise], readNames: names, read: names.map((n) => m.types.LM[n]),
      };
    });
    // The landing's own modules: its copy, its labels, and the family it belongs to.
    const story = await loader.load('/src/landing/story.ts');
    const live = await loader.load('/src/landing/live.ts');
    const family = await loader.load('/src/landing/family.ts');
    const news = (await loader.load('/src/landing/news.ts')).releasedNews(root);
    const { translate } = await loader.load('/src/i18n/t.ts');
    const { renderHead } = await loader.load('/src/landing/html.ts');
    const summary = coachSummary(m);
    const phases = programPhases(m);
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
    Object.assign(out, cards({
      m, kern, story, live, names: NAMES,
      trailOf: [
        { exercise: 'pushups', frames: seen('pushups', 0, 1000, 125) },
        { exercise: 'armCircles', frames: seen('circlesForward', 0, 960, 40) },
        { exercise: 'shadowbox', frames: seen('shadowbox', 0, 150, 25) },
      ],
    }));
    const ill = illustrations({
      m, kern, analysers, sessions: summary.sessions, acc, phases, family, live, story,
      names: NAMES, secs,
    });
    Object.assign(out, ill.files);
    out['public/robots.txt'] = robotsTxt(story.SITE_URL);
    // The share pages (scripts/share.mjs): every one in the sitemap, two as the README's cards.
    const shareModules = { ...await loadShareModules(loader.load) };
    shareModules.routesIn = await shareRoutesIn(root, shareModules.share);
    const shared = renderShare(shareModules);
    out['public/sitemap.xml'] = sitemapXml(story.SITE_URL, ['', 'app/', 'projekt/',
      ...sitemapEntries(shared.x, shared.x.share)]);
    for (const e of examples(shared.x.world)) {
      const route = `${shared.x.entityRoot}/${e.kind}/${e.id}`;
      out[examplePath(e)] = shared.files
        .find((f) => f.page.locale === 'cs' && f.page.route === route).svg;
    }
    out['public/humans.txt'] = humansTxt(pkg, { repo: story.REPO_URL, site: story.SITE_URL });

    out[`${IMG}/body-map.svg`] = bodyMapSvg({
      bones,
      panels: analysers.map((a) => ({
        title: a.title,
        file: a.file.replace(/^src\/analysis\//, ''),
        frame: project(m.synth.pose(a.motion, a.at), ...VIEW[a.motion]).image,
        read: a.read,
        readNames: a.readNames,
      })),
    });

    const groups = [...new Set(files.map((f) => groupOf(f.path)))].filter((g) => g !== 'root');
    const unknown = groups.filter((g) => !FOLDERS[g]);
    if (unknown.length) throw new Error(`describe src/${unknown.join(', src/')} in FOLDERS`);
    const tests = ['tests/unit', 'tests/e2e'].flatMap((d) => (existsSync(join(root, d))
      ? readdirSync(join(root, d)).filter((n) => /\.(test|spec)\.ts$/.test(n)).sort()
        .map((n) => ({
          path: `${d}/${n}`,
          cell: suiteCell(readFileSync(join(root, d, n), 'utf8')),
        }))
      : []));
    const docsIndex = docPages(root)
      .map((file) => ({ file, ...pageSummary(readFileSync(join(root, 'docs', file), 'utf8')) }));
    const products = productFeatures(root);
    const typed = products.flatMap((f) => featureCounts(f.path,
      readFileSync(join(root, f.path), 'utf8')));
    if (typed.length) {
      throw new Error(`${typed.join('; ')}: derive the number on a page the generator writes, `
        + 'or drop it');
    }
    m.library = await loader.load('/src/ui/library.ts');
    m.plans = await loader.load('/src/workout/plans.ts');
    const labels = Object.fromEntries((await loader.load('/src/ui/routes.ts')).ROUTES
      .map((r) => [r.path, r.label]));
    const views = appViews(ROUTE_FILES.map((f) => readFileSync(join(root, f), 'utf8'))
      .join('\n'), 'src/ui', labels);
    const replays = await replayReports(loader, root);
    const pages = regionsOf({
      acc,
      flows: workflows(root),
      ruleList: rules(root),
      policy: policySummary(readFileSync(join(root, '.ai/repo/policy.yaml'), 'utf8')),
      stop: earlyStop(m),
      phases: programPhases(m),
      files,
      analysisModules,
      analysers,
      groups,
      m,
      pkg: JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')),
      tests,
      docsIndex,
      kern,
      ffi,
      family,
      news,
      translate,
      story,
      head: renderHead(),
      thresholds,
      tree: { ...tree, thresholds },
      measured: JSON.parse(readFileSync(join(root, 'crates/kernel/measured.json'), 'utf8')),
      constants: constantRows(files, analysisModules, thresholds),
      synthetic: corpus(m),
      features: featureLayout(m, analysers),
      root,
      adrList: adrs(root),
      notes: knowledgeNotes(root),
      products,
      views,
      replays,
      owner: ownerDecisions(root),
      world: (await loader.load('/src/entities/registry.ts')).buildWorld({ sessions: [] }),
      refs: await loader.load('/src/entities/kinds/refs.ts'),
      postpartumData: await loader.load('/src/postpartum/programme.ts'),
      themeData: await loader.load('/src/theme/themes.ts'),
      shared,
    });
    // The static API's resources and the MCP server's tools (ADR 0015), from their tables.
    const api = await loadApi((path) => loader.load(path));
    pages['docs/api.md'] = { endpoints: endpointsRegion(api, LOCALES) };
    pages['docs/mcp.md'] = { tools: toolsRegion(api, traceFiles(root)
      .map((f) => f.replace(/\.trace\.json$/, ''))) };
    for (const [path, regions] of Object.entries(pages)) {
      const abs = join(root, path);
      if (!existsSync(abs)) throw new Error(`${path} is missing`);
      out[path] = replaceRegions(readFileSync(abs, 'utf8'), regions);
    }

    out.motion = [
      { motion: 'pushups', name: 'pushups', label: 'push-ups · 1 s' },
      { motion: 'circlesForward', name: 'arm-circles', label: 'arm circles · 1 s' },
      { motion: 'shadowbox', name: 'shadowbox', label: 'shadowboxing · 1 s' },
    ].map(({ motion, name, label }) => {
      const frames = seen(motion, 0, 1000, 1000 / 30);
      const fit = fitter(frames, bones, { x: 0, y: 0, w: 480, h: 330 });
      const points = frames.map((f) => f.image.map((p) => fit(p).map((v) => r(v))));
      return { name, label, frames: points };
    });
    out.summary = coachSummary(m);
    out.bones = bones.map((b) => [...b]);
    return out;
  } finally {
    await loader.close();
  }
}

/** The raster figures: regenerated with --with-raster, only required to exist by --check. */
export const rasters = (motion) => [
  ...motion.map((f) => `${IMG}/motion-${f.name}.png`),
  `${IMG}/coach-summary.png`,
  ...SVG_RASTERS.map((j) => j.png),
];

/** PNGs drawn from committed SVGs: the social card and the icons (see renderSvgs). */
export const SVG_RASTERS = [
  { svg: 'public/og/og.svg', png: 'public/og/og.png', width: 1200, height: 630 },
  { svg: 'public/icons/icon.svg', png: 'public/icons/apple-touch-icon.png', width: 180,
    height: 180 },
  { svg: 'public/icons/icon.svg', png: 'public/icons/icon-192.png', width: 192, height: 192 },
  { svg: 'public/icons/icon.svg', png: 'public/icons/icon-512.png', width: 512, height: 512 },
];

async function main() {
  const args = process.argv.slice(2);
  const check = args.includes('--check');
  ensureKernel();
  const { motion, summary, bones, ...files } = await build();
  const stale = [];
  for (const [path, content] of Object.entries(files)) {
    const abs = join(ROOT, path);
    const now = existsSync(abs) ? readFileSync(abs, 'utf8') : null;
    if (now === content) continue;
    if (check) {
      stale.push(path);
    } else {
      mkdirSync(dirname(abs), { recursive: true });
      writeFileSync(abs, content);
      console.log(`readme: wrote ${path}`);
    }
  }
  const pngs = rasters(motion);
  const broken = checkLinks(ROOT);
  for (const b of broken) console.error(`readme: ${b.page} links to ${b.target}, which is missing`);
  if (check) {
    const missing = pngs.filter((p) => !existsSync(join(ROOT, p)));
    if (stale.length || missing.length || broken.length) {
      for (const p of stale) console.error(`readme: stale ${p}`);
      for (const p of missing) console.error(`readme: missing ${p} (run with --with-raster)`);
      console.error('readme: run `node scripts/readme.mjs --with-raster` and commit the result');
      process.exit(1);
    }
    console.log(`readme: ${Object.keys(files).length} derived files current, ${pngs.length} `
      + 'rasters present, every relative link resolves');
    return;
  }
  if (args.includes('--with-raster')) {
    const written = await renderMotions(motion, { root: ROOT, outDir: join(ROOT, IMG), bones });
    written.push(await renderChartJs(summary, {
      root: ROOT,
      file: join(ROOT, IMG, 'coach-summary.png'),
    }));
    written.push(...await renderSvgs(SVG_RASTERS.map((j) => ({
      ...j, svg: join(ROOT, j.svg), png: join(ROOT, j.png),
    }))));
    for (const w of written) console.log(`readme: rendered ${w.replace(`${ROOT}/`, '')}`);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(`readme: ${e.message}`);
    process.exit(1);
  });
}
