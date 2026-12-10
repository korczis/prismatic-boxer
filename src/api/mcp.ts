/**
 * The MCP server (docs/mcp.md, ADR 0015): JSON-RPC 2.0 over stdio, one message per line, the
 * protocol revision of the owner's other servers (algoglyph). It answers from the same documents
 * the site serves under `api/v1/` (src/api/documents.ts), so a tool and a file never disagree:
 * the tools of src/api/tools.ts, and every file as a resource `boxer://api/v1/...`. The replay
 * tool runs a trace through the app's coach. scripts/mcp.mjs connects this to a process's stdio.
 *
 * A refusal of a tool's arguments is a tool result with `isError: true` whose text is
 * `{"error": {code, message}}`; a tool or method that does not exist is a JSON-RPC error.
 */
import { LOCALES, type Locale } from '../i18n/scheme.mjs';
import type { ApiFiles } from './documents';
import { API_ROOT, ENDPOINTS, itemPath, listPath } from './schema';
import { toolDefinitions, toolRoutes, type ToolDefinition } from './tools';
import { validate } from './validate';

/** The protocol revision spoken (structured tool output, output schemas). */
export const PROTOCOL_VERSION = '2025-06-18';
/** The scheme of a file's resource URI: `boxer://api/v1/en/exercises.json`. */
export const RESOURCE_SCHEME = 'boxer://';

/** What the server answers from. */
export interface McpHost {
  /** The build's version, for serverInfo. */
  version: string;
  /** Every file of the API, by path under the site's base (index, OpenAPI, both languages). */
  files(): Promise<ApiFiles> | ApiFiles;
  /** The score of a trace (src/replay/score.ts); throws on a document that is not a trace. */
  replay(trace: unknown): Promise<unknown> | unknown;
  /** The committed traces a replay may name, and one of them by name. */
  fixtures: readonly string[];
  fixture(name: string): unknown;
}

type Id = string | number | null;
interface Message { jsonrpc?: string; id?: Id; method?: string; params?: Record<string, unknown> }
type Reply = { jsonrpc: '2.0'; id: Id } & ({ result: unknown } | { error: RpcError });
interface RpcError { code: number; message: string; data?: unknown }

class Refusal extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
  }
}

const INSTRUCTIONS = 'Prismatic BoxER, a training diary that recognises exercises from the '
  + 'camera, offline. The tools read its registries (exercises with their Rhai scripts and '
  + 'thresholds, techniques, glossary, plans, academy, changelog, entity kinds, routes) as the '
  + 'site serves them under api/v1/, in Czech (cs) or English (en); boxer_replay_score scores a '
  + 'pose trace with the coach the app ships. Start with boxer_catalogue.';

/** A server over `host`: `handle` answers one message, `null` for a notification. */
export function createMcp(host: McpHost) {
  const tools = toolDefinitions(host.fixtures);
  const byName = new Map<string, ToolDefinition>(tools.map((t) => [t.name, t]));
  const routes = toolRoutes();

  const ok = (result: unknown) => ({ content: [{ type: 'text', text: JSON.stringify(result) }],
    structuredContent: result, isError: false });
  const refused = (code: string, message: string) => ({
    content: [{ type: 'text', text: JSON.stringify({ error: { code, message } }) }],
    isError: true });

  async function run(name: string, args: Record<string, unknown>): Promise<unknown> {
    const route = routes[name];
    const files = await host.files();
    const lang = (args.lang ?? 'en') as Locale;
    if (name === 'boxer_catalogue') return files[`${API_ROOT}index.json`];
    if (name === 'boxer_replay_score') {
      if (('trace' in args) === ('fixture' in args)) {
        throw new Refusal('invalid_argument', 'give exactly one of trace and fixture');
      }
      const trace = 'fixture' in args ? host.fixture(String(args.fixture)) : args.trace;
      try {
        return await host.replay(trace);
      } catch (e) {
        throw new Refusal('invalid_trace', (e as Error).message);
      }
    }
    const endpoint = ENDPOINTS.find((e) => e.id === route.endpoint)!;
    if (route.get) {
      const doc = files[itemPath(endpoint.id, String(args.id), lang)];
      if (doc) return doc;
      const rows = (files[listPath(endpoint.id, lang)] as { items: Record<string, unknown>[] })
        .items.map((r) => String(r[endpoint.key]));
      throw new Refusal('not_found', `no ${endpoint.id} "${String(args.id)}"; one of: `
        + rows.join(', '));
    }
    const doc = files[listPath(endpoint.id, lang)] as { count: number;
      items: Record<string, unknown>[] };
    const q = typeof args.q === 'string' ? args.q.toLowerCase() : null;
    const items = doc.items
      .filter((r) => args.id === undefined || String(r[endpoint.key]) === args.id)
      .filter((r) => !q || JSON.stringify(r).toLowerCase().includes(q))
      .slice(0, typeof args.limit === 'number' ? args.limit : undefined);
    return { ...doc, count: items.length, total: doc.count, items };
  }

  async function call(params: Record<string, unknown>): Promise<unknown> {
    const name = String(params.name ?? '');
    const tool = byName.get(name);
    if (!tool) {
      throw { code: -32602, message: `unknown tool ${name}`, data: { code: 'unknown_tool',
        tools: [...byName.keys()] } } satisfies RpcError;
    }
    const args = (params.arguments ?? {}) as Record<string, unknown>;
    const wrong = validate(args, tool.inputSchema);
    if (wrong.length) return refused('invalid_argument', wrong.join('; '));
    try {
      return ok(await run(name, args));
    } catch (e) {
      if (e instanceof Refusal) return refused(e.code, e.message);
      throw e;
    }
  }

  async function read(params: Record<string, unknown>): Promise<unknown> {
    const uri = String(params.uri ?? '');
    const files = await host.files();
    const path = uri.startsWith(RESOURCE_SCHEME) ? uri.slice(RESOURCE_SCHEME.length) : '';
    if (!(path in files)) {
      throw { code: -32002, message: `resource not found: ${uri}`, data: { uri } } satisfies
        RpcError;
    }
    return { contents: [{ uri, mimeType: 'application/json',
      text: JSON.stringify(files[path]) }] };
  }

  async function answer(method: string, params: Record<string, unknown>): Promise<unknown> {
    switch (method) {
      case 'initialize':
        return {
          protocolVersion: PROTOCOL_VERSION,
          capabilities: { tools: { listChanged: false }, resources: { listChanged: false } },
          serverInfo: { name: 'boxer', title: 'Prismatic BoxER', version: host.version },
          instructions: INSTRUCTIONS,
        };
      case 'ping':
        return {};
      case 'tools/list':
        return { tools };
      case 'tools/call':
        return call(params);
      case 'resources/list':
        return { resources: Object.keys(await host.files()).sort().map((path) => ({
          uri: `${RESOURCE_SCHEME}${path}`, name: path.slice(API_ROOT.length),
          mimeType: 'application/json' })) };
      case 'resources/templates/list':
        return { resourceTemplates: [{
          uriTemplate: `${RESOURCE_SCHEME}${API_ROOT}{lang}/{resource}.json`,
          name: 'resource-list', mimeType: 'application/json',
          description: `A resource's list; lang: ${LOCALES.join(', ')}; resource: `
            + ENDPOINTS.map((e) => e.id).join(', '),
        }] };
      case 'resources/read':
        return read(params);
      default:
        throw { code: -32601, message: `method ${method} is not served` } satisfies RpcError;
    }
  }

  /** The reply to one message; null for a notification, which gets none. */
  async function handle(msg: Message): Promise<Reply | null> {
    if (msg.id === undefined) return null;
    const id = msg.id;
    try {
      return { jsonrpc: '2.0', id, result: await answer(String(msg.method), msg.params ?? {}) };
    } catch (e) {
      const error = (typeof e === 'object' && e !== null && 'code' in e
        && typeof (e as RpcError).code === 'number') ? e as RpcError
        : { code: -32603, message: (e as Error).message ?? String(e) };
      return { jsonrpc: '2.0', id, error };
    }
  }

  /** The line written for one line read: none for a blank line or a notification. */
  async function reply(line: string): Promise<string | null> {
    if (!line.trim()) return null;
    let msg: Message;
    try {
      msg = JSON.parse(line) as Message;
    } catch (e) {
      return JSON.stringify({ jsonrpc: '2.0', id: null,
        error: { code: -32700, message: `parse error: ${(e as Error).message}` } });
    }
    const r = await handle(msg);
    return r && JSON.stringify(r);
  }

  return { tools, handle, reply };
}
