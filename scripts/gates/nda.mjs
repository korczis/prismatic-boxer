#!/usr/bin/env node
// Rule project.nda-never-named: no client or person under a non-disclosure agreement is named in
// this public repository: not in a tracked file, not in the built site, not in a commit message.
// The list lives outside the repository (korczis.github.io ADR 0006): the env NDA_DENYLIST (CI
// secret, one name per line) or ~/.config/korczis-hub/nda-denylist.txt. A finding names the file
// and line, never the name it matched.
//
// usage: node scripts/gates/nda.mjs [--root <dir>] [--list <file>] [--optional]
//        exit 0 clean, 1 a match, 12 no list to judge with (0 with --optional, said in the run)
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { read, report, ROOT, shell, walk } from './lib.mjs';

export const LIST = join(homedir(), '.config/korczis-hub/nda-denylist.txt');
const TEXT = /\.(md|ts|mjs|js|json|ya?ml|html|css|txt|svg|toml)$/;

export function names(text) {
  return text.split('\n').map((s) => s.trim()).filter((s) => s.length >= 3 && !s.startsWith('#'));
}

export function check(root, list, run = shell(root)) {
  const findings = [];
  const escape = (n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(list.map(escape).join('|'), 'i');
  const tracked = run(['git', 'ls-files']);
  const files = tracked.status === 0
    ? tracked.stdout.split('\n').filter((f) => TEXT.test(f) && existsSync(join(root, f)))
    : walk(root, '', (f) => TEXT.test(f));
  const built = existsSync(join(root, 'dist')) ? walk(root, 'dist', (f) => TEXT.test(f)) : [];
  for (const f of [...files, ...built]) {
    read(root, f).split('\n').forEach((l, i) => {
      if (pattern.test(l)) findings.push({ path: f, line: i + 1, message: 'a protected name' });
    });
  }
  const log = run(['git', 'log', '--format=%H %B%x00']);
  for (const entry of log.status === 0 ? log.stdout.split('\0') : []) {
    const sha = entry.trim().slice(0, 12);
    if (!sha || !pattern.test(entry)) continue;
    findings.push({ path: `commit ${sha}`, message: 'a protected name' });
  }
  return findings;
}

export function main(argv, env = process.env) {
  const arg = (k) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : null);
  const root = arg('--root') ?? ROOT;
  const file = arg('--list') ?? LIST;
  const text = env.NDA_DENYLIST || (existsSync(file) ? readFileSync(file, 'utf8') : '');
  const list = names(text);
  if (!list.length) {
    const why = 'nda: not judged, no denylist (set the secret NDA_DENYLIST, or keep '
      + `${file} on this machine)`;
    console.error(why);
    return argv.includes('--optional') ? 0 : 12;
  }
  return report('nda', check(root, list), `no protected name among ${list.length} entries`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(main(process.argv.slice(2)));
}
