// Semantic versions and the conventional commits that decide them: the one reader of both for
// the release scripts (scripts/release/*.mjs) and the semver gate (scripts/gates/semver.mjs).
// ADR 0013: the version follows the commits since the last tag. A breaking change (`type!:` or a
// `BREAKING CHANGE:` footer) raises the major, `feat` the minor, `fix` and `perf` the patch, and
// any other landed commit at least the patch. Merges and release commits (`chore(release)`) ship
// nothing of their own.
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

/** Semantic Versioning 2.0.0, the official pattern. */
export const SEMVER = new RegExp('^(0|[1-9]\\d*)\\.(0|[1-9]\\d*)\\.(0|[1-9]\\d*)'
  + '(?:-((?:0|[1-9]\\d*|\\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\\.(?:0|[1-9]\\d*|\\d*[a-zA-Z-]'
  + '[0-9a-zA-Z-]*))*))?(?:\\+([0-9a-zA-Z-]+(?:\\.[0-9a-zA-Z-]+)*))?$');
/** A release tag: `v` and a plain X.Y.Z, nothing else. */
export const TAG = /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
/** A conventional commit header: type, optional scope, optional `!`, description. */
export const HEADER = /^([a-z]+)(?:\(([^)]*)\))?(!)?: (.+)$/;
const BREAKING_FOOTER = /^BREAKING[ -]CHANGE: /m;

/** The ranks of a bump, smallest first. */
export const BUMPS = ['none', 'patch', 'minor', 'major'];
export const rank = (bump) => BUMPS.indexOf(bump);
const larger = (a, b) => (rank(a) >= rank(b) ? a : b);

/** Parses `X.Y.Z` (or `vX.Y.Z`) into numbers; null when it is not a semantic version. */
export function parse(text) {
  const m = SEMVER.exec(String(text).replace(/^v/, ''));
  return m ? { major: +m[1], minor: +m[2], patch: +m[3], pre: m[4] ?? null } : null;
}

export const format = (v) => `${v.major}.${v.minor}.${v.patch}`;

/** Orders two versions by precedence (pre-releases before their release); -1, 0 or 1. */
export function compare(a, b) {
  const x = typeof a === 'string' ? parse(a) : a;
  const y = typeof b === 'string' ? parse(b) : b;
  for (const k of ['major', 'minor', 'patch']) if (x[k] !== y[k]) return x[k] < y[k] ? -1 : 1;
  if (x.pre === y.pre) return 0;
  if (x.pre === null) return 1;
  if (y.pre === null) return -1;
  return x.pre < y.pre ? -1 : 1;
}

/** The version one `bump` above `from`. */
export function raise(from, bump) {
  const v = typeof from === 'string' ? parse(from) : from;
  if (bump === 'major') return `${v.major + 1}.0.0`;
  if (bump === 'minor') return `${v.major}.${v.minor + 1}.0`;
  if (bump === 'patch') return `${v.major}.${v.minor}.${v.patch + 1}`;
  return format(v);
}

/** The bump that leads from `from` to `to` (none when equal or lower); null when it skips. */
export function bumpBetween(from, to) {
  if (compare(to, from) <= 0) return 'none';
  const t = format(parse(to));
  return ['patch', 'minor', 'major'].find((b) => raise(from, b) === t) ?? null;
}

/** A commit: its conventional type, scope and whether it breaks; null type when unconventional. */
export function classify({ subject, body = '' }) {
  const m = HEADER.exec(subject);
  return {
    type: m?.[1] ?? null,
    scope: m?.[2] || null,
    description: m?.[4] ?? subject,
    breaking: !!m?.[3] || BREAKING_FOOTER.test(body),
    release: /^chore\(release\)/.test(subject),
  };
}

/** The bump one commit asks for. */
export function bumpOf(commit) {
  const c = classify(commit);
  if (c.release) return 'none';
  if (c.breaking) return 'major';
  if (c.type === 'feat') return 'minor';
  // fix and perf ask for the patch by name; docs, tests, CI and the rest ship as one too.
  return 'patch';
}

/** Commits a release would ship: every one but release commits (merges are never listed). */
export const releasable = (commits) => commits.filter((c) => !classify(c).release);

/** The smallest bump the commits of a range demand ('none' when nothing would ship). */
export const required = (commits) => commits.map(bumpOf).reduce(larger, 'none');

/** Runs `cmd` in `root`; the stdout, or null when it fails. Tests pass their own runner. */
export const runner = (cmd, root = ROOT) => (args) => {
  const r = spawnSync(cmd, args, { cwd: root, encoding: 'utf8' });
  return r.status === 0 ? r.stdout : null;
};

/** Runs git in `root`. */
export const git = (root = ROOT) => runner('git', root);

/** The non-merge commits of `range` (`a..b`, or a ref for its whole history), oldest first. */
export function commitsIn(range, run = git()) {
  const out = run(['log', '--no-merges', '--reverse', '--format=%H%x1f%s%x1f%b%x1e', range]);
  if (out === null) throw new Error(`git log ${range} failed`);
  return out.split('\x1e').map((r) => r.replace(/^\n/, '')).filter(Boolean).map((r) => {
    const [sha, subject, body] = r.split('\x1f');
    return { sha, subject, body: (body ?? '').trim() };
  });
}

/** Every tag of the repository. */
export function tags(run = git()) {
  return (run(['tag', '--list']) ?? '').split('\n').map((t) => t.trim()).filter(Boolean);
}

/** The release tags (vX.Y.Z), lowest version first. */
export const releaseTags = (all) => all.filter((t) => TAG.test(t)).sort((a, b) => compare(a, b));

/**
 * The release tags HEAD contains, lowest first. The last release is read from these: a branch
 * that has not merged the newest release yet is behind, not wrong.
 */
export const merged = (run = git()) => releaseTags((run(['tag', '--merged', 'HEAD']) ?? '')
  .split('\n').map((t) => t.trim()));

/** The newest release tag, or null. */
export const lastTag = (all) => releaseTags(all).at(-1) ?? null;
