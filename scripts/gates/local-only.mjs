#!/usr/bin/env node
// Rule project.user-data-stays-local: camera frames, landmarks and the journal never leave the
// device. The app's own code makes no network request: no fetch, XMLHttpRequest, WebSocket,
// EventSource or sendBeacon under src/, and nothing the page's policy cannot stop
// (RTCPeerConnection, new Worker, window.open), except a line that says why on itself or alone on the
// line above (`// network: <reason>`, e.g. loading the pose model from the same origin). The
// built site loads no script or stylesheet from another origin.
//
// usage: node scripts/gates/local-only.mjs [--root <dir>]   exit 0 holds, 1 refused
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { read, report, ROOT, walk } from './lib.mjs';

const NETWORK =
  /\bfetch\s*\(|\bXMLHttpRequest\b|\bnew\s+WebSocket\b|\bEventSource\b|\bsendBeacon\b/;
// What the page's policy (src/privacy/local.ts) does not stop: peer connections, workers loaded
// from a file, new windows.
const PAST_POLICY =
  /\b(webkit)?RTCPeerConnection\b|\bnew\s+(Shared)?Worker\b|\bwindow\s*\.\s*open\s*\(/;
const REASON = /\/\/\s*network:\s*(\S.*)?$/;
const TAG = /<(script|link)\b[^>]*>/gi;
const FOREIGN = /\b(src|href)=["']https?:\/\//i;
// A link that names an address without loading it: the canonical URL, alternates.
const NAMES_ONLY = /\brel=["'](canonical|alternate|me)["']/i;
const loadsForeign = (l) => (l.match(TAG) ?? [])
  .some((tag) => FOREIGN.test(tag) && !NAMES_ONLY.test(tag));

export function check(root) {
  const findings = [];
  for (const f of walk(root, 'src', (p) => /\.(ts|js|mjs)$/.test(p))) {
    const lines = read(root, f).split('\n');
    lines.forEach((l, i) => {
      const own = REASON.exec(l);
      const prev = i > 0 ? lines[i - 1] : '';
      const above = /^\s*\/\/\s*network:/.test(prev) ? REASON.exec(prev) : null;
      if (own && !own[1]) {
        findings.push({ path: f, line: i + 1, message: 'network marker without a reason' });
      }
      if (NETWORK.test(l) && !own?.[1] && !above?.[1]) {
        findings.push({ path: f, line: i + 1, message: 'a network request from the app' });
      }
      if (PAST_POLICY.test(l) && !own?.[1] && !above?.[1]) {
        findings.push({ path: f, line: i + 1, message: 'a way out the page policy does not stop' });
      }
    });
  }
  const dist = join(root, 'dist');
  if (existsSync(dist)) {
    for (const f of walk(root, 'dist', (p) => p.endsWith('.html'))) {
      read(root, f).split('\n').forEach((l, i) => {
        if (!loadsForeign(l)) return;
        findings.push({ path: f, line: i + 1, message: 'loads from another origin' });
      });
    }
  }
  return findings;
}

export function main(argv) {
  const at = argv.indexOf('--root');
  return report('local-only', check(at >= 0 ? argv[at + 1] : ROOT), 'no request leaves the device');
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(main(process.argv.slice(2)));
}
