#!/usr/bin/env node
// The semver gate (rule project.semver-enforced, ADR 0013): the version the trunk declares and
// the tags it was released under follow Semantic Versioning and the conventional commits.
// Every finding names its fault:
//
//   version-not-semver   package.json's version is not a plain X.Y.Z, the only thing a tag may be
//   changelog-mismatch   CHANGELOG.md's top section is not `## v<package.json version> — <date>`
//   tag-not-semver       a v* tag is not vX.Y.Z (other tags are not releases)
//   tags-not-monotonic   a higher version is tagged on a commit that does not contain the lower
//   version-skips        a version is not the next major, minor or patch of the one before
//   bump-too-small       a version raises less than the commits of its range demand
//   version-behind-tag   package.json declares less than the newest tag HEAD contains
//
// The pending release (package.json above the newest tag) is judged against the commits since
// that tag; each tag against the commits since the tag before it. A pending bump that is too
// small refuses the pull request that declares it (its version is not origin/main's) and the
// Release job (--release). Anywhere else it is work that landed after the declaration: a notice,
// so one stale declaration does not stop main and every other pull request.
//
// usage: node scripts/gates/semver.mjs [--root <dir>] [--release]   0 holds, 1 refused
//        node scripts/gates/semver.mjs --self-test       proves every fault above is refused,
//                                                        on fixture repositories; 0 proved
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  bumpBetween, commitsIn, compare, git, merged, rank, releaseTags, required, tags, TAG,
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

/** The version origin/main declares, or null when it cannot be read. */
function trunkVersion(run) {
  const pkg = run(['show', 'origin/main:package.json']);
  return pkg === null ? null : JSON.parse(pkg).version;
}

/** Every finding; one with `notice` is reported and does not refuse. */
export function check(root, run = git(root), release = false) {
  const findings = [];
  const refuse = (fault, path, message) => findings.push({ fault, path,
    message: `${fault}: ${message}` });
  const declared = JSON.parse(read(root, 'package.json')).version;
  const valid = TAG.test(`v${declared}`);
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
    if (order > 0) {
      judge(last, declared, 'HEAD', 'package.json');
      const small = findings.find((f) => f.fault === 'bump-too-small' && f.path === 'package.json');
      if (small && !release && trunkVersion(run) === declared) small.notice = true;
    }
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
 * A body may be a function of the shas so far. The repository is its own `origin`.
 */
export function fixture({ commits, version, changelog = version }) {
  const root = mkdtempSync(join(tmpdir(), 'boxer-semver-'));
  const g = fixtureGit(root);
  g('init', '-q');
  g('remote', 'add', 'origin', root);
  const shas = [];
  for (const c of commits) {
    const body = typeof c.body === 'function' ? c.body(shas) : c.body;
    g('commit', '-q', '--allow-empty', '-m', c.subject, ...(body ? ['-m', body] : []));
    shas.push(g('rev-parse', 'HEAD').trim());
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
  { name: 'holds (a tag that is no release)', faults: [],
    repo: { commits: [{ ...HISTORY[0], tag: ['v1.0.0', 'backup/x'] }, ...HISTORY.slice(1)],
      version: '1.1.0' } },
  { name: 'holds (a reverted breaking change)', faults: [],
    repo: { commits: [...HISTORY, { subject: 'feat!: oops' }, { subject: 'Revert "feat!: oops"',
      body: (shas) => `This reverts commit ${shas.at(-1)}.` }], version: '1.1.0' } },
  { name: 'version-not-semver', faults: ['version-not-semver'],
    repo: { commits: HISTORY, version: '1.1' } },
  { name: 'version-not-semver (pre-release)', faults: ['version-not-semver'],
    repo: { commits: HISTORY, version: '1.1.0-rc.1' } },
  { name: 'version-not-semver (build metadata)', faults: ['version-not-semver'],
    repo: { commits: HISTORY, version: '1.1.0+5' } },
  { name: 'changelog-mismatch', faults: ['changelog-mismatch'],
    repo: { commits: HISTORY, version: '1.1.0', changelog: '1.0.1' } },
  { name: 'tag-not-semver', faults: ['tag-not-semver', 'tag-not-semver'],
    repo: { commits: [{ ...HISTORY[0], tag: ['v1.0.0', 'v1.0.0-rc.1', 'v1.0'] },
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
  { name: 'bump-too-small (breaking line of a squash merge)', faults: ['bump-too-small'],
    repo: { commits: [...HISTORY, { subject: 'feat: storage (#9)',
      body: '* feat!: drop the old journal\n\n* test: it' }], version: '1.1.0' } },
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
    const clean = CASES.filter((c) => !c.faults.length).length;
    console.log(`semver --self-test: ${CASES.length - clean} faulty repositories refused by `
      + `name, ${clean} clean ones hold`);
    return 0;
  }
  const at = argv.indexOf('--root');
  const root = at >= 0 ? argv[at + 1] : ROOT;
  const findings = check(root, git(root), argv.includes('--release'));
  for (const f of findings.filter((x) => x.notice)) {
    console.log(`::notice title=Release declaration is stale::${f.message}; run `
      + '`node scripts/release/release.mjs prepare` in a release pull request');
  }
  return report('semver', findings.filter((f) => !f.notice),
    'the version and the tags follow the commits');
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(main(process.argv.slice(2)));
}
