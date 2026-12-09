#!/usr/bin/env node
// Rule project.nda-never-named: no client or person under a non-disclosure agreement is named in
// this public repository: not in a tracked file, not in the built site, not in a commit message,
// not in the patch of a commit about to be published (#97): a name one commit adds and a later one
// removes leaves the tree clean and stays in the remote's history. The patches judged are those of
// `--range` (default origin/main..HEAD, when origin/main exists; else the run says it skipped
// them); only added lines count, so a commit that removes a name passes. The list lives outside
// the repository (korczis.github.io ADR 0006): the env NDA_DENYLIST (CI secret, one name per
// line) or ~/.config/korczis-hub/nda-denylist.txt. A finding names the file and line, or the
// commit and a count, never the name it matched.
//
// usage: node scripts/gates/nda.mjs [--root <dir>] [--list <file>] [--range <a..b>] [--optional]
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

const matcher = (list) =>
  new RegExp(list.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'i');

/** The range whose patches a push publishes: origin/main..HEAD when origin/main exists. */
export function range(run) {
  const base = run(['git', 'rev-parse', '--verify', '--quiet', 'origin/main']);
  return base.status === 0 ? 'origin/main..HEAD' : null;
}

/** Each commit of `span` whose added lines (paths included) hold a name: its sha and a count. */
export function patches(list, span, run) {
  const pattern = matcher(list);
  const log = run(['git', 'log', '-p', '--no-color', '--no-ext-diff', '--format=%x00%H', span]);
  if (log.status !== 0) {
    return [{ path: `range ${span}`, message: 'its patches could not be read' }];
  }
  const findings = [];
  for (const entry of log.stdout.split('\0').slice(1)) {
    const [sha, ...lines] = entry.split('\n');
    const hits = lines.filter((l) => l.startsWith('+') && pattern.test(l)).length;
    if (!hits) continue;
    findings.push({ path: `commit ${sha.slice(0, 12)}`, message: `a protected name on ${hits} `
      + 'added line(s) of its patch' });
  }
  return findings;
}

export function check(root, list, run = shell(root), span = null) {
  const findings = [];
  const pattern = matcher(list);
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
  return span ? [...findings, ...patches(list, span, run)] : findings;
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
  const run = shell(root);
  const span = arg('--range') ?? range(run);
  if (!span) console.error('nda: patches not judged, no origin/main to compare HEAD with');
  const judged = span ? `, nor in the patches of ${span}` : '';
  return report('nda', check(root, list, run, span),
    `no protected name among ${list.length} entries${judged}`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(main(process.argv.slice(2)));
}
