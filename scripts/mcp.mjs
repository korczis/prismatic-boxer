#!/usr/bin/env node
// The MCP server of BoxER over stdio (docs/mcp.md, ADR 0015): one JSON-RPC message per line in,
// one per line out. The protocol is src/api/mcp.ts; the documents are those the site serves under
// api/v1/ (scripts/api.mjs builds them, here on the first request that needs them); the replay
// runs src/api/replay.ts on the kernel in public/wasm/ (`node scripts/wasm.mjs --fetch` gets it
// without Rust). Logs go to stderr: stdout carries only the protocol.
//
//   node scripts/mcp.mjs                 serve on stdin/stdout
//   claude mcp add boxer -- node /path/to/prismatic-boxer/scripts/mcp.mjs
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { buildApi, ROOT } from './api.mjs';
import { buildInfo } from './release/build-info.mjs';
import { openLoader } from './readme/load.mjs';

const TRACES = 'tests/fixtures/traces';
const fixtures = readdirSync(join(ROOT, TRACES)).filter((f) => f.endsWith('.trace.json'))
  .map((f) => f.replace(/\.trace\.json$/, '')).sort();

let built;
const files = () => (built ??= buildApi(ROOT).then((b) => b.files));
let loader;
const modules = async () => {
  loader ??= openLoader(ROOT);
  const l = await loader;
  return { mcp: await l.load('/src/api/mcp.ts'), replay: await l.load('/src/api/replay.ts') };
};

const { mcp, replay } = await modules();
const server = mcp.createMcp({
  version: buildInfo(ROOT).version,
  files,
  replay: (trace) => replay.scoreTrace(trace),
  fixtures,
  fixture: (name) => JSON.parse(readFileSync(join(ROOT, TRACES, `${name}.trace.json`), 'utf8')),
});

// Replies keep the order of the requests: each waits for the one before it.
let queue = Promise.resolve();
const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
lines.on('line', (line) => {
  queue = queue.then(async () => {
    const out = await server.reply(line);
    if (out) process.stdout.write(`${out}\n`);
  }).catch((e) => console.error(`mcp: ${e.stack ?? e}`));
});
lines.on('close', () => {
  void queue.then(async () => {
    await (await loader)?.close();
    process.exit(0);
  });
});
