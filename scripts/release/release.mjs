#!/usr/bin/env node
// The release train (ADR 0013). The trunk declares a release in a release pull request
// (package.json and a CHANGELOG section, both written by `prepare`); the Release job of
// .github/workflows/pages.yml, which needs Verify production, publishes it: it tags the commit
// production was just verified to serve and publishes a GitHub release whose notes are
// derived from the commits it holds and whose asset is the site that was deployed.
// CI never pushes to main.
//
//   plan                 what the trunk holds past the last tag, as JSON: the action
//                        (publish | due | none), the version, the bump and the commits
//   prepare [--date D]   when a release is due: package.json raised to the next version, its
//                        CHANGELOG section prepended, and the Majordomus release record of the
//                        last release (.ai/repo/releases/<tag>.yaml) when it is not there yet
//   notes <version>      the CHANGELOG section of <version>, without its heading
//   record <tag>         writes the release record of a published release
//   ci --sha S --site D  the Release job: publishes when package.json is above the last tag,
//                        else reports what is due in the job summary
//
// Exit: 0 done (or nothing to do), 1 refused or failed, 2 bad usage.
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync }
  from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { section } from './changelog.mjs';
import {
  commitsIn, compare, failed, git, merged, raise, releasable, releaseTags, remoteTags, required,
  ROOT, runner,
} from './lib.mjs';

export const REPO = 'korczis/prismatic-boxer';
export const asset = (tag) => `site-${tag}.tar.gz`;
const today = () => new Date().toISOString().slice(0, 10);
const declaredIn = (root) => JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;

/** What the trunk at HEAD holds past its last release tag, and what to do about it. */
export function plan(root = ROOT, run = git(root)) {
  const declared = declaredIn(root);
  const last = merged(run).at(-1) ?? null;
  const range = last ? `${last}..HEAD` : 'HEAD';
  const commits = commitsIn(range, run);
  const shipping = releasable(commits).length;
  const bump = required(commits);
  const next = last ? raise(last, bump) : declared;
  const order = last ? compare(declared, last) : 1;
  if (order < 0) throw new Error(`package.json declares ${declared}, below ${last}`);
  const action = order > 0 ? 'publish' : shipping ? 'due' : 'none';
  return { action, version: action === 'due' ? next : declared, next, declared, last, range,
    bump, commits: shipping };
}

/** The body of `version`'s CHANGELOG section (heading dropped), or null when there is none. */
export function notes(version, changelog) {
  const lines = changelog.split('\n');
  const at = lines.findIndex((l) => l.startsWith(`## v${version} `));
  if (at < 0) return null;
  const end = lines.findIndex((l, i) => i > at && l.startsWith('## '));
  return `${lines.slice(at + 1, end < 0 ? undefined : end).join('\n').trim()}\n`;
}

/** CHANGELOG.md with `text` as its newest section. */
export function prepend(changelog, text) {
  const at = changelog.search(/^## /m);
  const body = `${text.trimEnd()}\n\n`;
  return at < 0 ? `${changelog.trimEnd()}\n\n${body}` : changelog.slice(0, at) + body
    + changelog.slice(at);
}

/** The Majordomus release record (release/v1) of a published release. */
export function recordYaml({ version, tag, commit, publishedAt, url, file, sha256, size }) {
  return [
    '# Written by scripts/release/release.mjs from the release that was published.',
    '# Evidence, not a plan: the digest and size below were read off the file.',
    'schema: release/v1',
    `version: "${version}"`,
    `tag: ${tag}`,
    'channel: stable',
    `commit: ${commit}`,
    `published_at: "${publishedAt.replace(/\.\d+Z$/, 'Z')}"`,
    `notes_url: ${url}`,
    'required_targets:',
    '  - github-pages',
    'artifacts:',
    '  - target: github-pages',
    `    name: ${file}`,
    `    url: https://github.com/${REPO}/releases/download/${tag}/${file}`,
    `    sha256: ${sha256}`,
    `    size: ${size}`,
    '',
  ].join('\n');
}

/**
 * Writes .ai/repo/releases/<tag>.yaml from the published release and its site asset; returns
 * the path, or null when the release has no site asset (a release from before the train).
 */
export function record(tag, { root = ROOT, run = git(root), gh = runner('gh', root) } = {}) {
  const view = gh(['release', 'view', tag, '--repo', REPO, '--json', 'publishedAt,url,assets']);
  if (view === null) throw failed(`no GitHub release ${tag}`, gh);
  const release = JSON.parse(view);
  const file = asset(tag);
  if (!release.assets.some((a) => a.name === file)) return null;
  const dir = mkdtempSync(join(tmpdir(), 'boxer-release-'));
  try {
    const got = gh(['release', 'download', tag, '--repo', REPO, '--pattern', file, '--dir', dir]);
    if (got === null) throw failed(`could not download ${file}`, gh);
    const bytes = readFileSync(join(dir, file));
    const commit = run(['rev-list', '-n', '1', tag])?.trim();
    if (!commit) throw failed(`no local tag ${tag}`, run);
    const path = join('.ai/repo/releases', `${tag}.yaml`);
    mkdirSync(join(root, '.ai/repo/releases'), { recursive: true });
    writeFileSync(join(root, path), recordYaml({ version: tag.slice(1), tag, commit,
      publishedAt: release.publishedAt, url: release.url, file,
      sha256: createHash('sha256').update(bytes).digest('hex'), size: bytes.length }));
    return path;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** CHANGELOG.md without the section of `version`, when that is its newest one. */
export function dropTop(changelog, version) {
  const at = changelog.search(/^## /m);
  if (at < 0 || !changelog.startsWith(`## v${version} `, at)) return changelog;
  const rest = changelog.slice(at + 3).search(/^## /m);
  return changelog.slice(0, at) + (rest < 0 ? '' : changelog.slice(at + 3 + rest));
}

/**
 * CHANGELOG.md with the section of `last`, the newest release, derived again from what its tag
 * holds: work that landed between the release pull request and the tagged commit is in it too.
 */
export function settle(changelog, last, run) {
  const before = merged(run).at(-2);
  const heading = changelog.split('\n').find((l) => l.startsWith(`## ${last} — `));
  const date = heading?.split(' — ')[1];
  const rest = dropTop(changelog, last.slice(1));
  if (!before || !date || rest === changelog) return changelog;
  const range = `${before}..${last}`;
  return prepend(rest, section(last, date, range, commitsIn(range, run).reverse()));
}

/**
 * Declares the due release on the working tree; returns what it wrote. On a release branch
 * that already declares one (package.json above the last tag, say after merging main), the
 * declaration is derived again from every commit since the tag.
 */
export function prepare({ root = ROOT, run = git(root), gh = runner('gh', root), date = today() }
  = {}) {
  // Measured from a release this branch does not hold, a published version would be declared again.
  const held = new Set(merged(run));
  const unknown = releaseTags([...remoteTags(run).keys()]).filter((t) => !held.has(t));
  if (unknown.length) {
    throw new Error(`origin has ${unknown.join(', ')}, which this branch does not contain; run `
      + '`git fetch --tags origin && git merge origin/main` first');
  }
  const p = plan(root, run);
  // Nothing shipped since the tag (or no tag to measure from): nothing to declare.
  if (!p.last || p.next === p.last.slice(1)) {
    return { ...p, wrote: [] };
  }
  const version = p.next;
  const tag = `v${version}`;
  const text = section(tag, date, `${p.last}..${tag}`, commitsIn(p.range, run).reverse());
  const pkg = join(root, 'package.json');
  writeFileSync(pkg, readFileSync(pkg, 'utf8').replace(/("version":\s*)"[^"]*"/,
    `$1"${version}"`));
  const log = join(root, 'CHANGELOG.md');
  const old = existsSync(log) ? readFileSync(log, 'utf8') : '# Changelog\n';
  const kept = p.action === 'publish' ? dropTop(old, p.declared) : old;
  writeFileSync(log, prepend(settle(kept, p.last, run), text));
  const wrote = ['package.json', 'CHANGELOG.md'];
  let unrecorded = null;
  if (!existsSync(join(root, '.ai/repo/releases', `${p.last}.yaml`))) {
    // The record is evidence of a published release; without one there is nothing to record.
    try {
      const path = record(p.last, { root, run, gh });
      if (path) wrote.push(path);
      else unrecorded = `${p.last} has no site asset`;
    } catch (e) {
      unrecorded = e.message;
    }
  }
  return { ...p, version, wrote, unrecorded };
}

/** Text whose @names notify nobody: a zero-width space follows every @. */
export const unmention = (text) => text.replaceAll('@', '@\u200b');

const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/** Whether `tag` is published; throws on a draft, and when GitHub could not be asked. */
function published(tag, gh) {
  const view = gh(['release', 'view', tag, '--repo', REPO, '--json', 'tagName,isDraft']);
  if (view === null) {
    if (gh.stderr && !/release not found/i.test(gh.stderr)) {
      throw failed(`could not ask GitHub about ${tag}`, gh);
    }
    return false;
  }
  if (JSON.parse(view).isDraft) {
    throw new Error(`${tag} is a leftover draft, not a release. Look at it, delete it with `
      + `\`gh release delete ${tag} --repo ${REPO} --yes\`, then run this job again`);
  }
  return true;
}

/** Publishes `tag` on `sha`, and proves the tag landed there. */
function publish({ tag, sha, site, body, run, gh, tar, pause }) {
  const there = remoteTags(run);
  // GitHub ignores --target when the tag exists, so the release would sit on another commit.
  if (there.has(tag)) {
    throw new Error(`the tag ${tag} already exists, on ${there.get(tag)}, without a release`);
  }
  const higher = releaseTags([...there.keys()]).filter((t) => compare(t, tag) > 0);
  if (higher.length) throw new Error(`${higher.at(-1)} is already released, above ${tag}`);
  const dir = mkdtempSync(join(tmpdir(), 'boxer-release-'));
  try {
    const file = join(dir, asset(tag));
    writeFileSync(join(dir, 'notes.md'), unmention(body));
    if (tar(['-czf', file, '-C', site, '.']) === null) throw failed(`could not pack ${site}`, tar);
    const made = gh(['release', 'create', tag, '--repo', REPO, '--target', sha, '--title', tag,
      '--notes-file', join(dir, 'notes.md'), file]);
    if (made === null) throw failed(`gh release create ${tag} failed`, gh);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  let at = remoteTags(run).get(tag);
  for (let i = 0; !at && i < 5; i++) {
    pause(2000);
    at = remoteTags(run).get(tag);
  }
  if (at !== sha) throw new Error(`${tag} was published on ${at ?? 'no commit'}, not on ${sha}`);
}

/** The Release job: publish what the trunk declares, or say what is due. */
export function ci({ sha, site, root = ROOT, run = git(root), gh = runner('gh', root),
  tar = runner('tar', root), say = console.log, pause = sleep } = {}) {
  const p = plan(root, run);
  const tag = `v${p.version}`;
  const lines = [];
  if (p.action === 'publish') {
    if (published(tag, gh)) {
      const at = remoteTags(run).get(tag);
      if (!at || run(['merge-base', '--is-ancestor', at, 'HEAD']) === null) {
        throw new Error(`${tag} is published on ${at ?? 'no tag'}, which ${sha} does not contain`);
      }
      lines.push(`${tag} is already published.`);
    } else {
      // From the commits the tag will hold, not from CHANGELOG.md: main may have moved on since
      // the release pull request. The next `prepare` settles the CHANGELOG section the same way.
      const body = notes(p.version, section(tag, today(), p.last ? `${p.last}..${tag}` : tag,
        commitsIn(p.range, run).reverse()));
      publish({ tag, sha, site, body, run, gh, tar, pause });
      lines.push(`Published [${tag}](https://github.com/${REPO}/releases/tag/${tag}) at ${sha}, `
        + 'the commit production was verified to serve.');
    }
  } else if (p.action === 'due') {
    lines.push(`${tag} is due: ${p.commits} commit(s) since ${p.last} ask for a ${p.bump}.`,
      'Declare it in a release pull request: `node scripts/release/release.mjs prepare`.');
    say(`::notice title=Release due::${tag}: ${p.commits} commit(s) since ${p.last}`);
  } else {
    lines.push(`Nothing landed since ${p.last}; nothing to release.`);
  }
  for (const l of lines) say(l);
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## Release\n\n${lines.join('\n\n')}\n`);
  }
  return p;
}

const flag = (argv, name) => {
  const at = argv.indexOf(name);
  return at >= 0 ? argv[at + 1] : undefined;
};

export function main(argv, opts = {}) {
  const [command, arg] = argv;
  const root = opts.root ?? ROOT;
  try {
    if (command === 'plan') console.log(JSON.stringify(plan(root, opts.run), null, 2));
    else if (command === 'prepare') {
      const p = prepare({ ...opts, root, date: flag(argv, '--date') ?? today() });
      console.log(p.wrote.length ? `prepared v${p.version}: ${p.wrote.join(', ')}`
        : `nothing to prepare (${p.action} ${p.version})`);
      if (p.unrecorded) console.log(`no release record: ${p.unrecorded}`);
    } else if (command === 'notes' && arg) {
      const body = notes(arg, readFileSync(join(root, 'CHANGELOG.md'), 'utf8'));
      if (body === null) throw new Error(`CHANGELOG.md has no section for v${arg}`);
      process.stdout.write(body);
    } else if (command === 'record' && arg) {
      console.log(record(arg, { ...opts, root }) ?? `${arg} has no site asset; nothing recorded`);
    } else if (command === 'ci' && flag(argv, '--sha') && flag(argv, '--site')) {
      ci({ ...opts, root, sha: flag(argv, '--sha'), site: flag(argv, '--site') });
    } else {
      console.error('usage: release.mjs plan | prepare [--date YYYY-MM-DD] | notes <version> '
        + '| record <tag> | ci --sha <sha> --site <dir>');
      return 2;
    }
    return 0;
  } catch (e) {
    console.error(`release: ${e.message}`);
    return 1;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(main(process.argv.slice(2)));
}
