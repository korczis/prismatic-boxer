// Semantic versions and the conventional commits that decide them: the one reader of both for
// the release scripts (scripts/release/*.mjs) and the semver gate (scripts/gates/semver.mjs).
// ADR 0013 (amended 2026-12-08): the version is derived, never typed: the newest release tag HEAD
// contains, raised by what the commits since it demand. A breaking change (`type!:` or a
// `BREAKING CHANGE:` footer) raises the major, `feat` the minor, `fix`, `perf` and a subject that
// does not say what it is (a plain revert) the patch; `chore`, `docs`, `test`, `ci`, `build`,
// `refactor` and `style` release nothing. Merges ship nothing of their own, and neither does a
// change reverted within its range. A squash merge counts by its subject and by each
// `* type: ...` line of its body.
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

/**
 * A commit: its conventional type, scope and whether it breaks; null type when unconventional.
 * `release` marks a release declaration of the days of release pull requests (`chore(release):`),
 * which the CHANGELOG does not list.
 */
export function classify({ subject, body = '' }) {
  const m = HEADER.exec(subject);
  const breaking = !!m?.[3] || BREAKING_FOOTER.test(body);
  return {
    type: m?.[1] ?? null,
    scope: m?.[2] || null,
    description: m?.[4] ?? subject,
    breaking,
    release: /^chore\(release\): /.test(subject) && !breaking,
  };
}

/** The changes of one commit: itself, then each conventional `* ` line of a squash merge. */
export const changes = (commit) => [classify(commit),
  ...[...(commit.body ?? '').matchAll(/^\*\s+(.+)$/gm)].filter((m) => HEADER.test(m[1]))
    .map((m) => classify({ subject: m[1] }))];

/** The bump each releasing type asks for; a type not listed releases nothing. */
export const SHIPS = { feat: 'minor', fix: 'patch', perf: 'patch' };

const bumpFor = (c) => {
  if (c.breaking) return 'major';
  // An unconventional subject may ship anything: it counts as a patch.
  if (c.type === null) return 'patch';
  return Object.hasOwn(SHIPS, c.type) ? SHIPS[c.type] : 'none';
};

/** The bump one commit asks for: the largest of its changes. */
export const bumpOf = (commit) => changes(commit).map(bumpFor).reduce(larger, 'none');

/** Commits a release would ship: those that ask for a bump (merges are not listed). */
export const releasable = (commits) => commits.filter((c) => bumpOf(c) !== 'none');

/** The smallest bump the commits of a range demand ('none' when nothing would ship). */
export const required = (commits) => commits.map(bumpOf).reduce(larger, 'none');

/**
 * Runs `cmd` in `root`; the stdout, or null when it fails, with the reason left in the runner's
 * `stderr`. Tests pass their own runner.
 */
export const runner = (cmd, root = ROOT) => {
  const call = (args) => {
    const r = spawnSync(cmd, args, { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
    call.stderr = (r.error?.message ?? r.stderr ?? '').trim();
    return r.status === 0 ? r.stdout : null;
  };
  return call;
};

/** `message`, with what the failed command said. */
export const failed = (message, run) => new Error(run.stderr ? `${message}: ${run.stderr}`
  : message);

/** Runs git in `root`. */
export const git = (root = ROOT) => runner('git', root);

const REVERTS = new RegExp('This reverts commit ([0-9a-f]{7,40})'
  + '(?:,\\s+reversing\\s+changes\\s+made\\s+to\\s+([0-9a-f]{7,40}))?', 'g');

/**
 * `commits` (oldest first) without what was undone among them: a commit reverted within the
 * range and its revert, or every commit of a reverted merge. Read newest first, so reverting a
 * revert brings the change back. A revert with a subject of its own (`fix: ...`) stays listed.
 */
export function standing(commits, run) {
  const gone = new Set();
  for (const c of [...commits].reverse()) {
    if (gone.has(c.sha)) continue;
    for (const [, target, parent] of c.body.matchAll(REVERTS)) {
      const undone = parent
        ? new Set((run(['rev-list', `${parent}..${target}`]) ?? '').split('\n')) : null;
      const hit = commits.filter((x) => x !== c && (undone ? undone.has(x.sha)
        : x.sha.startsWith(target)));
      for (const x of hit) gone.add(x.sha);
      if (hit.length && /^revert\b/i.test(c.subject)) gone.add(c.sha);
    }
  }
  return commits.filter((c) => !gone.has(c.sha));
}

/**
 * The non-merge commits of `range` (`a..b`, or a ref for its whole history) that still stand,
 * oldest first, each with the files it touched.
 */
export function commitsIn(range, run = git()) {
  const out = run(['log', '--no-merges', '--reverse', '--name-only',
    '--format=%x1e%H%x1f%s%x1f%b%x1f', range, '--']);
  if (out === null) throw failed(`git log ${range} failed`, run);
  return standing(out.split('\x1e').filter((r) => r.trim()).map((r) => {
    const [sha, subject, body, files] = r.split('\x1f');
    return { sha, subject, body: body.trim(), files: files.split('\n').filter(Boolean) };
  }), run);
}

const lines = (out, run, what) => {
  if (out === null) throw failed(`${what} failed`, run);
  return out.split('\n').map((t) => t.trim()).filter(Boolean);
};

/** Every version tag (v*) of the repository; other tags (backup/x) are not releases. */
export const tags = (run = git()) => lines(run(['tag', '--list', 'v*']), run, 'git tag');

/** The release tags of origin and the commit each resolves to, read from origin itself. */
export function remoteTags(run = git()) {
  const found = new Map();
  for (const l of lines(run(['ls-remote', '--tags', 'origin']), run, 'git ls-remote origin')) {
    const [sha, ref] = l.split(/\s+/);
    // An annotated tag is listed twice; the peeled line (^{}) comes second and names the commit.
    const tag = ref.replace('refs/tags/', '').replace('^{}', '');
    if (TAG.test(tag)) found.set(tag, sha);
  }
  return found;
}

/** The release tags (vX.Y.Z), lowest version first. */
export const releaseTags = (all) => all.filter((t) => TAG.test(t)).sort((a, b) => compare(a, b));

/**
 * The release tags HEAD contains, lowest first. The last release is read from these: a branch
 * that has not merged the newest release yet is behind, not wrong.
 */
export const merged = (run = git()) => releaseTags(
  lines(run(['tag', '--merged', 'HEAD']), run, 'git tag --merged HEAD'));

/** The newest release tag, or null. */
export const lastTag = (all) => releaseTags(all).at(-1) ?? null;

/**
 * The version HEAD is released as: the newest release tag it contains raised by the bump the
 * commits since that tag demand (from 0.0.0 before the first tag), with what it was measured
 * from. A shallow clone has neither the tags nor the history to measure, so it is refused.
 */
export function derive(run = git()) {
  if (run(['rev-parse', '--is-shallow-repository'])?.trim() === 'true') {
    throw new Error('a shallow clone: the version is derived from the tags and the history; '
      + 'fetch them (actions/checkout with fetch-depth: 0, or git fetch --unshallow --tags)');
  }
  const last = merged(run).at(-1) ?? null;
  const range = last ? `${last}..HEAD` : 'HEAD';
  const commits = commitsIn(range, run);
  const bump = required(commits);
  return { version: raise(last ?? '0.0.0', bump), last, range, bump,
    commits: releasable(commits).length };
}
