import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { afterAll, describe, expect, it } from 'vitest';
import { PROTOCOL_VERSION } from '../../src/api/mcp';
import { TOOL_NAMES } from '../../src/api/tools';
import { validate } from '../../src/api/validate';
import { EXERCISES } from '../../src/vision/types';

// The MCP server as a client starts it (docs/mcp.md): `node scripts/mcp.mjs`, JSON-RPC over its
// stdin and stdout, one message per line. The documents it answers from are built by
// scripts/api.mjs in both languages, as the site's build writes them.

const child = spawn(process.execPath, ['scripts/mcp.mjs'], { stdio: ['pipe', 'pipe', 'pipe'] });
const replies = new Map<number, (r: Record<string, unknown>) => void>();
const stdout: string[] = [];
createInterface({ input: child.stdout }).on('line', (line) => {
  stdout.push(line);
  const r = JSON.parse(line) as { id: number };
  replies.get(r.id)?.(r);
});
let stderr = '';
child.stderr.on('data', (d) => {
  stderr += String(d);
});
let next = 0;
function send(method: string, params?: unknown): Promise<Record<string, any>> {
  const id = ++next;
  return new Promise((resolve) => {
    replies.set(id, resolve);
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
  });
}

afterAll(() => {
  child.kill();
});

describe('the MCP server over stdio', () => {
  it('initialises, lists its tools and answers them from the built documents', async () => {
    const init = await send('initialize', { protocolVersion: PROTOCOL_VERSION, capabilities: {},
      clientInfo: { name: 'test', version: '0' } });
    expect(init.result).toMatchObject({ protocolVersion: PROTOCOL_VERSION,
      serverInfo: { name: 'boxer' } });
    child.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
    const { tools } = (await send('tools/list')).result as { tools: { name: string;
      outputSchema: Record<string, unknown> }[] };
    expect(tools.map((t) => t.name)).toEqual([...TOOL_NAMES]);
    const replay = tools.find((t) => t.name === 'boxer_replay_score')!;
    const listed = await send('tools/call', { name: 'boxer_exercises', arguments: { lang: 'en' } });
    const out = listed.result.structuredContent as { count: number; items: { name: string }[] };
    expect(out.count).toBe(EXERCISES.length);
    // The English tree is evaluated in English: the names are the catalogue's English.
    expect(out.items.map((x) => x.name)).toContain('Push-ups');
    const cs = await send('tools/call', { name: 'boxer_exercises_get',
      arguments: { id: 'pushups', lang: 'cs' } });
    expect(cs.result.structuredContent.item.name).toBe('Kliky');
    const scored = await send('tools/call', { name: 'boxer_replay_score',
      arguments: { fixture: 'squats' } });
    expect(validate(scored.result.structuredContent, replay.outputSchema)).toEqual([]);
    expect(scored.result.structuredContent.byExercise.squats.recall).toBe(1);
    const trace = JSON.parse(readFileSync('tests/fixtures/traces/demo.trace.json', 'utf8'));
    const sent = await send('tools/call', { name: 'boxer_replay_score', arguments: { trace } });
    expect(sent.result.structuredContent.byExercise.pushups.recall).toBe(1);
  }, 120_000);

  it('serves every file as a resource, and answers junk with a parse error', async () => {
    const { resources } = (await send('resources/list')).result as { resources: { uri: string }[] };
    expect(resources.map((r) => r.uri)).toContain('boxer://api/v1/openapi.json');
    const read = await send('resources/read', { uri: 'boxer://api/v1/en/routes.json' });
    expect(JSON.parse(read.result.contents[0].text)).toMatchObject({ lang: 'en',
      resource: 'routes' });
    const before = stdout.length;
    child.stdin.write('not json\n');
    await send('ping');
    expect(JSON.parse(stdout[before])).toMatchObject({ id: null, error: { code: -32700 } });
    expect(stdout.every((l) => l.startsWith('{"jsonrpc":"2.0"')), stderr).toBe(true);
  }, 60_000);

  it('exits when its input closes', async () => {
    const code = new Promise((resolve) => child.on('exit', resolve));
    child.stdin.end();
    expect(await code).toBe(0);
  }, 30_000);
});
