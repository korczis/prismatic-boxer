import { createHash } from 'node:crypto';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CASES, check, fixture, fixtureGit, main as semverMain, remembered, selfTest,
} from '../../scripts/gates/semver.mjs';
import { buildInfo } from '../../scripts/release/build-info.mjs';
import {
  compose, derived, judge, main as changelogMain, pending, releases, section, tagged,
} from '../../scripts/release/changelog.mjs';
import {
  bumpBetween, bumpOf, classify, commitsIn, compare, derive, git, lastTag, parse, raise,
  releasable, releaseTags, required, runner, SHIPS, tags,
} from '../../scripts/release/lib.mjs';
import {
  asset, ci, main as releaseMain, notes, plan, record, recordYaml, sync,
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
  vi.unstubAllEnvs();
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
const RELEASED = HISTORY.slice(0, 2);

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

  it('reads the bump each conventional commit asks for; housekeeping releases nothing', () => {
    expect(classify({ subject: 'feat(ui)!: drop it' }))
      .toEqual({ type: 'feat', scope: 'ui', description: 'drop it', breaking: true,
        release: false });
    expect(classify({ subject: 'not conventional' }).type).toBeNull();
    expect(SHIPS).toEqual({ feat: 'minor', fix: 'patch', perf: 'patch' });
    expect(bumpOf({ subject: 'fix: x', body: 'BREAKING CHANGE: the journal' })).toBe('major');
    expect(bumpOf({ subject: 'fix: x', body: 'BREAKING-CHANGE: the journal' })).toBe('major');
    expect(bumpOf({ subject: 'docs!: drop the old guide' })).toBe('major');
    expect(bumpOf({ subject: 'feat: x' })).toBe('minor');
    expect(bumpOf({ subject: 'fix: x' })).toBe('patch');
    expect(bumpOf({ subject: 'perf: x' })).toBe('patch');
    // A subject that does not say what it is may ship anything.
    expect(bumpOf({ subject: 'Revert "feat: x"' })).toBe('patch');
    for (const type of ['docs', 'test', 'ci', 'chore', 'build', 'refactor', 'style']) {
      expect(bumpOf({ subject: `${type}: x` })).toBe('none');
    }
    expect(bumpOf({ subject: 'constructor: x' })).toBe('none');
    expect(bumpOf({ subject: 'chore(release): v1.2.0' })).toBe('none');
    expect(required([])).toBe('none');
    expect(required([{ subject: 'docs: a' }, { subject: 'feat: b' }, { subject: 'fix: c' }]))
      .toBe('minor');
    expect(releasable([{ subject: 'chore(release): v1' }, { subject: 'docs: a' },
      { subject: 'fix: b' }])).toEqual([{ subject: 'fix: b' }]);
  });

  it('reads tags and commits from git', () => {
    const root = repo({ commits: [...HISTORY, { subject: 'x', tag: ['nightly', 'v0.9.0'] }] });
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

describe('the derived version', () => {
  it('is the last tag HEAD contains, raised by what the commits since it demand', () => {
    expect(derive(git(repo({ commits: HISTORY })))).toEqual({ version: '1.1.0', last: 'v1.0.1',
      range: 'v1.0.1..HEAD', bump: 'minor', commits: 1 });
    expect(derive(git(repo({ commits: [...RELEASED, { subject: 'fix: a' },
      { subject: 'feat(ui)!: one shell' }] })))).toMatchObject({ version: '2.0.0', bump: 'major',
      commits: 2 });
    expect(derive(git(repo({ commits: [...RELEASED, { subject: 'docs: a' },
      { subject: 'ci: b' }] })))).toEqual({ version: '1.0.1', last: 'v1.0.1',
      range: 'v1.0.1..HEAD', bump: 'none', commits: 0 });
    // Before the first tag the history is measured from 0.0.0.
    expect(derive(git(repo({ commits: [{ subject: 'feat: a' }] })))).toEqual({ version: '0.1.0',
      last: null, range: 'HEAD', bump: 'minor', commits: 1 });
  });

  it('measures from the tags HEAD contains: a commit behind a release is not past it', () => {
    const root = repo({ commits: [...HISTORY, { subject: 'feat: later', tag: 'v1.1.0' },
      { subject: 'fix: after' }] });
    expect(plan(root)).toMatchObject({ action: 'publish', version: '1.1.1', last: 'v1.1.0' });
    fixtureGit(root)('checkout', '-q', '--detach', 'v1.0.1');
    expect(plan(root)).toMatchObject({ action: 'none', version: '1.0.1', last: 'v1.0.1' });
  });

  it('refuses a shallow clone, which has neither the tags nor the history', () => {
    const root = repo({ commits: HISTORY });
    const shallow = (a: string[]) => (a[1] === '--is-shallow-repository' ? 'true\n'
      : git(root)(a));
    expect(() => derive(shallow)).toThrow(/a shallow clone.*fetch-depth: 0/);
  });
});

describe('what a range ships', () => {
  const subjects = (root: string) => commitsIn('v1.0.1..HEAD', git(root)).map((c) => c.subject);
  const undo = (subject: string, back = 1) => ({ subject,
    body: (shas: string[]) => `This reverts commit ${shas.at(-back)}.` });

  it('drops a change and its revert, and brings back what a second revert restores', () => {
    const oops = { subject: 'feat!: oops' };
    const revert = undo('Revert "feat!: oops"');
    expect(subjects(repo({ commits: [...RELEASED, oops, revert] }))).toEqual([]);
    expect(subjects(repo({ commits: [...RELEASED, oops, revert, undo('Reapply "feat!: oops"')] })))
      .toEqual(['feat!: oops', 'Reapply "feat!: oops"']);
    // A revert with a subject of its own ships as what it says.
    expect(subjects(repo({ commits: [...RELEASED, oops, undo('fix: take it back')] })))
      .toEqual(['fix: take it back']);
    // The reverted commit was released: the revert is the change.
    expect(subjects(repo({ commits: [...RELEASED, undo('Revert "a fix"')] })))
      .toEqual(['Revert "a fix"']);
  });

  it('drops every commit of a reverted pull request merge', () => {
    const root = repo({ commits: RELEASED });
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

  it('a release declaration ships only what breaks, and lists the files of a commit', () => {
    expect(bumpOf({ subject: 'chore(release)!: drop it' })).toBe('major');
    expect(bumpOf({ subject: 'chore(release): v1', files: ['package.json', 'src/a.ts'] }))
      .toBe('none');
    const root = repo({ commits: RELEASED });
    const g = fixtureGit(root);
    g('add', '-A');
    g('commit', '-q', '-m', 'chore: files');
    expect(commitsIn('v1.0.1..HEAD', git(root))[0].files).toEqual(['CHANGELOG.md', 'package.json']);
  });
});

describe('the semver gate', () => {
  it('refuses every fault by name and holds for a clean repository', () => {
    expect(selfTest()).toEqual([]);
    const names = new Set(CASES.flatMap((c) => c.faults));
    expect([...names].sort()).toEqual(['bump-too-large', 'bump-too-small',
      'changelog-not-derived', 'release-commit', 'tag-not-semver', 'tags-not-monotonic',
      'version-hand-typed', 'version-skips']);
  });

  it('gives a CHANGELOG.md that trails the newest release a notice, not a refusal', () => {
    const root = repo({ commits: HISTORY, trail: 1 });
    expect(check(root)).toEqual([{ fault: 'changelog-trails', path: 'CHANGELOG.md', notice: true,
      message: 'changelog-trails: it lacks v1.0.1' }]);
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    expect(semverMain(['--root', root])).toBe(0);
    expect(log.mock.calls[0][0]).toContain('::notice title=CHANGELOG.md trails the releases::');
    expect(log.mock.calls[0][0]).toContain('release.mjs sync');
  });

  it('says why in every finding', () => {
    const typed = check(repo({ commits: HISTORY, version: '1.1.0' }));
    expect(typed.map((f) => f.message)).toEqual(['version-hand-typed: declares "1.1.0"; the '
      + 'version is derived from the last tag and the commits since it (`node scripts/release/'
      + 'release.mjs plan`), so package.json carries none']);
    expect(check(repo({ commits: HISTORY, changelog: null }))[0].message)
      .toBe('changelog-not-derived: there is no CHANGELOG.md');
    const declared = check(repo({ commits: [...HISTORY, { subject: 'chore(release): v1.1.0' }] }));
    expect(declared[0].path).toMatch(/^[0-9a-f]{12}$/);
    expect(declared[0].message).toBe('release-commit: "chore(release): v1.1.0": a version is '
      + 'never declared; the Release job tags the verified commit with the derived one');
    expect(check(repo({ commits: [...RELEASED, { subject: 'docs: a', tag: 'v1.0.2' }] }))[0])
      .toMatchObject({ fault: 'bump-too-large', path: 'v1.0.2',
        message: 'bump-too-large: v1.0.1 -> v1.0.2 is a patch; the commits since v1.0.1 demand '
          + 'no release' });
    expect(check(repo({ commits: [...RELEASED, { subject: 'feat: a', tag: 'v1.0.2' }] }))[0]
      .message).toContain('demand a minor');
  });

  it('asks git each question once, and keeps why it failed', () => {
    const asked: string[][] = [];
    const run = Object.assign((args: string[]) => {
      asked.push(args);
      run.stderr = args[0] === 'bad' ? 'no such ref' : '';
      return args[0] === 'bad' ? null : `${args.join(' ')}\n`;
    }, { stderr: '' });
    const once = remembered(run);
    expect(once(['log', 'a'])).toBe('log a\n');
    expect(once(['bad'])).toBeNull();
    expect(once.stderr).toBe('no such ref');
    expect(once(['log', 'a'])).toBe('log a\n');
    expect(once.stderr).toBe('');
    expect(asked).toEqual([['log', 'a'], ['bad']]);
  });

  it('reports a selftest that does not refuse what it must', () => {
    expect(selfTest([{ name: 'wrong', faults: ['version-skips'], repo: CASES[0].repo }]))
      .toEqual(['wrong: expected [version-skips] got []']);
  });

  it('exits 0 when it holds, 1 when it refuses, and proves itself', () => {
    quiet();
    expect(semverMain(['--root', repo({ commits: HISTORY })])).toBe(0);
    expect(semverMain(['--root', repo({ commits: HISTORY, version: '1.1.0' })])).toBe(1);
    expect(semverMain(['--self-test'])).toBe(0);
    // This repository's version is derived and its tags follow its commits.
    expect(semverMain([])).toBe(0);
    expect(JSON.parse(readFileSync('package.json', 'utf8')).version).toBeUndefined();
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
    expect(section('v1.0.0', 'd', 'v1.0.0', [])).toContain(
      'conventional commits up to the first release\n(`git log --no-merges v1.0.0`).');
  });

  it('derives the whole file from the tags, newest first, each dated by its commit', () => {
    const root = repo({ commits: HISTORY });
    const run = git(root);
    const day = run(['show', '-s', '--format=%cs', 'HEAD'])!.trim();
    expect(releases(run).map((r) => r.tag)).toEqual(['v1.0.0', 'v1.0.1']);
    const text = derived(run);
    expect(text).toBe(['# Changelog', '', `## v1.0.1 — ${day}`, '',
      'Generated from the conventional commits since the previous release',
      '(`git log --no-merges v1.0.0..v1.0.1`).', '', '### Fixes', '', '- **x** a fix', '',
      `## v1.0.0 — ${day}`, '', 'Generated from the conventional commits up to the first release',
      '(`git log --no-merges v1.0.0`).', '', '### Features', '', '- the first', ''].join('\n'));
    expect(compose([])).toBe('# Changelog\n\n');
    const broken = (a: string[]) => (a[0] === 'show' ? null : run(a));
    expect(() => releases(broken)).toThrow(/git show v1\.0\.0 failed/);
  });

  it('puts the coming release on top exactly as its tag will derive it', () => {
    const root = repo({ commits: HISTORY });
    const run = git(root);
    const coming = pending(run);
    expect(coming).toMatch(/^# Changelog\n\n## v1\.1\.0 — \d{4}-\d{2}-\d{2}\n/);
    expect(coming).toContain('(`git log --no-merges v1.0.1..v1.1.0`)');
    fixtureGit(root)('tag', 'v1.1.0');
    expect(derived(run)).toBe(coming);
    // Nothing releasable: the file as the tags have it.
    expect(pending(run)).toBe(derived(run));
    // Before the first tag.
    expect(pending(git(repo({ commits: [{ subject: 'feat: a' }] })))).toContain(
      '## v0.1.0 — ');
  });

  it('calls released the tags, and in a build of main the version it is', () => {
    const root = repo({ commits: HISTORY });
    const run = git(root);
    const tags = releaseTags(fixtureGit(root)('tag').split('\n')).map((t) => t.slice(1));
    expect(tagged('1.1.0', 'refs/pull/7/merge', run)).toEqual(tags);
    // Without a ref it reads the build's own GITHUB_REF: pinned here, or the test would
    // answer differently in the Pages run of main than in a pull request's (f1be5fef).
    vi.stubEnv('GITHUB_REF', '');
    expect(tagged('1.1.0', undefined, run)).toEqual(tags);
    vi.stubEnv('GITHUB_REF', 'refs/heads/main');
    expect(tagged('1.1.0', undefined, run)).toEqual([...tags, '1.1.0']);
    expect(tagged('1.1.0', 'refs/heads/main', run)).toEqual([...tags, '1.1.0']);
    // Tagged already: listed once.
    expect(tagged(tags.at(-1)!, 'refs/heads/main', run)).toEqual(tags);
  });

  it('judges a file: derived, trailing the newest releases, or not derived', () => {
    const root = repo({ commits: HISTORY });
    const run = git(root);
    const all = releases(run);
    expect(judge(derived(run), run)).toEqual({ wrong: null, trails: [] });
    expect(judge(compose(all.slice(0, 1)), run)).toEqual({ wrong: null, trails: ['v1.0.1'] });
    expect(judge('# Changelog\n\n', run)).toEqual({ wrong: null, trails: ['v1.0.0', 'v1.0.1'] });
    expect(judge(null, run)).toEqual({ wrong: 'there is no CHANGELOG.md', trails: [] });
    expect(judge(derived(run).replace('a fix', 'a hand-typed fix'), run).wrong)
      .toBe('line 10 is "- **x** a hand-typed fix" where the derivation has "- **x** a fix"');
    expect(judge(`${derived(run)}\n`, run).wrong)
      .toMatch(/is "" where the derivation has "\(the end\)"$/);
    expect(judge('# Changelog\n', run).wrong).toBe('line 3 is "(the end)" where the derivation '
      + 'has "## v1.0.1 — ' + `${run(['show', '-s', '--format=%cs', 'HEAD'])!.trim()}"`);
  });

  it('runs from the command line: write, check, pending, one section', () => {
    const root = repo({ commits: HISTORY, changelog: null });
    const run = git(root);
    let out = '';
    const write = (s: string) => {
      out += s;
    };
    expect(changelogMain(['v1.1.0', '2026-12-08', 'v1.0.1..HEAD'], run, write)).toBe(0);
    expect(out).toContain('### Features\n\n- **y** a feature\n');
    expect(out.indexOf('a feature')).toBeLessThan(out.indexOf('### Documentation'));
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(changelogMain(['--check'], run, write, root)).toBe(1);
    expect(error.mock.calls[0][0]).toContain('there is no CHANGELOG.md');
    expect(changelogMain(['--write'], run, write, root)).toBe(0);
    expect(readFileSync(join(root, 'CHANGELOG.md'), 'utf8')).toBe(derived(run));
    expect(changelogMain(['--check'], run, write, root)).toBe(0);
    expect(log).not.toHaveBeenCalled();
    writeFileSync(join(root, 'CHANGELOG.md'), compose(releases(run).slice(0, 1)));
    expect(changelogMain(['--check'], run, write, root)).toBe(0);
    expect(log.mock.calls[0][0]).toBe('::notice title=CHANGELOG.md trails::it lacks v1.0.1; run '
      + '`node scripts/release/release.mjs sync` in a pull request');
    out = '';
    expect(changelogMain(['--pending'], run, write, root)).toBe(0);
    expect(out).toBe(pending(run));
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
  it('plans: publish the derived version when something releasable landed, else nothing', () => {
    expect(plan(repo({ commits: HISTORY }))).toMatchObject({
      action: 'publish', version: '1.1.0', last: 'v1.0.1', bump: 'minor', commits: 1 });
    expect(plan(repo({ commits: RELEASED }))).toMatchObject({
      action: 'none', version: '1.0.1', bump: 'none', commits: 0 });
    expect(plan(repo({ commits: [...RELEASED, { subject: 'test: more' }] }))).toMatchObject({
      action: 'none', version: '1.0.1', range: 'v1.0.1..HEAD' });
    expect(plan(repo({ commits: [{ subject: 'feat: a' }] }))).toMatchObject({
      action: 'publish', version: '0.1.0', last: null, range: 'HEAD' });
  });

  it('cuts a section out of the CHANGELOG', () => {
    const log = '# Changelog\n\n## v1.1.0 — d\n\nnew\n\n## v1.0.0 — d\n\nold\n';
    expect(notes('1.1.0', log)).toBe('new\n');
    expect(notes('1.0.0', log)).toBe('old\n');
    expect(notes('2.0.0', log)).toBeNull();
  });

  it('syncs the CHANGELOG and the records of published releases', () => {
    const root = repo({ commits: HISTORY, changelog: '# Changelog\n' });
    const gh = fakeGh({ 'v1.0.1': { assets: [asset('v1.0.1')] } });
    expect(sync({ root, gh })).toEqual({ wrote: ['CHANGELOG.md', '.ai/repo/releases/v1.0.1.yaml'],
      unrecorded: ['no GitHub release v1.0.0'] });
    expect(check(root)).toEqual([]);
    const yaml = readFileSync(join(root, '.ai/repo/releases/v1.0.1.yaml'), 'utf8');
    expect(yaml).toContain(`sha256: ${createHash('sha256').update('site').digest('hex')}`);
    expect(yaml).toContain('published_at: "2026-12-08T10:00:00Z"');
    // Again: nothing changed, and a release from before the train has no asset to record.
    expect(sync({ root, gh: fakeGh({ 'v1.0.0': { assets: [] } }) })).toEqual({ wrote: [],
      unrecorded: ['v1.0.0 has no site asset'] });
    // A tree without a CHANGELOG gets one.
    rmSync(join(root, 'CHANGELOG.md'));
    expect(sync({ root, gh: fakeGh({}) }).wrote).toEqual(['CHANGELOG.md']);
  });

  it('refuses to sync from a release this branch does not hold', () => {
    const root = repo({ commits: [...HISTORY, { subject: 'fix: z', tag: 'v1.1.0' }] });
    const g = fixtureGit(root);
    const behind = g('rev-parse', 'HEAD~1').trim();
    // The tag is known here, and the branch is behind it.
    g('checkout', '-q', '--detach', behind);
    expect(() => sync({ root, gh: fakeGh({}) })).toThrow(/origin has v1\.1\.0.*git fetch --tags/);
    // The tag is on origin only.
    const stale = (a: string[]) => (a[0] === 'tag' ? 'v1.0.0\nv1.0.1\n' : git(root)(a));
    expect(() => sync({ root, run: stale, gh: fakeGh({}) })).toThrow(/origin has v1\.1\.0/);
    g('remote', 'remove', 'origin');
    expect(() => sync({ root, gh: fakeGh({}) })).toThrow(/git ls-remote origin failed: ./);
    const gh = fakeGh({ 'v7.0.0': { assets: [asset('v7.0.0')] } });
    expect(() => record('v7.0.0', { root, gh })).toThrow(/no local tag v7\.0\.0/);
  });

  it('records only what has a site asset, and says why it could not', () => {
    const root = repo({ commits: HISTORY });
    expect(record('v1.0.1', { root, gh: fakeGh({ 'v1.0.1': { assets: [] } }) })).toBeNull();
    expect(() => record('v9.9.9', { root, gh: fakeGh({}) })).toThrow(/no GitHub release/);
    const broken = (args: string[]) => (args[1] === 'download' ? null
      : fakeGh({ 'v1.0.1': { assets: [asset('v1.0.1')] } })(args));
    expect(() => record('v1.0.1', { root, gh: broken })).toThrow(/could not download/);
  });

  it('writes a release record Majordomus reads', () => {
    expect(recordYaml({ version: '1.2.0', tag: 'v1.2.0', commit: 'a'.repeat(40),
      publishedAt: '2026-12-08T10:00:00Z', url: 'https://x', file: 'site-v1.2.0.tar.gz',
      sha256: 'b'.repeat(64), size: 3 })).toContain('schema: release/v1\nversion: "1.2.0"\n');
  });

  /** A repository whose verified HEAD derives `tag`, and a `gh` whose create tags --target. */
  function verified(commits = [...HISTORY, { subject: 'fix: thank @someone' }]) {
    const root = repo({ commits });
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

  it('the Release job tags the verified commit with the derived version', () => {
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
    expect(v.body()).toContain('thank @​someone');
    expect(v.said).toContain('::notice title=Released v1.1.0::2 commit(s) since v1.0.1, a minor');
    expect(v.said.at(-1)).toContain('release.mjs sync');
    expect(readFileSync(summary, 'utf8')).toContain('## Release\n\nPublished [v1.1.0]');
    // The same job run again finds its own tag and has nothing to do.
    expect(ci(v.opts).action).toBe('none');
    expect(v.said.at(-1)).toBe('Nothing releasable since v1.1.0 (no feat, fix, perf or breaking '
      + 'change); nothing tagged, the version stays 1.1.0.');
  });

  it('the Release job publishes the first release of a repository without tags', () => {
    const v = verified([{ subject: 'feat: a' }]);
    expect(ci(v.opts)).toMatchObject({ action: 'publish', version: '0.1.0' });
    expect(v.calls.find((c) => c[1] === 'create')![2]).toBe('v0.1.0');
    expect(v.said).toContain('::notice title=Released v0.1.0::1 commit(s) since the first '
      + 'commit, a minor');
  });

  it('the Release job refuses a tag that exists elsewhere, and a version below a release', () => {
    const off = verified();
    off.g('checkout', '-q', '--detach', 'v1.0.1');
    off.g('commit', '-q', '--allow-empty', '-m', 'feat: off the trunk');
    off.g('tag', 'v1.1.0');
    off.g('checkout', '-q', off.sha);
    // Another run derived the same version for another commit and won: this one stops.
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

  it('the Release job tags nothing when nothing releasable landed, and says so', () => {
    const said: string[] = [];
    const say = (s: string) => said.push(s);
    const gh = vi.fn(() => null);
    const housekeeping = repo({ commits: [...RELEASED, { subject: 'chore: a' },
      { subject: 'docs: b' }, { subject: 'test: c' }, { subject: 'ci: d' }] });
    expect(ci({ root: housekeeping, sha: 'x', site: 'x', gh, say }).action).toBe('none');
    expect(said.at(-1)).toBe('Nothing releasable since v1.0.1 (no feat, fix, perf or breaking '
      + 'change); nothing tagged, the version stays 1.0.1.');
    expect(gh).not.toHaveBeenCalled();
    const untagged = repo({ commits: [{ subject: 'docs: a' }] });
    ci({ root: untagged, sha: 'x', site: 'x', gh, say });
    expect(said.at(-1)).toContain('since the first commit');
    expect(said.at(-1)).toContain('the version stays 0.0.0');
  });

  it('runs every command from the command line', () => {
    quiet();
    const root = repo({ commits: HISTORY });
    expect(releaseMain(['plan'], { root })).toBe(0);
    expect(releaseMain(['notes', '9.9.9'], { root })).toBe(1);
    const out = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    expect(releaseMain(['notes', '1.0.1'], { root })).toBe(0);
    expect(out).toHaveBeenCalled();
    expect(releaseMain(['prepare'], { root })).toBe(1);
    expect(vi.mocked(console.error).mock.calls.at(-1)?.[0])
      .toContain('there are no release pull requests any more');
    expect(releaseMain(['sync'], { root, gh: fakeGh({}) })).toBe(0);
    expect(vi.mocked(console.log).mock.calls.at(-1)?.[0])
      .toBe('no release record: no GitHub release v1.0.1');
    rmSync(join(root, 'CHANGELOG.md'));
    expect(releaseMain(['sync'], { root, gh: fakeGh({}) })).toBe(0);
    expect(vi.mocked(console.log).mock.calls).toContainEqual(['synced: CHANGELOG.md']);
    const recorded = repo({ commits: RELEASED });
    const gh = fakeGh({ 'v1.0.0': { assets: [asset('v1.0.0')] },
      'v1.0.1': { assets: [asset('v1.0.1')] } });
    expect(releaseMain(['sync'], { root: recorded, gh })).toBe(0);
    expect(releaseMain(['sync'], { root: recorded, gh })).toBe(0);
    expect(vi.mocked(console.log).mock.calls.at(-1)?.[0]).toBe('nothing to sync');
    expect(releaseMain(['record', 'v1.0.1'], { root, gh: fakeGh({ 'v1.0.1': { assets: [] } }) }))
      .toBe(0);
    expect(releaseMain(['ci', '--sha', 'x', '--site', 'x'], { root,
      gh: () => '{"isDraft":true}' })).toBe(1);
    expect(releaseMain(['ci'], { root })).toBe(2);
    expect(releaseMain([], { root })).toBe(2);
    expect(existsSync(join(root, '.ai'))).toBe(false);
  });
});

describe('the version in the UI', () => {
  const info: BuildInfo = { version: '1.2.0', sha: 'abcdef0'.padEnd(40, '1'),
    date: '2026-12-08T23:30:00.000Z' };

  it('is derived from the tags and the commits at build time', () => {
    const root = repo({ commits: HISTORY });
    const head = git(root)(['rev-parse', 'HEAD'])!.trim();
    const at = Number(git(root)(['show', '-s', '--format=%ct', 'HEAD']));
    const built = { version: '1.1.0', sha: head, date: new Date(at * 1000).toISOString() };
    expect(buildInfo(root, {}, git(root))).toEqual(built);
    expect(buildInfo(root, { GITHUB_SHA: head }, git(root))).toEqual(built);
    expect(() => buildInfo(root, { GITHUB_SHA: 'main' })).toThrow(/not a commit sha/);
    // A ZIP download has no git: the build still starts, and shows 0.0.0 alone.
    const zip = buildInfo(root, {}, () => null);
    expect(zip).toEqual({ version: '0.0.0', sha: '', date: '' });
    expect(versionHtml(zip)).toContain('>0.0.0</a></p>');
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
    expect(b.version).toBe(buildInfo().version);
    expect(b.sha).toMatch(/^([0-9a-f]{40})?$/);
    expect(versionHtml()).toContain(`data-sha="${b.sha}"`);
  });
});
