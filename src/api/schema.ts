/**
 * The static API's contract (ADR 0015): every resource the site serves under `api/v1/`, the JSON
 * Schema (2020-12, the dialect of OpenAPI 3.1) of each document, and the paths they live at. The
 * generator (src/api/documents.ts), the OpenAPI document (src/api/openapi.ts), the MCP server's
 * tools (src/api/tools.ts), the app's page #/api (src/ui/api.ts) and the tests all read this
 * table, so a resource is declared once. No registry is imported here: the page loads it too.
 */
import type { MessageKey } from '../i18n/generated';
import { LOCALES } from '../i18n/scheme.mjs';

/** The API's version: the first path segment under `api/` and the `api` field of every file. */
export const API_VERSION = 'v1';
export const API_ID = `boxer/${API_VERSION}`;
/** Where the API lives under the site's base. */
export const API_ROOT = `api/${API_VERSION}/`;

export type Schema = Record<string, unknown>;

const str: Schema = { type: 'string' };
const num: Schema = { type: 'number' };
const int: Schema = { type: 'integer' };
const bool: Schema = { type: 'boolean' };
const arr = (items: Schema): Schema => ({ type: 'array', items });
const ref = (name: string): Schema => ({ $ref: `#/components/schemas/${name}` });
const maybe = (type: string): Schema => ({ type: [type, 'null'] });
/** An object with `props`, all of them required unless `optional` names them; nothing else. */
const obj = (props: Record<string, Schema>, optional: readonly string[] = []): Schema => ({
  type: 'object',
  properties: props,
  required: Object.keys(props).filter((k) => !optional.includes(k)),
  additionalProperties: false,
});

/** The language of a per-language document. */
const lang: Schema = { type: 'string', enum: [...LOCALES] };

/** Where a row leads: its page in the app, its own document, its source on GitHub. */
const links = obj({ app: str, self: str, source: str }, ['app', 'self', 'source']);

/** Every schema of the contract, by name: the `components.schemas` of the OpenAPI document. */
export const SCHEMAS: Record<string, Schema> = {
  LocalizedText: obj({ cs: str, en: str }),
  Links: links,
  Threshold: obj({
    name: str, value: num, unit: str, doc: str, usedBy: arr(str), links: ref('Links'),
  }),
  ExerciseSummary: obj({
    id: str, name: str, tag: str, countsReps: bool, scripted: bool, thresholds: arr(str),
    faults: arr(str), links: ref('Links'),
  }),
  Fault: obj({ id: str, text: str, why: str, fix: str, links: ref('Links') }),
  ExerciseDetail: obj({
    id: str, name: str, tag: str, countsReps: bool,
    interface: {
      oneOf: [{ type: 'null' }, obj({
        doc: str, signals: arr(str), phases: arr(str), gauges: arr(str),
        windows: { type: 'object', additionalProperties: arr(str) },
      })],
    },
    script: { oneOf: [{ type: 'null' }, obj({ path: str, url: str, text: str })] },
    thresholds: arr(ref('Threshold')),
    faults: arr(ref('Fault')),
    guide: obj({
      camera: obj({ body: str, facing: str, place: str }), purpose: maybe('string'),
      muscles: arr(str), form: arr(str), recognition: arr(str), reliability: arr(str),
      variations: arr(str), safety: arr(str),
    }),
    links: ref('Links'),
  }),
  Technique: obj({
    id: str, group: str, name: str, en: str, text: str, signal: str, reliability: str,
    limits: str, constants: arr(str), seq: arr({ type: ['integer', 'string'] }),
    links: ref('Links'),
  }),
  GlossaryEntry: obj({
    id: str, group: str, name: str, en: maybe('string'), text: str, signal: maybe('string'),
    reliability: maybe('string'), limits: maybe('string'), constants: arr(str), docs: arr(str),
    related: arr(str), links: ref('Links'),
  }),
  Plan: obj({
    id: str, name: str, level: str, summary: str, confirmBetween: bool,
    days: arr(obj({
      focus: str,
      steps: arr({ type: 'object', required: ['exercise'], properties: { exercise: str } }),
      totals: obj({ workS: num, restS: num, reps: num }),
    })),
    links: ref('Links'),
  }),
  Course: obj({
    id: str, title: str, intro: str,
    lessons: arr(obj({ kind: str, id: str, title: str, after: arr(str) })),
    links: ref('Links'),
  }),
  Release: obj({
    version: str, date: str, released: bool,
    changes: arr(obj({ kind: str, scope: str, text: str, refs: arr(str) })),
    links: ref('Links'),
  }),
  Kind: obj({
    id: str, title: str, one: str, source: str, intro: str, count: int, links: ref('Links'),
  }),
  Entity: obj({
    kind: str, id: str, title: str, en: maybe('string'), summary: str, facet: str,
    links: ref('Links'),
  }),
  KindRows: obj({
    id: str, title: str, one: str, source: str, intro: str, count: int, rows: arr(ref('Entity')),
    links: ref('Links'),
  }),
  Route: obj({
    path: str, id: str, label: str, blurb: str, group: maybe('integer'), links: ref('Links'),
  }),
  Resource: obj({
    id: str, title: ref('LocalizedText'), text: ref('LocalizedText'), count: int,
    sources: arr(str), extracted: bool, urls: ref('LocalizedText'),
    item: { oneOf: [{ type: 'null' }, ref('LocalizedText')] },
  }),
  Index: obj({
    api: { const: API_ID }, name: str, version: str, revision: str, date: str, site: str,
    languages: arr(lang), openapi: str, docs: obj({ api: str, mcp: str }),
    mcp: obj({ command: str, tools: arr(str) }), resources: arr(ref('Resource')),
  }),
};

/** One resource of the API: a list, per language, and optionally one document per row. */
export interface Endpoint {
  /** The file name under the language (`exercises` -> `api/v1/en/exercises.json`). */
  id: string;
  /** The schema of one row (SCHEMAS). */
  schema: string;
  /** The field that names a row: what an MCP tool's `id` argument matches. */
  key: string;
  /** The registry files the rows are read from: a page links them, the index lists them. */
  sources: readonly string[];
  /** One document per row under `<id>/<key>.json`, with this schema (SCHEMAS). */
  item?: string;
  /**
   * The features (.ai/repo/features/<id>.md) whose data the resource serves: the OpenAPI document
   * marks its paths with them (`x-features`), its MCP tools inherit them, and the existence matrix
   * (scripts/existence.mjs) reads them here to judge each feature's api and mcp columns.
   */
  features: readonly string[];
}

/** The features the catalogue (index.json, openapi.json, boxer_catalogue) serves: the API. */
export const CATALOGUE_FEATURES: readonly string[] = ['api-and-mcp'];

/** Every resource, in the order the index, the page and the OpenAPI document list them. */
export const ENDPOINTS: readonly Endpoint[] = [
  { id: 'exercises', schema: 'ExerciseSummary', key: 'id', item: 'ExerciseDetail',
    sources: ['src/vision/types.ts', 'content/exercises', 'src/guides/catalogue.ts'],
    features: ['camera-recognition', 'legs-and-core', 'exercise-guides', 'content-per-file'] },
  { id: 'thresholds', schema: 'Threshold', key: 'name', sources: ['content/thresholds'],
    features: ['content-per-file', 'analyser-lab'] },
  { id: 'techniques', schema: 'Technique', key: 'id', sources: ['src/analysis/techniques.ts'],
    features: ['boxing-techniques'] },
  { id: 'glossary', schema: 'GlossaryEntry', key: 'id', sources: ['src/analysis/glossary.ts'],
    features: ['glossary'] },
  { id: 'plans', schema: 'Plan', key: 'id', sources: ['src/workout/plans.json'],
    features: ['training-plans'] },
  { id: 'academy', schema: 'Course', key: 'id',
    sources: ['src/academy/curriculum.ts', 'src/entities/kinds'], features: ['academy'] },
  { id: 'changelog', schema: 'Release', key: 'version', sources: ['CHANGELOG.md'],
    features: ['release-train'] },
  { id: 'kinds', schema: 'Kind', key: 'id', item: 'KindRows',
    sources: ['src/entities/registry.ts', 'src/entities/kinds'],
    features: ['entity-pages', 'library'] },
  { id: 'routes', schema: 'Route', key: 'id', sources: ['src/ui/routes.ts'],
    features: ['api-and-mcp'] },
];

/** The catalogue's words of a resource: its name and one sentence (content/i18n/api.json). */
export const endpointTitle = (id: string): MessageKey => `api.endpoint.${id}.title` as MessageKey;
export const endpointText = (id: string): MessageKey => `api.endpoint.${id}.text` as MessageKey;

/** The path of a resource's list in `locale`, under the site's base. */
export const listPath = (id: string, locale: string): string =>
  `${API_ROOT}${locale}/${id}.json`;

/** The path of one row's document, under the site's base. */
export const itemPath = (id: string, key: string, locale: string): string =>
  `${API_ROOT}${locale}/${id}/${encodeURIComponent(key)}.json`;

/** The schema of a list document: the envelope every per-language list shares. */
export function listSchema(row: string): Schema {
  return obj({
    api: { const: API_ID }, lang, revision: str, resource: str, count: int, items: arr(ref(row)),
  });
}

/** The schema of one row's document. */
export function itemSchema(row: string): Schema {
  return obj({ api: { const: API_ID }, lang, revision: str, resource: str, item: ref(row) });
}
