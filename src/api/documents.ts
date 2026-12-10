/**
 * The static API's documents (ADR 0015), derived from the registries the app itself reads: the
 * exercises (src/vision/types.ts, content/exercises/), the thresholds (content/thresholds/), the
 * guides, the techniques, the glossary, the plans, the academy, the changelog, the entity kinds
 * and the route table. Nothing here is typed twice: a row is the registry's row, reshaped to the
 * contract of src/api/schema.ts.
 *
 * The words are the page language's (`pageLocale()`), as every registry gives them: scripts/api.mjs
 * evaluates this module once per language, the way the site builds each page once per language,
 * and writes `api/v1/<lang>/`. A registry not yet extracted into the catalogue answers in Czech in
 * both trees; the index says which (`extracted`, from scripts/gates/i18n-allowlist.json).
 */
import { GLOSSARY } from '../analysis/glossary';
import { TECHNIQUES } from '../analysis/techniques';
import { RELEASED, RELEASES } from '../changelog/changelog';
import { curriculum } from '../academy/curriculum';
import { EXERCISE_FILES, THRESHOLD_FILES } from '../content';
import { buildWorld, keyOf, type World } from '../entities/registry';
import { entityHref, kindHref } from '../entities/route';
import type { Ref } from '../entities/types';
import { FAULT_GUIDES, faultsOf, GUIDES, pieces } from '../guides/catalogue';
import type { Locale } from '../i18n/scheme.mjs';
import { LOCALES, prefixOf, SITE_URL } from '../i18n/scheme.mjs';
import { pageLocale } from '../i18n/locale';
import { textOf } from '../i18n/t';
import { REPO_URL } from '../landing/story';
import { EXERCISE_NAME, EXERCISE_TAG, FAULT_TEXT } from '../ui/labels';
import { href } from '../ui/router';
import { ROUTES } from '../ui/routes';
import { countsReps, EXERCISES, type Exercise } from '../vision/types';
import { dayTotals, PLANS } from '../workout/plans';
import ALLOWLIST from '../../scripts/gates/i18n-allowlist.json' with { type: 'json' };
import {
  API_ID, API_ROOT, ENDPOINTS, endpointText, endpointTitle, itemPath, listPath,
} from './schema';
import { openapi } from './openapi';
import { TOOL_NAMES } from './tools';

/** What a build is (scripts/release/build-info.mjs): its version, commit and commit date. */
export interface BuildMeta {
  version: string;
  sha: string;
  date: string;
}

/** The files of the API by path under the site's base (`api/v1/en/exercises.json`). */
export type ApiFiles = Record<string, unknown>;

/** The command that runs the MCP server over the same documents (docs/mcp.md). */
export const MCP_COMMAND = 'node scripts/mcp.mjs';

/** The Rhai script of every exercise that has one, by id (ADR 0012). */
const SCRIPTS: Record<string, string> = Object.fromEntries(Object.entries(
  import.meta.glob<string>('../../content/exercises/*.rhai',
    { query: '?raw', import: 'default', eager: true }),
).map(([path, text]) => [path.replace(/^.*\/(\w+)\.rhai$/, '$1'), text]));

const blob = (path: string): string => `${REPO_URL}/blob/main/${path}`;
/** A guide's sentence with each threshold it quotes written out (`{PUSHUP_DOWN}` -> `100°`). */
const said = (text: string): string =>
  pieces(text).map((p) => ('text' in p ? p.text : p.value)).join('');

/** The documents of one language: every list and every row's document, by path. */
export function localeFiles(meta: BuildMeta, locale: Locale = pageLocale()): ApiFiles {
  const world = buildWorld({ sessions: [] });
  const site = `${SITE_URL}${prefixOf(locale)}`;
  const app = (hash: string) => `${site}app/${hash}`;
  const self = (path: string) => `${SITE_URL}${path}`;
  const entity = (r: Ref) => (world.get(r) ? app(entityHref(r)) : undefined);
  /** The row of any kind with this id among `kinds`, for a table that names no kind itself. */
  const find = (id: string, kinds: readonly string[]) => {
    for (const k of kinds) if (world.get({ kind: k, id })) return { kind: k, id };
    return null;
  };
  const techniqueKinds = world.kinds.map((k) => k.id).filter((k) =>
    world.rows(k).some((e) => TECHNIQUES.some((x) => x.id === e.id)));
  const envelope = (resource: string) => ({ api: API_ID, lang: locale, revision: meta.sha,
    resource });
  const files: ApiFiles = {};
  const list = (id: string, items: unknown[]) => {
    files[listPath(id, locale)] = { ...envelope(id), count: items.length, items };
  };

  // The thresholds: every file under content/thresholds/, with who reads it.
  const readers = (name: string) => [
    ...EXERCISES.filter((e) => EXERCISE_FILES[e]?.constants.includes(name)).map((e) =>
      `exercise/${e}`),
    ...TECHNIQUES.filter((x) => x.constants.includes(name)).map((x) => `technique/${x.id}`),
  ];
  const threshold = (name: string) => {
    const t = THRESHOLD_FILES[name];
    return { name, value: t.value, unit: t.unit, doc: t.doc, usedBy: readers(name),
      links: { app: entity({ kind: 'constant', id: name }),
        source: blob(`content/thresholds/${name}.json`) } };
  };
  list('thresholds', Object.keys(THRESHOLD_FILES).sort().map(threshold));

  // The exercises: the list, and one document each with its interface, script and guide.
  const exerciseLinks = (e: Exercise) => ({
    app: entity({ kind: 'exercise', id: e }),
    self: self(itemPath('exercises', e, locale)),
    source: blob(EXERCISE_FILES[e] ? `content/exercises/${e}.json` : `src/analysis/${e}.ts`),
  });
  list('exercises', EXERCISES.map((e) => ({
    id: e, name: EXERCISE_NAME[e], tag: EXERCISE_TAG[e], countsReps: countsReps(e),
    scripted: e in SCRIPTS, thresholds: EXERCISE_FILES[e]?.constants ?? [], faults: faultsOf(e),
    links: exerciseLinks(e),
  })));
  for (const e of EXERCISES) {
    const file = EXERCISE_FILES[e];
    const g = GUIDES[e];
    files[itemPath('exercises', e, locale)] = { ...envelope('exercises'), item: {
      id: e, name: EXERCISE_NAME[e], tag: EXERCISE_TAG[e], countsReps: countsReps(e),
      interface: file ? { doc: file.doc, signals: file.signals, phases: file.phases,
        gauges: file.gauges, windows: file.windows ?? {} } : null,
      script: SCRIPTS[e] ? { path: `content/exercises/${e}.rhai`,
        url: blob(`content/exercises/${e}.rhai`), text: SCRIPTS[e] } : null,
      thresholds: (file?.constants ?? []).map(threshold),
      faults: faultsOf(e).map((f) => ({ id: f, text: FAULT_TEXT[f], why: said(FAULT_GUIDES[f].why),
        fix: said(FAULT_GUIDES[f].fix), links: { app: entity({ kind: 'fault', id: f }) } })),
      guide: {
        camera: g.camera, purpose: g.purpose ?? null, muscles: g.muscles ?? [],
        form: g.form.map(said), recognition: g.recognition.map(said),
        reliability: (g.reliability ?? []).map(said), variations: (g.variations ?? []).map(said),
        safety: (g.safety ?? []).map(said),
      },
      links: exerciseLinks(e),
    } };
  }

  list('techniques', TECHNIQUES.map((x) => {
    const r = find(x.id, techniqueKinds);
    return { id: x.id, group: x.group, name: x.name, en: x.en, text: x.text, signal: x.signal,
      reliability: x.reliability, limits: x.limits, constants: [...x.constants],
      seq: [...(x.seq ?? [])], links: { app: r ? entity(r) : app(href('/slovnik', { term: x.id })),
        source: blob('src/analysis/techniques.ts') } };
  }));

  list('glossary', GLOSSARY.map((g) => ({
    id: g.id, group: g.group, name: g.name, en: g.en ?? null, text: g.text,
    signal: g.signal ?? null, reliability: g.reliability ?? null, limits: g.limits ?? null,
    constants: [...g.constants], docs: [...g.docs], related: [...g.related],
    links: { app: app(href('/slovnik', { term: g.id })), source: blob(g.source) },
  })));

  list('plans', PLANS.map((p) => ({
    id: p.id, name: p.name, level: p.level, summary: p.summary, confirmBetween: p.confirmBetween,
    days: p.days.map((d, i) => {
      const n = dayTotals(p, i);
      return { focus: d.focus, steps: d.steps, totals: { workS: n.workS, restS: n.restS,
        reps: n.reps } };
    }),
    links: { app: app(href('/plany', { plan: p.id })), source: blob('src/workout/plans.json') },
  })));

  list('academy', curriculum(world, [], new Set()).map((c) => ({
    id: c.id, title: c.title, intro: c.intro,
    lessons: c.lessons.map((l) => ({ kind: l.kind, id: l.id, title: l.title,
      after: l.after.map(keyOf) })),
    links: { app: app(href('/akademie', { course: c.id })),
      source: blob('src/academy/curriculum.ts') },
  })));

  list('changelog', RELEASES.map((r) => ({
    version: r.version, date: r.date, released: RELEASED.has(r.version),
    changes: r.changes.map((c) => ({ kind: c.kind, scope: c.scope, text: c.text,
      refs: [...c.refs] })),
    links: { app: app(href('/zmeny', { v: r.version })), source: blob('CHANGELOG.md') },
  })));

  kindFiles(world, files, locale, { app, self, envelope, list });

  list('routes', ROUTES.map((r) => ({
    path: r.path, id: r.id, label: r.label, blurb: r.blurb, group: r.group,
    links: { app: app(`#${r.path}`), source: blob('src/ui/routes.ts') },
  })));
  // As the files are written: a link a row does not have is left out, not undefined.
  return JSON.parse(JSON.stringify(files)) as ApiFiles;
}

interface Helpers {
  app: (hash: string) => string;
  self: (path: string) => string;
  envelope: (resource: string) => Record<string, unknown>;
  list: (id: string, items: unknown[]) => void;
}

/** The entity kinds and every row of each: the public tables only, not the journal's. */
function kindFiles(world: World, files: ApiFiles, locale: Locale, h: Helpers): void {
  const shown = world.kinds.filter((k) => !k.personal);
  const head = (k: (typeof shown)[number]) => ({
    id: k.id, title: k.title, one: k.one, source: k.source, intro: k.intro,
    count: world.rows(k.id).length,
  });
  const links = (id: string) => ({ app: h.app(kindHref(id)),
    self: h.self(itemPath('kinds', id, locale)), source: blob(world.kind(id)!.source) });
  h.list('kinds', shown.map((k) => ({ ...head(k), links: links(k.id) })));
  for (const k of shown) {
    files[itemPath('kinds', k.id, locale)] = { ...h.envelope('kinds'), item: {
      ...head(k),
      rows: world.rows(k.id).map((e) => ({ kind: e.kind, id: e.id, title: e.title,
        en: e.en ?? null, summary: e.summary, facet: e.facet,
        links: { app: h.app(entityHref(e)) } })),
      links: links(k.id),
    } };
  }
}

/** True when none of a resource's sources still holds Czech outside the catalogue. */
export function extracted(sources: readonly string[],
  allowlist: Readonly<Record<string, number>> = ALLOWLIST.files): boolean {
  return !Object.keys(allowlist).some((file) =>
    sources.some((s) => file === s || file.startsWith(`${s}/`)));
}

/** The index: what the API holds, in which languages, where, and how many rows of each. */
export function indexFile(meta: BuildMeta, trees: Record<Locale, ApiFiles>): unknown {
  const urls = (path: (l: Locale) => string) =>
    Object.fromEntries(LOCALES.map((l) => [l, `${SITE_URL}${path(l)}`]));
  return {
    api: API_ID, name: 'Prismatic BoxER', version: meta.version, revision: meta.sha,
    date: meta.date, site: SITE_URL, languages: [...LOCALES],
    openapi: `${SITE_URL}${API_ROOT}openapi.json`,
    docs: { api: blob('docs/api.md'), mcp: blob('docs/mcp.md') },
    mcp: { command: MCP_COMMAND, tools: [...TOOL_NAMES] },
    resources: ENDPOINTS.map((e) => {
      const first = trees[LOCALES[0]][listPath(e.id, LOCALES[0])] as { count: number };
      return {
        id: e.id, title: textOf(endpointTitle(e.id)), text: textOf(endpointText(e.id)),
        count: first.count, sources: [...e.sources], extracted: extracted(e.sources),
        urls: urls((l) => listPath(e.id, l)),
        item: e.item ? urls((l) => itemPath(e.id, '{id}', l).replace('%7Bid%7D', '{id}')) : null,
      };
    }),
  };
}

/** The whole API: each language's documents, the index and the OpenAPI document. */
export function apiFiles(meta: BuildMeta, trees: Record<Locale, ApiFiles>): ApiFiles {
  return {
    ...Object.assign({}, ...LOCALES.map((l) => trees[l])),
    [`${API_ROOT}index.json`]: indexFile(meta, trees),
    [`${API_ROOT}openapi.json`]: openapi(meta),
  };
}
