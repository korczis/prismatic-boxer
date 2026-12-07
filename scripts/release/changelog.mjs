#!/usr/bin/env node
// A CHANGELOG section for one release, from the conventional commits of its range (ADR 0013).
// Commits are grouped by type in the order of SECTIONS; a breaking change is listed first under
// its own heading as well. Commits of other types, unconventional subjects and release commits
// are left out: the log keeps them.
//
// usage: node scripts/release/changelog.mjs <version> <date> <range>
//        e.g. node scripts/release/changelog.mjs v1.2.0 2026-12-08 v1.1.0..HEAD
import { pathToFileURL } from 'node:url';
import { classify, commitsIn, git } from './lib.mjs';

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
 * The section's Markdown. `range` is what the heading's note names (`git log --no-merges <range>`);
 * `commits` are the range's commits ({ subject, body }), newest first as git log lists them.
 */
export function section(version, date, range, commits) {
  const groups = new Map();
  const put = (title, line) => groups.set(title, [...(groups.get(title) ?? []), line]);
  for (const commit of commits) {
    const c = classify(commit);
    const title = SECTIONS.find(([type]) => type === c.type)?.[1];
    if (!title || c.release) continue;
    if (c.breaking) put(BREAKING, entry(c));
    put(title, entry(c));
  }
  const out = [`## ${version} — ${date}`, '',
    'Generated from the conventional commits since the previous release',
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

export function main(argv, run = git(), write = (s) => process.stdout.write(s)) {
  const [version, date, range] = argv;
  if (!version || !/^\d{4}-\d{2}-\d{2}$/.test(date ?? '') || !range) {
    console.error('usage: node scripts/release/changelog.mjs <version> <YYYY-MM-DD> <range>');
    return 2;
  }
  write(generate(version, date, range, run));
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(main(process.argv.slice(2)));
}
