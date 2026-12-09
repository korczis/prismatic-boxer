#!/usr/bin/env node
// The release train (ADR 0013, amended 2026-12-08): every merge derives its version, elm-like,
// and nobody types one. The version is the last release tag raised by what the conventional
// commits since it demand (lib.mjs derive()); every build shows it (build-info.mjs). The Release
// job of .github/workflows/pages.yml, which needs Verify production, tags the commit production
// was just verified to serve with that version and publishes a GitHub release whose notes are
// derived from the commits the tag holds and whose asset is the site that was deployed. When the
// commits since the last tag release nothing (chore, docs, test, ci, ...), it tags nothing and
// says so. There is no release pull request, and CI never pushes to main.
//
//   plan                 what HEAD holds past the last tag, as JSON: the action (publish |
//                        none), the derived version, the bump and the releasable commits
//   sync                 brings the repository up to the releases its branch contains:
//                        CHANGELOG.md derived again, and the Majordomus record of every
//                        published release that has none (.ai/repo/releases/<tag>.yaml)
//   notes <version>      the CHANGELOG section of <version>, without its heading
//   record <tag>         writes the release record of a published release
//   ci --sha S --site D  the Release job: tags S with the derived version and publishes it, or
//                        says in the job summary why nothing is released
//
// Exit: 0 done (or nothing to do), 1 refused or failed, 2 bad usage.
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync }
  from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { derived, section } from './changelog.mjs';
import {
  commitsIn, compare, derive, failed, git, merged, releaseTags, remoteTags, ROOT, runner,
} from './lib.mjs';

export const REPO = 'korczis/prismatic-boxer';
export const asset = (tag) => `site-${tag}.tar.gz`;
const today = () => new Date().toISOString().slice(0, 10);

/** What HEAD holds past its last release tag, and whether that is a release. */
export function plan(root = ROOT, run = git(root)) {
  const d = derive(run);
  return { action: d.commits ? 'publish' : 'none', ...d };
}

/** The body of `version`'s CHANGELOG section (heading dropped), or null when there is none. */
export function notes(version, changelog) {
  const lines = changelog.split('\n');
  const at = lines.findIndex((l) => l.startsWith(`## v${version} `));
  if (at < 0) return null;
  const end = lines.findIndex((l, i) => i > at && l.startsWith('## '));
  return `${lines.slice(at + 1, end < 0 ? undefined : end).join('\n').trim()}\n`;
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

/**
 * Brings the working tree up to the releases this branch contains: CHANGELOG.md derived from
 * them, and a record for every published release that has none. Returns what it wrote and why
 * a release stays unrecorded (no site asset, or GitHub could not be asked).
 */
export function sync({ root = ROOT, run = git(root), gh = runner('gh', root) } = {}) {
  // Measured from a release this branch does not hold, the file would lack it.
  const held = merged(run);
  const unknown = releaseTags([...remoteTags(run).keys()]).filter((t) => !held.includes(t));
  if (unknown.length) {
    throw new Error(`origin has ${unknown.join(', ')}, which this branch does not contain; run `
      + '`git fetch --tags origin && git merge origin/main` first');
  }
  const wrote = [];
  const log = join(root, 'CHANGELOG.md');
  const text = derived(run);
  if (!existsSync(log) || readFileSync(log, 'utf8') !== text) {
    writeFileSync(log, text);
    wrote.push('CHANGELOG.md');
  }
  const unrecorded = [];
  for (const tag of held.filter((t) => !existsSync(join(root, '.ai/repo/releases',
    `${t}.yaml`)))) {
    try {
      const path = record(tag, { root, run, gh });
      if (path) wrote.push(path);
      else unrecorded.push(`${tag} has no site asset`);
    } catch (e) {
      unrecorded.push(e.message);
    }
  }
  return { wrote, unrecorded };
}

/** Text whose @names notify nobody: a zero-width space follows every @. */
export const unmention = (text) => text.replaceAll('@', '@​');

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

/**
 * Publishes `tag` on `sha`, and proves the tag landed there. Two runs that derived the same
 * version for different commits cannot both win: the second finds the tag on origin and stops.
 */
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

/** The Release job: tag the verified commit with its derived version, or say why not. */
export function ci({ sha, site, root = ROOT, run = git(root), gh = runner('gh', root),
  tar = runner('tar', root), say = console.log, pause = sleep } = {}) {
  const p = plan(root, run);
  const tag = `v${p.version}`;
  const since = p.last ?? 'the first commit';
  const lines = [];
  if (p.action === 'publish') {
    if (published(tag, gh)) {
      const at = remoteTags(run).get(tag);
      if (!at || run(['merge-base', '--is-ancestor', at, 'HEAD']) === null) {
        throw new Error(`${tag} is published on ${at ?? 'no tag'}, which ${sha} does not contain`);
      }
      lines.push(`${tag} is already published.`);
    } else {
      const body = notes(p.version, section(tag, today(), p.last ? `${p.last}..${tag}` : tag,
        commitsIn(p.range, run).reverse()));
      publish({ tag, sha, site, body, run, gh, tar, pause });
      lines.push(`Published [${tag}](https://github.com/${REPO}/releases/tag/${tag}) at ${sha}, `
        + `the commit production was verified to serve: ${p.commits} releasable commit(s) since `
        + `${since} ask for a ${p.bump}.`,
      'CHANGELOG.md and the release record follow in the next pull request: '
        + '`node scripts/release/release.mjs sync`.');
      say(`::notice title=Released ${tag}::${p.commits} commit(s) since ${since}, a ${p.bump}`);
    }
  } else {
    lines.push(`Nothing releasable since ${since} (no feat, fix, perf or breaking change); `
      + `nothing tagged, the version stays ${p.version}.`);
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
    else if (command === 'sync') {
      const s = sync({ ...opts, root });
      console.log(s.wrote.length ? `synced: ${s.wrote.join(', ')}` : 'nothing to sync');
      for (const u of s.unrecorded) console.log(`no release record: ${u}`);
    } else if (command === 'prepare') {
      throw new Error('there are no release pull requests any more (ADR 0013, amended): the '
        + 'version is derived and the Release job tags it; see `release.mjs plan`');
    } else if (command === 'notes' && arg) {
      const body = notes(arg, readFileSync(join(root, 'CHANGELOG.md'), 'utf8'));
      if (body === null) throw new Error(`CHANGELOG.md has no section for v${arg}`);
      process.stdout.write(body);
    } else if (command === 'record' && arg) {
      console.log(record(arg, { ...opts, root }) ?? `${arg} has no site asset; nothing recorded`);
    } else if (command === 'ci' && flag(argv, '--sha') && flag(argv, '--site')) {
      ci({ ...opts, root, sha: flag(argv, '--sha'), site: flag(argv, '--site') });
    } else {
      console.error('usage: release.mjs plan | sync | notes <version> | record <tag> '
        + '| ci --sha <sha> --site <dir>');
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
