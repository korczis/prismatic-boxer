#!/usr/bin/env node
// CHANGELOG.md, derived and never typed (ADR 0013, amended 2026-12-08): one section per release
// tag HEAD contains, newest first, each generated from the conventional commits of its range and
// dated by the day of the tagged commit. Commits are grouped by type in the order of SECTIONS; a
// breaking change is listed first under its own heading as well. Commits of other types,
// unconventional subjects and release declarations are left out: the log keeps them.
//
// The Release job tags a commit after it landed and never pushes to main, so the file in the
// repository trails the newest release until a pull request runs `--write` (or
// `node scripts/release/release.mjs sync`); the gate (scripts/gates/semver.mjs) refuses a file
// that is not derived and gives a trailing one a notice. `pending()` adds the section of the
// version HEAD is released as, for a build that shows what it will ship.
//
// usage: node scripts/release/changelog.mjs --write     writes CHANGELOG.md from the tags
//        node scripts/release/changelog.mjs --check     1 when it is not derived; a notice when
//                                                       it trails the newest release
//        node scripts/release/changelog.mjs --pending   prints it with the coming release on top
//        node scripts/release/changelog.mjs <version> <date> <range>   one section
//        e.g. node scripts/release/changelog.mjs v1.2.0 2026-12-08 v1.1.0..HEAD
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { changes, commitsIn, derive, failed, git, merged, ROOT } from './lib.mjs';

export const SECTIONS = [
  ['feat', 'Features'],
  ['fix', 'Fixes'],
  ['perf', 'Performance'],
  ['test', 'Tests'],
  ['docs', 'Documentation'],
  ['ci', 'CI and deployment'],
  ['build', 'Build'],
  ['refactor', 'Maintenance'],
  ['chore', 'Maintenance'],
];
export const BREAKING = 'Breaking changes';

/** One list entry: the scope in bold, then the description. */
const entry = (c) => (c.scope ? `- **${c.scope}** ${c.description}` : `- ${c.description}`);

/**
 * The section's Markdown. `range` is what the heading's note names (`git log --no-merges <range>`,
 * a single ref for the first release); `commits` are the range's commits ({ subject, body }),
 * newest first as git log lists them.
 */
export function section(version, date, range, commits) {
  const groups = new Map();
  const put = (title, line) => groups.set(title, [...(groups.get(title) ?? []), line]);
  for (const c of commits.flatMap(changes)) {
    const title = SECTIONS.find(([type]) => type === c.type)?.[1];
    if (c.breaking) put(BREAKING, entry(c));
    if (title && !c.release) put(title, entry(c));
  }
  const since = range.includes('..') ? 'since the previous release' : 'up to the first release';
  const out = [`## ${version} — ${date}`, '',
    `Generated from the conventional commits ${since}`,
    `(\`git log --no-merges ${range}\`).`, ''];
  for (const title of [BREAKING, ...new Set(SECTIONS.map(([, t]) => t))]) {
    if (groups.has(title)) out.push(`### ${title}`, '', ...groups.get(title), '');
  }
  return out.join('\n');
}

/** The section for `range` read from git in `root`'s repository. */
export function generate(version, date, range, run = git()) {
  return section(version, date, range, commitsIn(range, run).reverse());
}

/** The day of a commit as its committer wrote it: a section is dated by its tagged commit. */
function dayOf(rev, run) {
  const day = run(['show', '-s', '--format=%cs', `${rev}^{commit}`]);
  if (day === null) throw failed(`git show ${rev} failed`, run);
  return day.trim();
}

/** The section of every release tag HEAD contains, oldest first. */
export function releases(run = git()) {
  const all = merged(run);
  return all.map((tag, i) => {
    const range = i ? `${all[i - 1]}..${tag}` : tag;
    return { tag, text: generate(tag, dayOf(tag, run), range, run) };
  });
}

/** The file of `sections` (oldest first), newest on top. */
export const compose = (sections) => `# Changelog\n\n${sections.map((s) => s.text).reverse()
  .join('\n')}`;

/** CHANGELOG.md as the release tags HEAD contains derive it. */
export const derived = (run = git()) => compose(releases(run));

/**
 * CHANGELOG.md with the release HEAD is going to be on top: the section the Release job's tag
 * on HEAD will derive, dated by HEAD's commit. Without a releasable commit, the file as it is.
 */
export function pending(run = git()) {
  const d = derive(run);
  const done = releases(run);
  if (!d.commits) return compose(done);
  const tag = `v${d.version}`;
  const text = section(tag, dayOf('HEAD', run), d.last ? `${d.last}..${tag}` : tag,
    commitsIn(d.range, run).reverse());
  return compose([...done, { tag, text }]);
}

/**
 * The versions the changes page calls released: every tag HEAD contains and, in a build of main
 * (`ref`, the GITHUB_REF of the Pages run), the version the build itself is. That build is what
 * production serves, and the Release job tags it once production verifies it, minutes after the
 * build: without it, production would call itself coming for as long as it runs.
 */
export function tagged(version, ref = process.env.GITHUB_REF, run = git()) {
  const versions = merged(run).map((tag) => tag.replace(/^v/, ''));
  return ref === 'refs/heads/main' && !versions.includes(version)
    ? [...versions, version] : versions;
}

/**
 * How `text` (CHANGELOG.md, or null when there is none) stands to its derivation: `wrong` says
 * where it is not derived (null when it is), `trails` lists the newest releases it still lacks,
 * which is a file derived before they were tagged.
 */
export function judge(text, run = git()) {
  const all = releases(run);
  for (let k = all.length; k >= 0; k--) {
    if (text === compose(all.slice(0, k))) {
      return { wrong: null, trails: all.slice(k).map((s) => s.tag) };
    }
  }
  if (text === null) return { wrong: 'there is no CHANGELOG.md', trails: [] };
  const want = compose(all).split('\n');
  const got = text.split('\n');
  const at = want.findIndex((l, i) => l !== got[i]);
  const n = at < 0 ? want.length : at;
  return { wrong: `line ${n + 1} is "${got[n] ?? '(the end)'}" where the derivation has `
    + `"${want[n] ?? '(the end)'}"`, trails: [] };
}

export function main(argv, run = git(), write = (s) => process.stdout.write(s), root = ROOT) {
  const file = join(root, 'CHANGELOG.md');
  if (argv[0] === '--write') {
    writeFileSync(file, derived(run));
    return 0;
  }
  if (argv[0] === '--check') {
    const { wrong, trails } = judge(existsSync(file) ? readFileSync(file, 'utf8') : null, run);
    if (wrong) {
      console.error(`changelog: CHANGELOG.md is not derived: ${wrong}; run `
        + '`node scripts/release/changelog.mjs --write`');
      return 1;
    }
    if (trails.length) {
      console.log(`::notice title=CHANGELOG.md trails::it lacks ${trails.join(', ')}; run `
        + '`node scripts/release/release.mjs sync` in a pull request');
    }
    return 0;
  }
  if (argv[0] === '--pending') {
    write(pending(run));
    return 0;
  }
  const [version, date, range] = argv;
  if (!version || !/^\d{4}-\d{2}-\d{2}$/.test(date ?? '') || !range) {
    console.error('usage: node scripts/release/changelog.mjs --write | --check | --pending '
      + '| <version> <YYYY-MM-DD> <range>');
    return 2;
  }
  write(generate(version, date, range, run));
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(main(process.argv.slice(2)));
}
