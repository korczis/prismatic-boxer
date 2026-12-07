#!/usr/bin/env node
// The semver gate (rule project.semver-enforced, ADR 0013): the version the trunk declares and
// the tags it was released under follow Semantic Versioning and the conventional commits.
// Every finding names its fault:
//
//   version-not-semver   package.json's version is not a semantic version
//   changelog-mismatch   CHANGELOG.md's top section is not `## v<package.json version> — <date>`
//   tag-not-semver       a tag is not vX.Y.Z
//   tags-not-monotonic   a higher version is tagged on a commit that does not contain the lower
//   version-skips        a version is not the next major, minor or patch of the one before
//   bump-too-small       a version raises less than the commits of its range demand
//   version-behind-tag   package.json declares less than the newest tag HEAD contains
//
// The pending release (package.json above the newest tag) is judged against the commits since
// that tag; each tag against the commits since the tag before it.
//
// usage: node scripts/gates/semver.mjs [--root <dir>]   0 holds, 1 refused
//        node scripts/gates/semver.mjs --self-test       proves every fault above is refused,
//                                                        on fixture repositories; 0 proved
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  bumpBetween, commitsIn, compare, git, merged, parse, rank, releaseTags, required, tags, TAG,
} from '../release/lib.mjs';
import { read, report, ROOT } from './lib.mjs';

/** `## v1.2.0 — 2026-12-08`: the heading every CHANGELOG section starts with. */
export const HEADING = /^## v(\S+) — (\d{4}-\d{2}-\d{2})$/;

/** The version and heading of CHANGELOG.md's newest section, or null when it has none. */
export function topSection(text) {
  const line = text.split('\n').find((l) => l.startsWith('## '));
  if (!line) return null;
  const m = HEADING.exec(line);
  return { line, version: m?.[1] ?? null };
}

export function check(root, run = git(root)) {
  const findings = [];
  const refuse = (fault, path, message) => findings.push({ fault, path,
    message: `${fault}: ${message}` });
  const declared = JSON.parse(read(root, 'package.json')).version;
  const valid = !!parse(declared ?? '') && !String(declared).startsWith('v');
  if (!valid) refuse('version-not-semver', 'package.json', `"${declared}" is not X.Y.Z`);

  const log = join(root, 'CHANGELOG.md');
  const top = existsSync(log) ? topSection(read(root, 'CHANGELOG.md')) : null;
  if (!top || top.version !== declared) {
    refuse('changelog-mismatch', 'CHANGELOG.md', top
      ? `the top section "${top.line}" is not "## v${declared} — <YYYY-MM-DD>"`
      : `no section "## v${declared} — <YYYY-MM-DD>"`);
  }

  const all = tags(run);
  for (const t of all.filter((x) => !TAG.test(x))) refuse('tag-not-semver', t, 'not vX.Y.Z');
  const released = releaseTags(all);
  const judge = (from, to, head, path) => {
    const step = bumpBetween(from, to);
    if (step === null) {
      return refuse('version-skips', path,
        `${to} is not the next major, minor or patch of ${from}`);
    }
    const needed = required(commitsIn(`${from}..${head}`, run));
    if (rank(step) < rank(needed)) {
      refuse('bump-too-small', path, `${from} -> ${to} is a ${step}; the commits since ${from} `
        + `demand a ${needed}`);
    }
  };
  released.forEach((t, i) => {
    if (i === 0) return;
    const before = released[i - 1];
    if (run(['merge-base', '--is-ancestor', before, t]) === null) {
      refuse('tags-not-monotonic', t, `${t} is tagged on a commit that does not contain ${before}`);
    }
    judge(before, t, t, t);
  });

  const last = merged(run).at(-1);
  if (valid && last) {
    const order = compare(declared, last);
    if (order < 0) refuse('version-behind-tag', 'package.json', `${declared} is below ${last}`);
    if (order > 0) judge(last, declared, 'HEAD', 'package.json');
  }
  return findings;
}

/** Git in a fixture repository: its own identity, no hooks, no signing; throws on failure. */
export const fixtureGit = (root) => (...args) => {
  const env = { ...process.env, GIT_AUTHOR_NAME: 'fixture', GIT_AUTHOR_EMAIL: 'f@example.com',
    GIT_COMMITTER_NAME: 'fixture', GIT_COMMITTER_EMAIL: 'f@example.com' };
  const r = spawnSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false',
    '-c', 'tag.gpgsign=false', ...args], { cwd: root, env, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout;
};

/**
 * A fixture repository: `commits` in order, each optionally tagged, then package.json and
 * CHANGELOG.md declaring `version` (CHANGELOG's top section `changelog`, default the version).
 */
export function fixture({ commits, version, changelog = version }) {
  const root = mkdtempSync(join(tmpdir(), 'boxer-semver-'));
  const g = fixtureGit(root);
  g('init', '-q');
  for (const c of commits) {
    g('commit', '-q', '--allow-empty', '-m', c.subject, ...(c.body ? ['-m', c.body] : []));
    for (const t of [c.tag ?? []].flat()) g('tag', t);
  }
  writeFileSync(join(root, 'package.json'), JSON.stringify({ version }));
  writeFileSync(join(root, 'CHANGELOG.md'), `# Changelog\n\n## v${changelog} — 2026-12-08\n`);
  return root;
}

const HISTORY = [
  { subject: 'feat: the first', tag: 'v1.0.0' },
  { subject: 'fix(x): a fix', tag: 'v1.0.1' },
  { subject: 'feat(y): a feature' },
];

/** Each fault, a repository that commits it, and the faults it must be refused with. */
export const CASES = [
  { name: 'holds', faults: [], repo: { commits: HISTORY, version: '1.1.0' } },
  { name: 'version-not-semver', faults: ['version-not-semver'],
    repo: { commits: HISTORY, version: '1.1' } },
  { name: 'changelog-mismatch', faults: ['changelog-mismatch'],
    repo: { commits: HISTORY, version: '1.1.0', changelog: '1.0.1' } },
  { name: 'tag-not-semver', faults: ['tag-not-semver', 'tag-not-semver'],
    repo: { commits: [{ ...HISTORY[0], tag: ['v1.0.0', 'release-1', 'v1.0'] },
      ...HISTORY.slice(1)], version: '1.1.0' } },
  { name: 'tags-not-monotonic', faults: ['tags-not-monotonic'],
    repo: { commits: [{ subject: 'feat: a', tag: 'v1.1.0' },
      { subject: 'fix: b', tag: 'v1.0.0' }], version: '1.1.0' } },
  { name: 'version-skips', faults: ['version-skips'],
    repo: { commits: HISTORY, version: '1.3.0' } },
  { name: 'bump-too-small (pending)', faults: ['bump-too-small'],
    repo: { commits: HISTORY, version: '1.0.2' } },
  { name: 'bump-too-small (tagged, breaking)', faults: ['bump-too-small'],
    repo: { commits: [...HISTORY.slice(0, 2), { subject: 'feat!: drop the old journal',
      tag: 'v1.1.0' }], version: '1.1.0' } },
  { name: 'bump-too-small (BREAKING CHANGE footer)', faults: ['bump-too-small'],
    repo: { commits: [...HISTORY.slice(0, 2), { subject: 'refactor: storage',
      body: 'BREAKING CHANGE: old journals are not read' }], version: '1.0.2' } },
  { name: 'version-behind-tag', faults: ['version-behind-tag'],
    repo: { commits: HISTORY, version: '1.0.0' } },
];

/** Runs every case; the names of the cases whose faults differ from what the gate reports. */
export function selfTest(cases = CASES) {
  const wrong = [];
  for (const c of cases) {
    const root = fixture(c.repo);
    try {
      const got = check(root).map((f) => f.fault).sort();
      if (JSON.stringify(got) !== JSON.stringify([...c.faults].sort())) {
        wrong.push(`${c.name}: expected [${c.faults}] got [${got}]`);
      }
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }
  return wrong;
}

export function main(argv) {
  if (argv.includes('--self-test')) {
    const wrong = selfTest();
    for (const w of wrong) console.error(w);
    if (wrong.length) {
      console.error('semver --self-test: the gate does not refuse what it must');
      return 1;
    }
    console.log(`semver --self-test: ${CASES.length - 1} faulty repositories refused by name, `
      + 'a clean one holds');
    return 0;
  }
  const at = argv.indexOf('--root');
  const root = at >= 0 ? argv[at + 1] : ROOT;
  return report('semver', check(root), 'the version and the tags follow the commits');
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(main(process.argv.slice(2)));
}
