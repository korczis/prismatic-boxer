import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  apiFiles, extracted, localeFiles, MCP_COMMAND, type ApiFiles, type BuildMeta,
} from '../../src/api/documents';
import { createMcp, PROTOCOL_VERSION, RESOURCE_SCHEME, type McpHost } from '../../src/api/mcp';
import { openapi } from '../../src/api/openapi';
import { scoreTrace } from '../../src/api/replay';
import {
  API_ID, API_ROOT, CATALOGUE_FEATURES, ENDPOINTS, itemPath, itemSchema, listPath, listSchema,
  SCHEMAS, type Schema,
} from '../../src/api/schema';
import {
  FEATURES_META, REPLAY_FEATURES, REPORT_SCHEMA, selfContained, TOOL_NAMES, toolDefinitions,
  toolRoutes,
} from '../../src/api/tools';
import { features as featureRecords } from '../../scripts/existence.mjs';
import { validate } from '../../src/api/validate';
import { GLOSSARY } from '../../src/analysis/glossary';
import { TECHNIQUES } from '../../src/analysis/techniques';
import { RELEASES } from '../../src/changelog/changelog';
import { THRESHOLD_FILES } from '../../src/content';
import { LOCALES } from '../../src/i18n/scheme.mjs';
import { ROUTES } from '../../src/ui/routes';
import { EXERCISES } from '../../src/vision/types';
import { PLANS } from '../../src/workout/plans';
// @ts-expect-error -- plain ESM script, no type declarations
import { writeApi } from '../../scripts/api.mjs';

// The static API (ADR 0015, docs/api.md) and the MCP server over it (docs/mcp.md): every file is
// derived from the registries and held to its schema, the OpenAPI document describes exactly the
// files there are, and every tool answers what its output schema promises.

const META: BuildMeta = { version: '9.9.9', sha: 'a'.repeat(40), date: '2026-12-10T00:00:00.000Z' };
const TREES = Object.fromEntries(LOCALES.map((l) => [l, localeFiles(META, l)])) as
  Record<(typeof LOCALES)[number], ApiFiles>;
const FILES = apiFiles(META, TREES);
const TRACE = (name: string) =>
  JSON.parse(readFileSync(`tests/fixtures/traces/${name}.trace.json`, 'utf8')) as unknown;

describe('the validator of the contract', () => {
  const named = { N: { type: 'integer', minimum: 1, maximum: 3 } };
  it('accepts what conforms and names every way a value breaks a schema', () => {
    const s: Schema = { type: 'object', required: ['a'], additionalProperties: false,
      properties: { a: { $ref: '#/components/schemas/N' }, b: { enum: ['x'] }, c: { const: 1 },
        d: { type: 'array', items: { type: ['string', 'null'] } },
        e: { oneOf: [{ type: 'string' }, { type: 'number' }] },
        f: { type: 'object', additionalProperties: { type: 'boolean' } } } };
    expect(validate({ a: 2, b: 'x', c: 1, d: ['s', null], e: 's', f: { y: true } }, s, named))
      .toEqual([]);
    expect(validate({ b: 'y', c: 2, d: [1], e: true, f: { y: 1 }, g: 0 }, s, named)).toEqual([
      '$: a is required', '$.b: "y" is not one of x', '$.c: expected 1',
      '$.d[0]: expected string or null, got number', '$.e: matches 0 of the oneOf schemas, not one',
      '$.f.y: expected boolean, got number', '$: g is not allowed']);
    expect(validate({ a: 0 }, s, named)).toEqual(['$.a: 0 is below 1']);
    expect(validate({ a: 4.5 }, s, named)).toEqual(['$.a: expected integer, got number']);
    expect(validate({ a: 7 }, s, named)).toEqual(['$.a: 7 is above 3']);
    expect(validate(Number.NaN, { type: 'number' })).toEqual(['$: expected number, got number']);
  });

  it('resolves a self-contained schema, and refuses a reference or keyword it cannot enforce', () => {
    expect(validate(2, { $ref: '#/$defs/N', $defs: named })).toEqual([]);
    expect(validate(1, { $ref: '#/components/schemas/Missing' }))
      .toEqual(['$: $ref #/components/schemas/Missing names no schema']);
    expect(validate('x', { type: 'string', pattern: '^x$' }))
      .toEqual(['$: the schema uses pattern, not enforced']);
    expect(validate(1, { oneOf: [{ type: 'number' }, { type: 'integer' }] }))
      .toEqual(['$: matches 2 of the oneOf schemas, not one']);
  });
});

describe('the documents', () => {
  it('serve every resource in every language, each list and each row held to its schema', () => {
    for (const l of LOCALES) {
      for (const e of ENDPOINTS) {
        const doc = FILES[listPath(e.id, l)] as { lang: string; items: Record<string, string>[] };
        expect(validate(doc, listSchema(e.schema), SCHEMAS), `${l} ${e.id}`).toEqual([]);
        expect(doc.lang).toBe(l);
        if (!e.item) continue;
        for (const row of doc.items) {
          const one = FILES[itemPath(e.id, row[e.key], l)];
          expect(validate(one, itemSchema(e.item), SCHEMAS), `${l} ${e.id}/${row[e.key]}`)
            .toEqual([]);
        }
      }
    }
    expect(validate(FILES[`${API_ROOT}index.json`], SCHEMAS.Index, SCHEMAS)).toEqual([]);
  });

  it('hold every row of each registry, counted from the registry, never typed', () => {
    const count = (id: string) => (FILES[listPath(id, 'cs')] as { count: number }).count;
    expect(count('exercises')).toBe(EXERCISES.length);
    expect(count('thresholds')).toBe(Object.keys(THRESHOLD_FILES).length);
    expect(count('techniques')).toBe(TECHNIQUES.length);
    expect(count('glossary')).toBe(GLOSSARY.length);
    expect(count('plans')).toBe(PLANS.length);
    expect(count('changelog')).toBe(RELEASES.length);
    expect(count('routes')).toBe(ROUTES.length);
    const index = FILES[`${API_ROOT}index.json`] as { resources: { id: string; count: number;
      urls: Record<string, string> }[]; revision: string; version: string; mcp: unknown };
    expect(index.resources.map((r) => [r.id, r.count]))
      .toEqual(ENDPOINTS.map((e) => [e.id, count(e.id)]));
    expect(index).toMatchObject({ revision: META.sha, version: META.version,
      mcp: { command: MCP_COMMAND, tools: [...TOOL_NAMES] } });
    expect(index.resources[0].urls.en).toMatch(/\/api\/v1\/en\/exercises\.json$/);
  });

  it('carry a script and its thresholds for each scripted exercise, and the build in each file', () => {
    const push = (FILES[itemPath('exercises', 'pushups', 'en')] as { item: {
      script: { text: string }; thresholds: { name: string }[]; interface: unknown } }).item;
    expect(push.script.text).toBe(readFileSync('content/exercises/pushups.rhai', 'utf8'));
    expect(push.thresholds.map((t) => t.name)).toContain('PUSHUP_DOWN');
    const shadow = (FILES[itemPath('exercises', 'shadowbox', 'cs')] as { item: {
      script: unknown; interface: unknown } }).item;
    expect([shadow.script, shadow.interface]).toEqual([null, null]);
    for (const [path, doc] of Object.entries(FILES)) {
      if (path.endsWith('openapi.json')) continue;
      expect((doc as { revision: string }).revision, path).toBe(META.sha);
      const links = JSON.stringify(doc).match(/"links":\{[^}]*\}/g) ?? [];
      expect(links.filter((l) => /":"(?!https:\/\/)/.test(l)), path).toEqual([]);
    }
  });

  it('say a resource is extracted only when none of its sources holds Czech outside the catalogue',
    () => {
      expect(extracted(['src/a.ts'], { 'src/b.ts': 1 })).toBe(true);
      expect(extracted(['src/a.ts'], { 'src/a.ts': 3 })).toBe(false);
      expect(extracted(['src/kinds'], { 'src/kinds/x.ts': 3 })).toBe(false);
      expect(extracted(['src/analysis/techniques.ts'])).toBe(false);
      expect(extracted(['content/thresholds'])).toBe(true);
    });

  it('are written as files under the output, replacing an earlier build', () => {
    const out = mkdtempSync(join(tmpdir(), 'boxer-api-'));
    try {
      writeApi(out, { 'api/v1/x/y.json': { a: 1 } });
      writeApi(out, { 'api/v1/index.json': { b: 2 } });
      expect(JSON.parse(readFileSync(join(out, 'api/v1/index.json'), 'utf8'))).toEqual({ b: 2 });
      expect(() => readFileSync(join(out, 'api/v1/x/y.json'))).toThrow();
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  });
});

describe('the OpenAPI document', () => {
  const doc = openapi(META) as { openapi: string; info: { version: string };
    paths: Record<string, { get: { operationId: string; parameters?: { name: string }[];
      responses: Record<string, { content?: Record<string, { schema: Schema }> }> } }>;
    components: { schemas: Record<string, Schema> } };
  const schemas = doc.components.schemas;

  it('is OpenAPI 3.1 whose every reference resolves and every path names its parameters', () => {
    expect(doc.openapi).toBe('3.1.0');
    expect(doc.info.version).toBe(META.version);
    const refs = [...JSON.stringify(doc).matchAll(/"\$ref":"#\/components\/schemas\/(\w+)"/g)]
      .map((m) => m[1]);
    expect(refs.filter((r) => !schemas[r])).toEqual([]);
    const ids = Object.values(doc.paths).map((p) => p.get.operationId);
    expect(new Set(ids).size).toBe(ids.length);
    for (const [path, { get }] of Object.entries(doc.paths)) {
      const holes = [...path.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
      expect((get.parameters ?? []).map((p) => p.name), path).toEqual(holes);
      expect(get.responses[200].content!['application/json'].schema, path).toBeTruthy();
    }
  });

  it('describes exactly the files the site serves, each by the schema it gives', () => {
    const served = Object.keys(FILES).map((p) => `/${p}`);
    const pattern = (path: string) => new RegExp(`^${path.replace(/\{\w+\}/g, '[^/]+')}$`);
    for (const file of served) {
      const matching = Object.keys(doc.paths).filter((p) => pattern(p).test(file));
      expect(matching, file).toHaveLength(1);
      const schema = doc.paths[matching[0]].get.responses[200].content!['application/json']
        .schema;
      expect(validate(FILES[file.slice(1)], schema, schemas), file).toEqual([]);
    }
    for (const path of Object.keys(doc.paths)) {
      expect(served.some((f) => pattern(path).test(f)), path).toBe(true);
    }
  });

  it('marks every path with the features its resource serves (x-features)', () => {
    const marks = (path: string) => (doc.paths[path].get as { 'x-features'?: string[] })[
      'x-features'];
    expect(marks(`/${API_ROOT}index.json`)).toEqual(CATALOGUE_FEATURES);
    expect(marks(`/${API_ROOT}openapi.json`)).toEqual(CATALOGUE_FEATURES);
    for (const e of ENDPOINTS) {
      expect(marks(`/${listPath(e.id, '{lang}')}`), e.id).toEqual(e.features);
      if (e.item) expect(marks(`/${API_ROOT}{lang}/${e.id}/{${e.key}}.json`)).toEqual(e.features);
    }
  });
});

describe('the features the API serves', () => {
  it('name feature records that exist, and every resource serves at least one', () => {
    const ids = new Set(featureRecords(process.cwd()).map((f) => f.id));
    for (const e of ENDPOINTS) {
      expect(e.features.length, e.id).toBeGreaterThan(0);
      expect(e.features.filter((f) => !ids.has(f)), e.id).toEqual([]);
    }
    expect([...CATALOGUE_FEATURES, ...REPLAY_FEATURES].filter((f) => !ids.has(f))).toEqual([]);
  });

  it('are inherited by each resource\'s MCP tools, and said in each tool\'s _meta', () => {
    const served = Object.fromEntries(toolDefinitions().map((t) => [t.name,
      t._meta[FEATURES_META]]));
    expect(served.boxer_catalogue).toEqual(CATALOGUE_FEATURES);
    expect(served.boxer_replay_score).toEqual(REPLAY_FEATURES);
    for (const e of ENDPOINTS) {
      expect(served[`boxer_${e.id}`]).toEqual(e.features);
      if (e.item) expect(served[`boxer_${e.id}_get`]).toEqual(e.features);
    }
  });
});

describe('the MCP tools', () => {
  it('are named <product>_<resource>[_verb], each output schema self-contained', () => {
    const tools = toolDefinitions(['demo']);
    expect(tools.map((t) => t.name)).toEqual([...TOOL_NAMES]);
    expect(new Set(TOOL_NAMES).size).toBe(TOOL_NAMES.length);
    expect(TOOL_NAMES.every((n) => /^boxer_[a-z]+(_[a-z]+)*$/.test(n))).toBe(true);
    expect(Object.keys(toolRoutes()).sort()).toEqual([...TOOL_NAMES].sort());
    for (const t of tools) {
      expect(JSON.stringify(t.outputSchema), t.name).not.toContain('#/components/');
      expect(t.inputSchema.type).toBe('object');
    }
    expect(selfContained({ $ref: '#/components/schemas/Index' }).$ref).toBe('#/$defs/Index');
    expect(tools.at(-1)!.inputSchema).toMatchObject({ properties: { fixture: { enum: ['demo'] } } });
  });
});

describe('the MCP server', () => {
  const fixtures = ['demo', 'squats'];
  const host: McpHost = { version: META.version, files: async () => FILES, replay: scoreTrace,
    fixtures, fixture: TRACE };
  const server = createMcp(host);
  let id = 0;
  const ask = async (method: string, params?: Record<string, unknown>) =>
    (await server.handle({ jsonrpc: '2.0', id: ++id, method, params }))! as {
      result?: Record<string, unknown>; error?: { code: number; message: string; data?: unknown } };
  const call = async (name: string, args: Record<string, unknown> = {}) =>
    (await ask('tools/call', { name, arguments: args })).result as { isError: boolean;
      structuredContent?: Record<string, unknown>; content: { text: string }[] };
  const errorOf = (r: { content: { text: string }[] }) =>
    (JSON.parse(r.content[0].text) as { error: { code: string; message: string } }).error;

  it('initialises with tools and resources, answers a ping and leaves notifications unanswered',
    async () => {
      expect((await ask('initialize', { protocolVersion: PROTOCOL_VERSION })).result).toMatchObject({
        protocolVersion: PROTOCOL_VERSION, serverInfo: { name: 'boxer', version: META.version },
        capabilities: { tools: {}, resources: {} } });
      expect((await ask('ping')).result).toEqual({});
      expect(await server.handle({ jsonrpc: '2.0', method: 'notifications/initialized' }))
        .toBeNull();
      expect((await ask('tools/list')).result!.tools).toEqual(server.tools);
    });

  it('answers every tool with what its output schema promises', async () => {
    for (const t of server.tools) {
      const args: Record<string, unknown> = t.name === 'boxer_replay_score' ? { fixture: 'demo' }
        : t.name.endsWith('_get') ? { id: t.name.startsWith('boxer_kinds') ? 'exercise'
          : 'pushups' } : {};
      const r = await call(t.name, args);
      expect(r.isError, t.name).toBe(false);
      expect(validate(r.structuredContent, t.outputSchema), t.name).toEqual([]);
      expect(JSON.parse(r.content[0].text)).toEqual(r.structuredContent);
    }
  });

  it('filters a list by its key, by words and by length, in the language asked', async () => {
    const one = await call('boxer_exercises', { id: 'squats', lang: 'cs' });
    expect(one.structuredContent).toMatchObject({ lang: 'cs', count: 1, total: EXERCISES.length,
      items: [{ id: 'squats' }] });
    const words = await call('boxer_glossary', { q: 'JAB', limit: 2 });
    const items = words.structuredContent!.items as unknown[];
    expect(items.length).toBeGreaterThan(0);
    expect(items.length).toBeLessThanOrEqual(2);
    expect(items.every((x) => JSON.stringify(x).toLowerCase().includes('jab'))).toBe(true);
    const release = RELEASES[0].version;
    expect((await call('boxer_changelog', { id: release })).structuredContent!.items)
      .toMatchObject([{ version: release }]);
  });

  it('refuses arguments its schema does not allow and a row that does not exist', async () => {
    expect(errorOf(await call('boxer_exercises', { lang: 'de' })).code).toBe('invalid_argument');
    expect(errorOf(await call('boxer_exercises', { limit: 0 })).message).toContain('below 1');
    expect(errorOf(await call('boxer_exercises_get', {})).message).toContain('id is required');
    const missing = errorOf(await call('boxer_exercises_get', { id: 'burpees' }));
    expect(missing.code).toBe('not_found');
    expect(missing.message).toContain('pushups');
    const both = await call('boxer_replay_score', { fixture: 'demo', trace: {} });
    expect([both.isError, errorOf(both).code]).toEqual([true, 'invalid_argument']);
    expect(errorOf(await call('boxer_replay_score', {})).code).toBe('invalid_argument');
    expect(errorOf(await call('boxer_replay_score', { trace: { format: 'x' } })).code)
      .toBe('invalid_trace');
    expect(errorOf(await call('boxer_replay_score', { fixture: 'nope' })).code)
      .toBe('invalid_argument');
  });

  it('scores a supplied trace as the replay harness does, from counts to false starts', async () => {
    const r = await call('boxer_replay_score', { trace: TRACE('squats') });
    const report = r.structuredContent as { byExercise: Record<string, { recall: number }>;
      frames: number; falseStarts: number };
    expect(validate(report, REPORT_SCHEMA)).toEqual([]);
    expect(report.byExercise.squats.recall).toBe(1);
    expect(report.falseStarts).toBe(0);
    expect(report.frames).toBe((TRACE('squats') as { frames: unknown[] }).frames.length);
  });

  it('errs as JSON-RPC on an unknown tool, method or resource, and on a failing host', async () => {
    const tool = await ask('tools/call', { name: 'boxer_nope' });
    expect(tool.error).toMatchObject({ code: -32602, data: { code: 'unknown_tool' } });
    expect((await ask('tools/call')).error!.code).toBe(-32602);
    expect((await ask('sampling/createMessage')).error!.code).toBe(-32601);
    expect((await ask('resources/read', { uri: 'boxer://api/v1/xx.json' })).error!.code)
      .toBe(-32002);
    expect((await ask('resources/read')).error!.code).toBe(-32002);
    const broken = createMcp({ ...host, files: () => { throw new Error('no build'); } });
    const r = await broken.handle({ jsonrpc: '2.0', id: 1, method: 'tools/call',
      params: { name: 'boxer_catalogue' } });
    expect(r).toMatchObject({ error: { code: -32603, message: 'no build' } });
    const odd = createMcp({ ...host, files: () => { throw 'plain'; } });
    expect(await odd.handle({ jsonrpc: '2.0', id: 2, method: 'resources/list' }))
      .toMatchObject({ error: { code: -32603, message: 'plain' } });
  });

  it('lists every file as a resource and reads it back as the site serves it', async () => {
    const list = (await ask('resources/list')).result!.resources as { uri: string }[];
    expect(list).toHaveLength(Object.keys(FILES).length);
    const uri = `${RESOURCE_SCHEME}${API_ROOT}index.json`;
    expect(list.map((r) => r.uri)).toContain(uri);
    const read = (await ask('resources/read', { uri })).result!.contents as { text: string }[];
    expect(JSON.parse(read[0].text)).toMatchObject({ api: API_ID });
    expect((await ask('resources/templates/list')).result!.resourceTemplates)
      .toMatchObject([{ uriTemplate: `${RESOURCE_SCHEME}${API_ROOT}{lang}/{resource}.json` }]);
  });

  it('reads lines: one reply per request, none for a blank line, a parse error for junk',
    async () => {
      expect(await server.reply('   ')).toBeNull();
      expect(JSON.parse((await server.reply('{nope'))!)).toMatchObject({ id: null,
        error: { code: -32700 } });
      expect(await server.reply('{"jsonrpc":"2.0","method":"notifications/cancelled"}')).toBeNull();
      expect(JSON.parse((await server.reply('{"jsonrpc":"2.0","id":"a","method":"ping"}'))!))
        .toEqual({ jsonrpc: '2.0', id: 'a', result: {} });
    });
});

describe('the replay of a trace', () => {
  it('refuses what is not a trace, naming what is missing', () => {
    expect(() => scoreTrace(null)).toThrow('a trace is a JSON object');
    expect(() => scoreTrace({ format: 'boxer.trace/v1' })).toThrow('joints, labels and frames');
    expect(() => scoreTrace({ format: 'x', joints: [], labels: [], frames: [] }))
      .toThrow('not a boxer.trace/v1 trace');
  });
});
