/**
 * The MCP server's tools (docs/mcp.md), derived from the API's table (src/api/schema.ts): one
 * list tool per resource, one `_get` tool per resource with a document per row, the catalogue,
 * and the replay that scores a pose trace with the app's own coach. Names follow the owner's MCP
 * servers (algoglyph): `<product>_<resource>[_<verb>]`, snake case. Every output schema is the
 * contract's schema made self-contained (`$defs`), so a client can check what it receives. Each
 * tool says in `_meta` which features it serves: a resource's tools inherit its `features`, the
 * catalogue the API's own, the replay those of REPLAY_FEATURES; the existence matrix
 * (scripts/existence.mjs) reads the same declarations to judge each feature's mcp column.
 */
import { LOCALES } from '../i18n/scheme.mjs';
import {
  CATALOGUE_FEATURES, ENDPOINTS, listSchema, itemSchema, SCHEMAS, type Schema,
} from './schema';

export interface ToolDefinition {
  name: string;
  title: string;
  description: string;
  inputSchema: Schema;
  outputSchema: Schema;
  annotations: Record<string, boolean>;
  /** The features (.ai/repo/features/<id>.md) the tool serves, under FEATURES_META. */
  _meta: Record<string, readonly string[]>;
}

/** The key of a tool's `_meta` that names the features it serves. */
export const FEATURES_META = 'boxer/features';
/**
 * The features the replay serves: it runs a trace through the coach that recognises and counts
 * the exercises from the camera, on the WebAssembly kernel that runs their scripts.
 */
export const REPLAY_FEATURES: readonly string[] = ['camera-recognition', 'wasm-kernel'];
const serves = (features: readonly string[]) => ({ [FEATURES_META]: [...features] });

/** What a tool reads, for the server: a resource's list, one row's document, or neither. */
export interface ToolRoute {
  endpoint?: string;
  get?: boolean;
}

const LANG: Schema = { type: 'string', enum: [...LOCALES],
  description: 'The language of the words; English when left out.' };
const READ = { readOnlyHint: true, idempotentHint: true, openWorldHint: false };
const object = (properties: Record<string, Schema>, required: string[] = []): Schema =>
  ({ type: 'object', properties, required, additionalProperties: false });

/** A schema of the contract with its references resolvable inside it (`#/$defs/`). */
export function selfContained(schema: Schema): Schema {
  const local = (s: unknown) => JSON.parse(JSON.stringify(s)
    .replaceAll('#/components/schemas/', '#/$defs/')) as Schema;
  return { ...local(schema), $defs: local(SCHEMAS) };
}

/** The score of a replay (src/replay/score.ts, docs/replay.md#the-score). */
export const REPORT_SCHEMA: Schema = {
  type: 'object',
  required: ['trace', 'frames', 'byExercise', 'falseStarts', 'sessions'],
  properties: {
    trace: { type: 'string' },
    frames: { type: 'integer' },
    byExercise: { type: 'object', additionalProperties: { type: 'object' } },
    falseStarts: { type: 'integer' },
    negativeMinutes: { type: 'number' },
    falseStartsPerNegativeMinute: { type: ['number', 'null'] },
    sessions: { type: 'array', items: { type: 'object' } },
  },
};

/** Every tool, with the fixtures (tests/fixtures/traces/) the replay may name. */
export function toolDefinitions(fixtures: readonly string[] = []): ToolDefinition[] {
  const tools: ToolDefinition[] = [{
    name: 'boxer_catalogue', title: 'BoxER API catalogue',
    description: 'What the API holds: every resource with its count, its sources and its URLs '
      + 'in each language, the build\'s version and commit.',
    inputSchema: object({}), outputSchema: selfContained({ $ref: '#/components/schemas/Index' }),
    annotations: READ, _meta: serves(CATALOGUE_FEATURES),
  }];
  for (const e of ENDPOINTS) {
    const list = listSchema(e.schema);
    const props = (list.properties ?? {}) as Record<string, Schema>;
    tools.push({
      name: `boxer_${e.id}`, title: `BoxER ${e.id}`,
      description: `The ${e.id} of BoxER (from ${e.sources.join(', ')}), as api/v1/<lang>/`
        + `${e.id}.json serves them; \`id\` keeps the row whose ${e.key} it is, \`q\` the rows `
        + 'whose JSON contains it (any case), `limit` the first so many.',
      inputSchema: object({ lang: LANG, id: { type: 'string' }, q: { type: 'string' },
        limit: { type: 'integer', minimum: 1 } }),
      outputSchema: selfContained({ ...list,
        properties: { ...props, total: { type: 'integer' } },
        required: [...(list.required as string[]), 'total'] }),
      annotations: READ, _meta: serves(e.features),
    });
    if (!e.item) continue;
    tools.push({
      name: `boxer_${e.id}_get`, title: `BoxER ${e.id}: one`,
      description: `One of the ${e.id} with everything its document holds (api/v1/<lang>/`
        + `${e.id}/<${e.key}>.json).`,
      inputSchema: object({ id: { type: 'string' }, lang: LANG }, ['id']),
      outputSchema: selfContained(itemSchema(e.item)),
      annotations: READ, _meta: serves(e.features),
    });
  }
  tools.push({
    name: 'boxer_replay_score', title: 'BoxER replay score',
    description: 'Replays a landmark trace (format boxer.trace/v1, docs/replay.md) through the '
      + 'coach the app ships and scores what it counted against the trace\'s labels: counts, '
      + 'precision, recall with its 95 % Wilson interval, F1, false starts and the sessions. '
      + 'Give `trace` (the JSON object) or `fixture` (a committed trace by name).',
    inputSchema: object({
      trace: { type: 'object', description: 'A boxer.trace/v1 document.' },
      fixture: { type: 'string', enum: [...fixtures] },
    }),
    outputSchema: REPORT_SCHEMA,
    annotations: { ...READ, idempotentHint: true }, _meta: serves(REPLAY_FEATURES),
  });
  return tools;
}

/** What each tool reads, by name. */
export function toolRoutes(): Record<string, ToolRoute> {
  const out: Record<string, ToolRoute> = { boxer_catalogue: {}, boxer_replay_score: {} };
  for (const e of ENDPOINTS) {
    out[`boxer_${e.id}`] = { endpoint: e.id };
    if (e.item) out[`boxer_${e.id}_get`] = { endpoint: e.id, get: true };
  }
  return out;
}

/** The names of every tool, in the order tools/list gives them. */
export const TOOL_NAMES: readonly string[] = toolDefinitions().map((t) => t.name);
