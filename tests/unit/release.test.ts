import { createHash } from 'node:crypto';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CASES, check, fixture, fixtureGit, HEADING, main as semverMain, selfTest, topSection,
} from '../../scripts/gates/semver.mjs';
import { buildInfo } from '../../scripts/release/build-info.mjs';
import { main as changelogMain, section } from '../../scripts/release/changelog.mjs';
import {
  bumpBetween, bumpOf, classify, commitsIn, compare, git, lastTag, parse, raise, releasable,
  releaseTags, required, runner, tags,
} from '../../scripts/release/lib.mjs';
import {
  asset, ci, dropTop, main as releaseMain, notes, plan, prepare, prepend, record, recordYaml,
  settle,
} from '../../scripts/release/release.mjs';
import {
  build, buildDay, commitUrl, FOOTER_STYLE, releaseUrl, versionHtml, type BuildInfo,
} from '../../src/ui/version';

// Every fixture is a git repository made by a dozen git processes: slow on a loaded machine.
vi.setConfig({ testTimeout: 60_000 });

const dirs: string[] = [];
const repo = (spec: Parameters<typeof fixture>[0]) => {
  const root = fixture(spec);
  dirs.push(root);
  return root;
};
afterEach(() => {
  while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
  vi.restoreAllMocks();
  delete process.env.GITHUB_STEP_SUMMARY;
});
const quiet = () => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
};

const HISTORY = [
  { subject: 'feat: the first', tag: 'v1.0.0' },
  { subject: 'fix(x): a fix', tag: 'v1.0.1' },
  { subject: 'feat(y): a feature' },
  { subject: 'docs: how it works' },
];

describe('semantic versions', () => {
  it('parses, orders and raises versions', () => {
    expect(parse('v1.2.3')).toEqual({ major: 1, minor: 2, patch: 3, pre: null });
    expect(parse('1.2.3-rc.1')?.pre).toBe('rc.1');
    expect(parse('1.2')).toBeNull();
    expect(parse('01.2.3')).toBeNull();
    expect(compare('1.2.3', '1.2.3')).toBe(0);
    expect(compare('1.2.3', '1.10.0')).toBe(-1);
    expect(compare('2.0.0', '1.9.9')).toBe(1);
    expect(compare('1.0.0-rc.1', '1.0.0')).toBe(-1);
    expect(compare('1.0.0', '1.0.0-rc.1')).toBe(1);
    expect(compare('1.0.0-a', '1.0.0-b')).toBe(-1);
    expect(compare('1.0.0-b', '1.0.0-a')).toBe(1);
    expect(compare(parse('1.0.0-a')!, parse('1.0.0-a')!)).toBe(0);
    expect(raise('1.2.3', 'major')).toBe('2.0.0');
    expect(raise('1.2.3', 'minor')).toBe('1.3.0');
    expect(raise('1.2.3', 'patch')).toBe('1.2.4');
    expect(raise('v1.2.3', 'none')).toBe('1.2.3');
    expect(bumpBetween('v1.2.3', '1.2.4')).toBe('patch');
    expect(bumpBetween('1.2.3', '1.3.0')).toBe('minor');
    expect(bumpBetween('1.2.3', '2.0.0')).toBe('major');
    expect(bumpBetween('1.2.3', '1.2.3')).toBe('none');
    expect(bumpBetween('1.2.3', '1.4.0')).toBeNull();
  });

  it('reads the bump each conventional commit asks for', () => {
    expect(classify({ subject: 'feat(ui)!: drop it' }))
      .toEqual({ type: 'feat', scope: 'ui', description: 'drop it', breaking: true,
        release: false });
    expect(classify({ subject: 'not conventional' }).type).toBeNull();
    expect(bumpOf({ subject: 'fix: x', body: 'BREAKING CHANGE: the journal' })).toBe('major');
    expect(bumpOf({ subject: 'fix: x', body: 'BREAKING-CHANGE: the journal' })).toBe('major');
    expect(bumpOf({ subject: 'feat: x' })).toBe('minor');
    expect(bumpOf({ subject: 'fix: x' })).toBe('patch');
    expect(bumpOf({ subject: 'perf: x' })).toBe('patch');
    expect(bumpOf({ subject: 'docs: x' })).toBe('patch');
    expect(bumpOf({ subject: 'chore(release): v1.2.0' })).toBe('none');
    expect(required([])).toBe('none');
    expect(required([{ subject: 'docs: a' }, { subject: 'feat: b' }, { subject: 'fix: c' }]))
      .toBe('minor');
    expect(releasable([{ subject: 'chore(release): v1' }, { subject: 'docs: a' }]))
      .toEqual([{ subject: 'docs: a' }]);
  });

  it('reads tags and commits from git', () => {
    const root = repo({ commits: [...HISTORY, { subject: 'x', tag: ['nightly', 'v0.9.0'] }],
      version: '1.1.0' });
    const run = git(root);
    expect(tags(run).sort()).toEqual(['v0.9.0', 'v1.0.0', 'v1.0.1']);
    expect(releaseTags(tags(run))).toEqual(['v0.9.0', 'v1.0.0', 'v1.0.1']);
    expect(lastTag(['nightly'])).toBeNull();
    const commits = commitsIn('v1.0.1..HEAD', run);
    expect(commits.map((c) => c.subject)).toEqual(['feat(y): a feature', 'docs: how it works',
      'x']);
    expect(commits[0].sha).toMatch(/^[0-9a-f]{40}$/);
    expect(() => commitsIn('nope..HEAD', run)).toThrow(/git log nope..HEAD failed/);
    // A git that fails is not a repository without tags.
    expect(() => tags(() => null)).toThrow(/git tag failed/);
    expect(() => plan(root, (a) => (a[0] === 'tag' ? null : ''))).toThrow(/git tag --merged/);
    expect(runner('node', root)(['-e', 'process.stdout.write("ok")'])).toBe('ok');
  });
});

describe('what a range ships', () => {
  const subjects = (root: string) => commitsIn('v1.0.1..HEAD', git(root)).map((c) => c.subject);
  const base = HISTORY.slice(0, 2);
  const undo = (subject: string, back = 1) => ({ subject,
    body: (shas: string[]) => `This reverts commit ${shas.at(-back)}.` });

  it('drops a change and its revert, and brings back what a second revert restores', () => {
    const oops = { subject: 'feat!: oops' };
    const revert = undo('Revert "feat!: oops"');
    expect(subjects(repo({ commits: [...base, oops, revert], version: '1.0.1' }))).toEqual([]);
    expect(subjects(repo({ commits: [...base, oops, revert, undo('Reapply "feat!: oops"')],
      version: '1.0.1' }))).toEqual(['feat!: oops', 'Reapply "feat!: oops"']);
    // A revert with a subject of its own ships as what it says.
    expect(subjects(repo({ commits: [...base, oops, undo('fix: take it back')],
      version: '1.0.1' }))).toEqual(['fix: take it back']);
    // The reverted commit was released: the revert is the change.
    expect(subjects(repo({ commits: [...base, undo('Revert "a fix"')], version: '1.0.1' })))
      .toEqual(['Revert "a fix"']);
  });

  it('drops every commit of a reverted pull request merge', () => {
    const root = repo({ commits: base, version: '1.0.1' });
    const g = fixtureGit(root);
    const main = g('rev-parse', 'HEAD').trim();
    g('checkout', '-q', '-b', 'topic');
    g('commit', '-q', '--allow-empty', '-m', 'feat!: one');
    g('commit', '-q', '--allow-empty', '-m', 'fix: two');
    g('checkout', '-q', '--detach', main);
    g('merge', '-q', '--no-ff', '-m', 'Merge pull request #1', 'topic');
    const merge = g('rev-parse', 'HEAD').trim();
    expect(subjects(root)).toHaveLength(2);
    g('commit', '-q', '--allow-empty', '-m', 'Revert "Merge pull request #1"', '-m',
      `This reverts commit ${merge}, reversing\nchanges made to ${main}.`);
    expect(subjects(root)).toEqual([]);
  });

  it('counts and lists the conventional lines of a squash merge', () => {
    const squash = { subject: 'Storage (#9)', body: '* feat(store)!: drop it\n\n* see: the docs' };
    expect(bumpOf(squash)).toBe('major');
    expect(section('v2.0.0', 'd', 'r', [squash])).toContain(
      '### Breaking changes\n\n- **store** drop it\n');
    expect(bumpOf({ subject: 'chore(release): v1.2.0', body: '* feat: more' })).toBe('minor');
  });

  it('a release commit that breaks or touches code ships', () => {
    expect(bumpOf({ subject: 'chore(release)!: drop it' })).toBe('major');
    expect(bumpOf({ subject: 'chore(release): v1', files: ['package.json', 'src/a.ts'] }))
      .toBe('patch');
    expect(bumpOf({ subject: 'chore(release): v1', files: ['package.json', 'CHANGELOG.md',
      '.ai/repo/releases/v1.0.0.yaml', 'docs/ai.md'] })).toBe('none');
    const root = repo({ commits: base, version: '1.0.1' });
    const g = fixtureGit(root);
    g('add', '-A');
    g('commit', '-q', '-m', 'chore(release): v1.0.1');
    expect(commitsIn('v1.0.1..HEAD', git(root))[0].files).toEqual(['CHANGELOG.md', 'package.json']);
  });
});

describe('the semver gate', () => {
  it('refuses every fault by name and holds for a clean repository', () => {
    expect(selfTest()).toEqual([]);
    const names = new Set(CASES.flatMap((c) => c.faults));
    expect([...names].sort()).toEqual(['bump-too-small', 'changelog-mismatch', 'tag-not-semver',
      'tags-not-monotonic', 'version-behind-tag', 'version-not-semver', 'version-skips']);
  });

  it('measures from the tags HEAD contains: a branch behind is not wrong', () => {
    const root = repo({ commits: [...HISTORY, { subject: 'feat: later', tag: 'v1.1.0' }],
      version: '1.0.1' });
    expect(check(root).map((f) => f.fault)).toEqual(['version-behind-tag']);
    fixtureGit(root)('checkout', '-q', '--detach', 'v1.0.1');
    expect(check(root)).toEqual([]);
    expect(plan(root)).toMatchObject({ action: 'none', last: 'v1.0.1' });
  });

  it('a landed declaration made stale by later work is a notice, except where it is made', () => {
    const root = repo({ commits: HISTORY, version: '1.0.2' });
    const g = fixtureGit(root);
    g('add', '-A');
    g('commit', '-q', '-m', 'chore(release): v1.0.2');
    const landed = () => g('update-ref', 'refs/remotes/origin/main', 'HEAD');
    landed();
    expect(check(root)).toMatchObject([{ fault: 'bump-too-small', notice: true }]);
    expect(check(root, git(root), true)[0].notice).toBeUndefined();
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(semverMain(['--root', root])).toBe(0);
    expect(log.mock.calls[0][0]).toContain('::notice title=Release declaration is stale::');
    expect(semverMain(['--root', root, '--release'])).toBe(1);
    // The pull request that declares it: main says another version.
    g('update-ref', 'refs/remotes/origin/main', 'HEAD');
    writeFileSync(join(root, 'package.json'), '{"version":"1.0.1"}');
    g('commit', '-q', '-am', 'x');
    landed();
    g('checkout', '-q', 'HEAD~1');
    expect(semverMain(['--root', root])).toBe(1);
  });

  it('says why in every finding', () => {
    const root = repo({ commits: HISTORY, version: '1.0.2' });
    expect(check(root)).toEqual([{ fault: 'bump-too-small', path: 'package.json',
      message: 'bump-too-small: v1.0.1 -> 1.0.2 is a patch; the commits since v1.0.1 demand a '
        + 'minor' }]);
    rmSync(join(root, 'CHANGELOG.md'));
    expect(check(root).map((f) => f.message)).toContain(
      'changelog-mismatch: no section "## v1.0.2 — <YYYY-MM-DD>"');
    writeFileSync(join(root, 'CHANGELOG.md'), '# Changelog\n\n## 1.0.2\n');
    expect(check(root).map((f) => f.fault)).toContain('changelog-mismatch');
  });

  it('reports a selftest that does not refuse what it must', () => {
    expect(selfTest([{ name: 'wrong', faults: ['version-skips'], repo: CASES[0].repo }]))
      .toEqual(['wrong: expected [version-skips] got []']);
  });

  it('reads CHANGELOG headings', () => {
    expect(topSection('# Changelog\n\n## v1.1.0 — 2026-12-07\n\n## v1.0.0 — 2026-12-06'))
      .toEqual({ line: '## v1.1.0 — 2026-12-07', version: '1.1.0' });
    expect(topSection('# Changelog\n')).toBeNull();
    expect(HEADING.test('## v1.1.0 - 2026-12-07')).toBe(false);
  });

  it('exits 0 when it holds, 1 when it refuses, and proves itself', () => {
    quiet();
    expect(semverMain(['--root', repo({ commits: HISTORY, version: '1.1.0' })])).toBe(0);
    expect(semverMain(['--root', repo({ commits: HISTORY, version: '1.3.0' })])).toBe(1);
    expect(semverMain(['--self-test'])).toBe(0);
    // This repository's own version and tags follow its commits.
    expect(semverMain([])).toBe(0);
  });
});

describe('the CHANGELOG generator', () => {
  it('groups conventional commits by type, breaking changes first', () => {
    const text = section('v2.0.0', '2026-12-08', 'v1.1.0..v2.0.0', [
      { subject: 'feat(ui)!: one shell' },
      { subject: 'fix: a crash' },
      { subject: 'refactor: tidy' },
      { subject: 'chore(release): v1.1.0' },
      { subject: 'style: spaces' },
      { subject: 'whatever' },
    ]);
    expect(text).toBe([
      '## v2.0.0 — 2026-12-08', '',
      'Generated from the conventional commits since the previous release',
      '(`git log --no-merges v1.1.0..v2.0.0`).', '',
      '### Breaking changes', '', '- **ui** one shell', '',
      '### Features', '', '- **ui** one shell', '',
      '### Fixes', '', '- a crash', '',
      '### Maintenance', '', '- tidy', ''].join('\n'));
  });

  it('runs from the command line over a git range', () => {
    const root = repo({ commits: HISTORY, version: '1.1.0' });
    let out = '';
    expect(changelogMain(['v1.1.0', '2026-12-08', 'v1.0.1..HEAD'], git(root), (s) => {
      out += s;
    })).toBe(0);
    expect(out).toContain('### Features\n\n- **y** a feature\n');
    expect(out.indexOf('a feature')).toBeLessThan(out.indexOf('### Documentation'));
    quiet();
    expect(changelogMain(['v1.1.0', 'today', 'HEAD'])).toBe(2);
  });
});

/** A fake `gh`: a release view, a download that writes the asset, and a create. */
function fakeGh(published: Record<string, { assets: string[] }>, calls: string[][] = []) {
  return (args: string[]) => {
    calls.push(args);
    const [, verb, tag] = args;
    if (verb === 'view') {
      const r = published[tag];
      return r ? JSON.stringify({ tagName: tag, publishedAt: '2026-12-08T10:00:00.123Z',
        url: `https://github.com/korczis/prismatic-boxer/releases/tag/${tag}`,
        assets: r.assets.map((name) => ({ name })) }) : null;
    }
    if (verb === 'download') {
      const dir = args[args.indexOf('--dir') + 1];
      writeFileSync(join(dir, args[args.indexOf('--pattern') + 1]), 'site');
      return '';
    }
    return verb === 'create' ? 'created' : null;
  };
}

describe('the release train', () => {
  it('plans: publish what package.json declares, else what is due, else nothing', () => {
    expect(plan(repo({ commits: HISTORY, version: '1.1.0' }))).toMatchObject({
      action: 'publish', version: '1.1.0', last: 'v1.0.1', bump: 'minor', commits: 2 });
    expect(plan(repo({ commits: HISTORY, version: '1.0.1' }))).toMatchObject({
      action: 'due', version: '1.1.0', declared: '1.0.1', range: 'v1.0.1..HEAD' });
    expect(plan(repo({ commits: HISTORY.slice(0, 2), version: '1.0.1' }))).toMatchObject({
      action: 'none', version: '1.0.1', bump: 'none' });
    expect(plan(repo({ commits: [{ subject: 'feat: a' }], version: '0.1.0' }))).toMatchObject({
      action: 'publish', version: '0.1.0', last: null, range: 'HEAD' });
    expect(() => plan(repo({ commits: HISTORY, version: '1.0.0' }))).toThrow(/below v1.0.1/);
  });

  it('cuts sections out of the CHANGELOG and puts new ones on top', () => {
    const log = '# Changelog\n\n## v1.1.0 — d\n\nnew\n\n## v1.0.0 — d\n\nold\n';
    expect(notes('1.1.0', log)).toBe('new\n');
    expect(notes('1.0.0', log)).toBe('old\n');
    expect(notes('2.0.0', log)).toBeNull();
    expect(prepend(log, '## v1.2.0 — d\n\nnewer\n')).toBe(
      '# Changelog\n\n## v1.2.0 — d\n\nnewer\n\n## v1.1.0 — d\n\nnew\n\n## v1.0.0 — d\n\nold\n');
    expect(prepend('# Changelog\n', '## v0.1.0 — d\n')).toBe('# Changelog\n\n## v0.1.0 — d\n\n');
    expect(dropTop(log, '1.1.0')).toBe('# Changelog\n\n## v1.0.0 — d\n\nold\n');
    expect(dropTop(log, '1.0.0')).toBe(log);
    expect(dropTop('# Changelog\n\n## v1.1.0 — d\n', '1.1.0')).toBe('# Changelog\n\n');
  });

  it('prepares the due release, records the last one, and re-derives a stale declaration',
    () => {
      const root = repo({ commits: HISTORY, version: '1.0.1' });
      const gh = fakeGh({ 'v1.0.1': { assets: [asset('v1.0.1')] } });
      const p = prepare({ root, gh, date: '2026-12-08' });
      expect(p).toMatchObject({ version: '1.1.0',
        wrote: ['package.json', 'CHANGELOG.md', '.ai/repo/releases/v1.0.1.yaml'] });
      expect(JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version).toBe('1.1.0');
      const log = readFileSync(join(root, 'CHANGELOG.md'), 'utf8');
      expect(log).toMatch(/^# Changelog\n\n## v1\.1\.0 — 2026-12-08\n/);
      expect(log).toContain('(`git log --no-merges v1.0.1..v1.1.0`)');
      expect(check(root)).toEqual([]);
      const yaml = readFileSync(join(root, '.ai/repo/releases/v1.0.1.yaml'), 'utf8');
      expect(yaml).toContain(`sha256: ${createHash('sha256').update('site').digest('hex')}`);
      expect(yaml).toContain('published_at: "2026-12-08T10:00:00Z"');

      // main gained a breaking change before the release landed: prepare derives it again.
      const g = fixtureGit(root);
      g('add', '-A');
      g('commit', '-q', '-m', 'chore(release): v1.1.0');
      g('commit', '-q', '--allow-empty', '-m', 'feat!: a new journal');
      expect(() => g('nonsense')).toThrow(/git nonsense/);
      expect(check(root).map((f) => f.fault)).toEqual(['bump-too-small']);
      expect(prepare({ root, gh, date: '2026-12-09' })).toMatchObject({ version: '2.0.0',
        wrote: ['package.json', 'CHANGELOG.md'] });
      const again = readFileSync(join(root, 'CHANGELOG.md'), 'utf8');
      expect(again).not.toContain('## v1.1.0');
      expect(again).toContain('### Breaking changes\n\n- a new journal\n');
      expect(check(root)).toEqual([]);
    });

  it('refuses to prepare from a release this branch does not hold', () => {
    const root = repo({ commits: [...HISTORY, { subject: 'fix: z', tag: 'v1.1.0' }],
      version: '1.0.1' });
    const g = fixtureGit(root);
    const behind = g('rev-parse', 'HEAD~1').trim();
    // The tag is known here, and the branch is behind it.
    g('checkout', '-q', '--detach', behind);
    expect(() => prepare({ root, gh: fakeGh({}) }))
      .toThrow(/origin has v1\.1\.0.*git fetch --tags/);
    // The tag is on origin only.
    const stale = (a: string[]) => (a[0] === 'tag' ? 'v1.0.0\nv1.0.1\n' : git(root)(a));
    expect(() => prepare({ root, run: stale, gh: fakeGh({}) })).toThrow(/origin has v1\.1\.0/);
    g('remote', 'remove', 'origin');
    expect(() => prepare({ root, gh: fakeGh({}) })).toThrow(/git ls-remote origin failed: ./);
    expect(JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version).toBe('1.0.1');
    const gh = fakeGh({ 'v7.0.0': { assets: [asset('v7.0.0')] } });
    expect(() => record('v7.0.0', { root, gh }))
      .toThrow(/no local tag v7\.0\.0/);
  });

  it('settles the last section with work that landed before its tag', () => {
    const root = repo({ commits: HISTORY, version: '1.0.1' });
    const log = '# Changelog\n\n## v1.0.1 — 2026-12-07\n\nstale\n\n## v1.0.0 — d\n\nold\n';
    const settled = settle(log, 'v1.0.1', git(root));
    expect(settled).toContain('## v1.0.1 — 2026-12-07\n');
    expect(settled).toContain('### Fixes\n\n- **x** a fix\n\n## v1.0.0 — d\n\nold\n');
    expect(settled).not.toContain('stale');
    expect(settle('# Changelog\n', 'v1.0.1', git(root))).toBe('# Changelog\n');
  });

  it('prepares nothing when nothing shipped, and records only what has a site asset', () => {
    const root = repo({ commits: HISTORY.slice(0, 2), version: '1.0.1' });
    expect(prepare({ root, gh: fakeGh({}) }).wrote).toEqual([]);
    const due = repo({ commits: HISTORY, version: '1.0.1' });
    expect(prepare({ root: due, gh: fakeGh({ 'v1.0.1': { assets: [] } }) })).toMatchObject({
      wrote: ['package.json', 'CHANGELOG.md'], unrecorded: 'v1.0.1 has no site asset' });
    expect(record('v1.0.1', { root: due, gh: fakeGh({ 'v1.0.1': { assets: [] } }) })).toBeNull();
    expect(() => record('v9.9.9', { root: due, gh: fakeGh({}) })).toThrow(/no GitHub release/);
    const broken = (args: string[]) => (args[1] === 'download' ? null
      : fakeGh({ 'v1.0.1': { assets: [asset('v1.0.1')] } })(args));
    expect(() => record('v1.0.1', { root: due, gh: broken })).toThrow(/could not download/);
    // A tree without a CHANGELOG starts one.
    rmSync(join(due, 'CHANGELOG.md'));
    writeFileSync(join(due, 'package.json'), '{"version": "1.0.1"}');
    expect(prepare({ root: due, gh: fakeGh({}) }).unrecorded).toBe('no GitHub release v1.0.1');
    expect(readFileSync(join(due, 'CHANGELOG.md'), 'utf8')).toMatch(/^# Changelog\n\n## v1\.1/);
  });

  it('writes a release record Majordomus reads', () => {
    expect(recordYaml({ version: '1.2.0', tag: 'v1.2.0', commit: 'a'.repeat(40),
      publishedAt: '2026-12-08T10:00:00Z', url: 'https://x', file: 'site-v1.2.0.tar.gz',
      sha256: 'b'.repeat(64), size: 3 })).toContain('schema: release/v1\nversion: "1.2.0"\n');
  });

  /** A repository declaring 1.1.0 on its verified HEAD, and a `gh` whose create tags --target. */
  function verified() {
    const root = repo({ commits: [...HISTORY, { subject: 'fix: thank @someone' }],
      version: '1.1.0' });
    const g = fixtureGit(root);
    const sha = g('rev-parse', 'HEAD').trim();
    const calls: string[][] = [];
    const said: string[] = [];
    let body = '';
    const opts = { root, sha, site: 'site', pause: () => {}, say: (s: string) => said.push(s),
      tar: (args: string[]) => {
        body = readFileSync(join(args[1], '..', 'notes.md'), 'utf8');
        return '';
      },
      gh: (args: string[]) => {
        calls.push(args);
        if (args[1] !== 'create') return null;
        g('tag', args[2], args[args.indexOf('--target') + 1]);
        return 'created';
      } };
    return { root, g, sha, calls, said, opts, body: () => body };
  }
  const view = (isDraft: boolean) => () => JSON.stringify({ tagName: 'v1.1.0', isDraft });
  const failing = (stderr: string) => Object.assign((): string | null => null, { stderr });

  it('the Release job publishes the declared release on the verified commit', () => {
    const v = verified();
    const summary = join(v.root, 'summary.md');
    process.env.GITHUB_STEP_SUMMARY = summary;
    expect(ci(v.opts).action).toBe('publish');
    const create = v.calls.find((c) => c[1] === 'create')!;
    expect(create.slice(0, 7)).toEqual(['release', 'create', 'v1.1.0', '--repo',
      'korczis/prismatic-boxer', '--target', v.sha]);
    expect(create.at(-1)).toMatch(/site-v1\.1\.0\.tar\.gz$/);
    expect(v.body()).toContain('### Features\n\n- **y** a feature\n');
    // A commit subject mentions nobody.
    expect(v.body()).toContain('thank @\u200bsomeone');
    expect(v.said.at(-1)).toContain('Published [v1.1.0]');
    expect(readFileSync(summary, 'utf8')).toContain('## Release');
    // The same job run again finds its own tag and has nothing to do.
    expect(ci(v.opts).action).toBe('none');
  });

  it('the Release job refuses a tag that exists elsewhere, and a version below a release', () => {
    const off = verified();
    off.g('checkout', '-q', '--detach', 'v1.0.1');
    off.g('commit', '-q', '--allow-empty', '-m', 'feat: off the trunk');
    off.g('tag', 'v1.1.0');
    off.g('checkout', '-q', off.sha);
    expect(() => ci(off.opts)).toThrow(/tag v1\.1\.0 already exists/);
    expect(() => ci({ ...off.opts, gh: view(false) })).toThrow(/does not contain/);
    off.g('tag', '-d', 'v1.1.0');
    expect(() => ci({ ...off.opts, gh: view(false) })).toThrow(/published on no tag/);

    const old = verified();
    old.g('commit', '-q', '--allow-empty', '-m', 'feat: later');
    old.g('tag', 'v1.2.0');
    old.g('checkout', '-q', old.sha);
    expect(() => ci(old.opts)).toThrow(/v1\.2\.0 is already released, above v1\.1\.0/);
    expect([...off.calls, ...old.calls].some((c) => c[1] === 'create')).toBe(false);
  });

  it('the Release job proves where the tag landed', () => {
    const v = verified();
    const elsewhere = (args: string[]) => {
      if (args[1] !== 'create') return null;
      v.g('tag', '-a', '-m', 'x', args[2], 'v1.0.1');
      return '';
    };
    expect(() => ci({ ...v.opts, gh: elsewhere })).toThrow(/was published on [0-9a-f]{40}, not on/);
    const late = verified();
    let waited = 0;
    expect(ci({ ...late.opts, gh: (a) => (a[1] === 'create' ? '' : null), pause: () => {
      if (++waited === 2) late.g('tag', 'v1.1.0', late.sha);
    } }).action).toBe('publish');
    expect(waited).toBe(2);
    const never = verified();
    expect(() => ci({ ...never.opts, gh: (a) => (a[1] === 'create' ? '' : null) }))
      .toThrow(/published on no commit/);
  });

  it('the Release job counts a release it can already see, and no draft', () => {
    const v = verified();
    expect(() => ci({ ...v.opts, gh: view(true) }))
      .toThrow(/leftover draft.*gh release delete v1\.1\.0 --repo korczis\/prismatic-boxer --yes/);
    // The tag arrived on origin after this checkout was made.
    const origin = verified();
    origin.g('tag', 'v1.1.0');
    const run = (args: string[]) => (args[0] === 'tag' ? 'v1.0.0\nv1.0.1\n'
      : git(origin.root)(args));
    ci({ ...origin.opts, run, gh: view(false) });
    expect(origin.said.at(-1)).toBe('v1.1.0 is already published.');
  });

  it('the Release job says why a command failed', () => {
    const v = verified();
    expect(() => ci({ ...v.opts, gh: failing('HTTP 502') }))
      .toThrow('could not ask GitHub about v1.1.0: HTTP 502');
    expect(() => ci({ ...v.opts, gh: failing('release not found') }))
      .toThrow('gh release create v1.1.0 failed: release not found');
    expect(() => ci({ ...v.opts, tar: failing('no space') }))
      .toThrow('could not pack site: no space');
    const node = runner('node');
    expect(node(['-e', 'console.error("why"); process.exit(3)'])).toBeNull();
    expect(node.stderr).toBe('why');
    expect(runner('no-such-command')([])).toBeNull();
  });

  it('the Release job says what is due, or that nothing is', () => {
    const said: string[] = [];
    const say = (s: string) => said.push(s);
    const due = repo({ commits: HISTORY, version: '1.0.1' });
    expect(ci({ root: due, sha: 'x', site: 'x', gh: () => null, say }).action).toBe('due');
    expect(said).toContain('::notice title=Release due::v1.1.0: 2 commit(s) since v1.0.1');
    const none = repo({ commits: HISTORY.slice(0, 2), version: '1.0.1' });
    expect(ci({ root: none, sha: 'x', site: 'x', gh: () => null, say }).action).toBe('none');
    expect(said.at(-1)).toBe('Nothing landed since v1.0.1; nothing to release.');
  });

  it('runs every command from the command line', () => {
    quiet();
    const root = repo({ commits: HISTORY, version: '1.0.1' });
    expect(releaseMain(['plan'], { root })).toBe(0);
    expect(releaseMain(['notes', '9.9.9'], { root })).toBe(1);
    const out = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    expect(releaseMain(['prepare', '--date', '2026-12-08'], { root, gh: fakeGh({}) })).toBe(0);
    expect(releaseMain(['prepare'], { root, gh: fakeGh({}) })).toBe(0);
    expect(releaseMain(['notes', '1.1.0'], { root })).toBe(0);
    expect(out).toHaveBeenCalled();
    expect(releaseMain(['record', 'v1.0.1'], { root, gh: fakeGh({ 'v1.0.1': { assets: [] } }) }))
      .toBe(0);
    expect(releaseMain(['ci', '--sha', 'x', '--site', 'x'], { root,
      gh: () => '{"isDraft":true}' })).toBe(1);
    expect(releaseMain(['ci'], { root })).toBe(2);
    expect(releaseMain([], { root })).toBe(2);
    const plain = repo({ commits: HISTORY.slice(0, 2), version: '1.0.1' });
    expect(releaseMain(['prepare'], { root: plain })).toBe(0);
    expect(existsSync(join(plain, '.ai'))).toBe(false);
  });
});

describe('the version in the UI', () => {
  const info: BuildInfo = { version: '1.2.0', sha: 'abcdef0'.padEnd(40, '1'),
    date: '2026-12-08T23:30:00.000Z' };

  it('is read from package.json and the commit at build time', () => {
    const root = repo({ commits: HISTORY, version: '1.1.0' });
    const head = git(root)(['rev-parse', 'HEAD'])!.trim();
    const at = Number(git(root)(['show', '-s', '--format=%ct', 'HEAD']));
    const built = { version: '1.1.0', sha: head, date: new Date(at * 1000).toISOString() };
    expect(buildInfo(root, {}, git(root))).toEqual(built);
    expect(buildInfo(root, { GITHUB_SHA: head }, git(root))).toEqual(built);
    expect(() => buildInfo(root, { GITHUB_SHA: 'main' })).toThrow(/not a commit sha/);
    // A ZIP download has no git: the build still starts, and shows the version alone.
    const zip = buildInfo(root, {}, () => null);
    expect(zip).toEqual({ version: '1.1.0', sha: '', date: '' });
    expect(versionHtml(zip)).toContain('>1.1.0</a></p>');
  });

  it('links the release notes and the commit', () => {
    expect(releaseUrl(info)).toBe(
      'https://github.com/korczis/prismatic-boxer/releases?q=v1.2.0&expanded=true');
    expect(commitUrl(info)).toBe(`https://github.com/korczis/prismatic-boxer/commit/${info.sha}`);
    expect(buildDay(info)).toBe('8. 12. 2026');
    const html = versionHtml(info);
    expect(html).toContain('data-version="1.2.0"');
    expect(html).toContain('>abcdef0</a>');
    expect(html).toContain('ze dne <time datetime="2026-12-08T23:30:00.000Z">8. 12. 2026');
    expect(versionHtml(info, FOOTER_STYLE)).toContain('mt-8 text-gray-400"');
  });

  it('is this build: vite.config injects it into every test run too', () => {
    const b = build();
    expect(b.version).toBe(JSON.parse(readFileSync('package.json', 'utf8')).version);
    expect(b.sha).toMatch(/^([0-9a-f]{40})?$/);
    expect(versionHtml()).toContain(`data-sha="${b.sha}"`);
  });
});
