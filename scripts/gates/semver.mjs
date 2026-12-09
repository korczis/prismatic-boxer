#!/usr/bin/env node
// The semver gate (rule project.semver-enforced, ADR 0013 as amended): the version is derived
// from the last tag and the conventional commits since it, never typed, and every release tag
// raises exactly what the commits of its range demand. Every finding names its fault:
//
//   version-hand-typed     package.json declares a "version"; the derived one is the only source
//   release-commit         a release declaration (`chore(release): ...`) landed since the last tag
//   changelog-not-derived  CHANGELOG.md is missing or is not what changelog.mjs --write derives
//   tag-not-semver         a v* tag is not vX.Y.Z (other tags are not releases)
//   tags-not-monotonic     a higher version is tagged on a commit that does not contain the lower
//   version-skips          a tag is not the next major, minor or patch of the one before
//   bump-too-small         a tag raises less than the commits of its range demand
//   bump-too-large         a tag raises more than they demand, or tags a range that ships nothing
//
// A CHANGELOG.md that lacks only the newest releases is a notice, not a refusal: the Release job
// tags a commit after it landed and never pushes to main, so the file catches up in a later pull
// request (`node scripts/release/release.mjs sync`).
//
// usage: node scripts/gates/semver.mjs [--root <dir>]   0 holds, 1 refused
//        node scripts/gates/semver.mjs --self-test      proves every fault above is refused,
//                                                       on fixture repositories; 0 proved
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { compose, judge, releases } from '../release/changelog.mjs';
import {
  bumpBetween, commitsIn, git, merged, rank, releaseTags, required, tags, TAG,
} from '../release/lib.mjs';
import { read, report, ROOT } from './lib.mjs';

/**
 * `run` that asks git each question once: the tag ranges are read for the bumps and again for
 * the CHANGELOG. Only for questions whose answer does not change while the gate runs.
 */
export function remembered(run) {
  const seen = new Map();
  const call = (args) => {
    const key = args.join('\0');
    if (!seen.has(key)) seen.set(key, { out: run(args), stderr: run.stderr });
    call.stderr = seen.get(key).stderr;
    return seen.get(key).out;
  };
  return call;
}

/** Every finding; one with `notice` is reported and does not refuse. */
export function check(root, asked = git(root)) {
  const run = remembered(asked);
  const findings = [];
  const refuse = (fault, path, message) => findings.push({ fault, path,
    message: `${fault}: ${message}` });
  const pkg = JSON.parse(read(root, 'package.json'));
  if (Object.hasOwn(pkg, 'version')) {
    refuse('version-hand-typed', 'package.json', `declares "${pkg.version}"; the version is `
      + 'derived from the last tag and the commits since it (`node scripts/release/release.mjs '
      + 'plan`), so package.json carries none');
  }

  const all = tags(run);
  for (const t of all.filter((x) => !TAG.test(x))) refuse('tag-not-semver', t, 'not vX.Y.Z');
  const released = releaseTags(all);
  released.forEach((t, i) => {
    if (i === 0) return;
    const from = released[i - 1];
    if (run(['merge-base', '--is-ancestor', from, t]) === null) {
      refuse('tags-not-monotonic', t, `${t} is tagged on a commit that does not contain ${from}`);
      return;
    }
    const step = bumpBetween(from, t);
    if (step === null) {
      refuse('version-skips', t, `${t} is not the next major, minor or patch of ${from}`);
      return;
    }
    const needed = required(commitsIn(`${from}..${t}`, run));
    if (step === needed) return;
    refuse(rank(step) < rank(needed) ? 'bump-too-small' : 'bump-too-large', t,
      `${from} -> ${t} is a ${step}; the commits since ${from} demand ${needed === 'none'
        ? 'no release' : `a ${needed}`}`);
  });

  const last = merged(run).at(-1);
  for (const c of commitsIn(last ? `${last}..HEAD` : 'HEAD', run)) {
    if (/^chore\(release\)/.test(c.subject)) {
      refuse('release-commit', c.sha.slice(0, 12), `"${c.subject}": a version is never declared; `
        + 'the Release job tags the verified commit with the derived one');
    }
  }

  const log = join(root, 'CHANGELOG.md');
  const { wrong, trails } = judge(existsSync(log) ? read(root, 'CHANGELOG.md') : null, run);
  if (wrong) refuse('changelog-not-derived', 'CHANGELOG.md', wrong);
  if (trails.length) {
    findings.push({ fault: 'changelog-trails', path: 'CHANGELOG.md', notice: true,
      message: `changelog-trails: it lacks ${trails.join(', ')}` });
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
 * A fixture repository: `commits` in order, each optionally tagged, then an uncommitted
 * package.json (with `version` only when one is given) and CHANGELOG.md: derived from the tags
 * without the newest `trail` of them, or `changelog` verbatim (none when null). A body may be a
 * function of the shas so far. The repository is its own `origin`.
 */
export function fixture({ commits, version, changelog, trail = 0 }) {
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
  writeFileSync(join(root, 'package.json'), JSON.stringify(version === undefined ? {}
    : { version }));
  const all = releases(git(root));
  const text = changelog === undefined ? compose(all.slice(0, all.length - trail)) : changelog;
  if (text !== null) writeFileSync(join(root, 'CHANGELOG.md'), text);
  return root;
}

const HISTORY = [
  { subject: 'feat: the first', tag: 'v1.0.0' },
  { subject: 'fix(x): a fix', tag: 'v1.0.1' },
  { subject: 'feat(y): a feature' },
];
/** The history's two releases, then `commit` tagged `tag`. */
const tagged = (tag, commit) => [...HISTORY.slice(0, 2), { ...commit, tag }];

/** Each fault, a repository that commits it, and the faults it must be refused with. */
export const CASES = [
  { name: 'holds', faults: [], repo: { commits: HISTORY } },
  { name: 'holds (a tag that is no release)', faults: [],
    repo: { commits: [{ ...HISTORY[0], tag: ['v1.0.0', 'backup/x'] }, ...HISTORY.slice(1)] } },
  { name: 'holds (a reverted breaking change)', faults: [],
    repo: { commits: [...HISTORY, { subject: 'feat!: oops' }, { subject: 'Revert "feat!: oops"',
      body: (shas) => `This reverts commit ${shas.at(-1)}.` }] } },
  { name: 'holds (CHANGELOG.md trails the newest release: a notice)', faults: [],
    repo: { commits: HISTORY, trail: 1 } },
  { name: 'version-hand-typed', faults: ['version-hand-typed'],
    repo: { commits: HISTORY, version: '1.1.0' } },
  { name: 'release-commit', faults: ['release-commit'],
    repo: { commits: [...HISTORY, { subject: 'chore(release): v1.1.0' }] } },
  { name: 'changelog-not-derived (hand-edited)', faults: ['changelog-not-derived'],
    repo: { commits: HISTORY, changelog: '# Changelog\n\n## v1.1.0 — 2026-12-08\n' } },
  { name: 'changelog-not-derived (missing)', faults: ['changelog-not-derived'],
    repo: { commits: HISTORY, changelog: null } },
  { name: 'tag-not-semver', faults: ['tag-not-semver', 'tag-not-semver'],
    repo: { commits: [{ ...HISTORY[0], tag: ['v1.0.0', 'v1.0.0-rc.1', 'v1.0'] },
      ...HISTORY.slice(1)] } },
  { name: 'tags-not-monotonic', faults: ['tags-not-monotonic'],
    repo: { commits: [{ subject: 'feat: a', tag: 'v1.1.0' },
      { subject: 'fix: b', tag: 'v1.0.0' }] } },
  { name: 'version-skips', faults: ['version-skips'],
    repo: { commits: tagged('v1.2.0', HISTORY[2]) } },
  { name: 'bump-too-small', faults: ['bump-too-small'],
    repo: { commits: tagged('v1.0.2', HISTORY[2]) } },
  { name: 'bump-too-small (breaking)', faults: ['bump-too-small'],
    repo: { commits: tagged('v1.1.0', { subject: 'feat!: drop the old journal' }) } },
  { name: 'bump-too-small (BREAKING CHANGE footer)', faults: ['bump-too-small'],
    repo: { commits: tagged('v1.0.2', { subject: 'refactor: storage',
      body: 'BREAKING CHANGE: old journals are not read' }) } },
  { name: 'bump-too-small (breaking line of a squash merge)', faults: ['bump-too-small'],
    repo: { commits: tagged('v1.1.0', { subject: 'feat: storage (#9)',
      body: '* feat!: drop the old journal\n\n* test: it' }) } },
  { name: 'bump-too-large', faults: ['bump-too-large'],
    repo: { commits: tagged('v1.1.0', { subject: 'fix: a crash' }) } },
  { name: 'bump-too-large (a release of nothing)', faults: ['bump-too-large'],
    repo: { commits: tagged('v1.0.2', { subject: 'docs: how it works' }) } },
];

/** Runs every case; the names of the cases whose faults differ from what the gate refuses. */
export function selfTest(cases = CASES) {
  const wrong = [];
  for (const c of cases) {
    const root = fixture(c.repo);
    try {
      const got = check(root).filter((f) => !f.notice).map((f) => f.fault).sort();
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
  const findings = check(root, git(root));
  for (const f of findings.filter((x) => x.notice)) {
    console.log(`::notice title=CHANGELOG.md trails the releases::${f.message}; run `
      + '`node scripts/release/release.mjs sync` in a pull request');
  }
  return report('semver', findings.filter((f) => !f.notice),
    'the version is derived, and the tags follow the commits');
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(main(process.argv.slice(2)));
}
