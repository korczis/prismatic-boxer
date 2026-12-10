import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { pending } from '../../scripts/release/changelog.mjs';
import * as loaded from '../../src/changelog/changelog';
import { parseChangelog, type Release } from '../../src/changelog/parse';
import { MESSAGES } from '../../src/i18n/t';
import { liveCards } from '../../src/landing/live-cards';
import {
  changesHref, deriveNews, featureFacts, featureOfScope, news, newsAnchor, parsePlays, playing,
  releasedNews, type FeatureFacts,
} from '../../src/landing/news';

// The landing's news derived from the changelog and the feature records (src/landing/news.ts),
// and the pure changelog parser it reads (src/changelog/parse.ts).

const release = (version: string, changes: Array<[string, string, string?]>): Release => ({
  version, date: '2026-12-09',
  changes: changes.map(([kind, scope, text]) => ({ kind: kind as 'feat', scope,
    text: text ?? `${scope} change`, refs: [] })),
});
const feature = (id: string, extra: Partial<FeatureFacts> = {}): FeatureFacts => ({
  id, tags: [], weight: 50, opens: `app/#/${id}`, path: `.ai/repo/features/${id}.md`, ...extra,
});

describe('the changelog parser', () => {
  it('is pure: no bundler import, the same parse the page reads', () => {
    const src = readFileSync('src/changelog/parse.ts', 'utf8');
    expect(src).not.toMatch(/\?raw|import\.meta|node:fs/);
    expect(loaded.parseChangelog).toBe(parseChangelog);
    expect(loaded.RELEASES.length).toBe(parseChangelog(pending()).length);
  });
});

describe('a scope names a feature', () => {
  const features = [feature('academy', { tags: ['lessons'] }),
    feature('heavy', { tags: ['shared'], weight: 40 }),
    feature('light', { tags: ['shared'], weight: 10 }),
    feature('also', { tags: ['shared'], weight: 10 })];

  it('by its id first, else by a tag, the lightest record first, then by id', () => {
    expect(featureOfScope('academy', features)!.id).toBe('academy');
    expect(featureOfScope('lessons', features)!.id).toBe('academy');
    expect(featureOfScope('shared', features)!.id).toBe('also');
    expect(featureOfScope('nothing', features)).toBeUndefined();
  });
});

describe('the news of a changelog', () => {
  const features = [feature('academy', { plays: 'technique=1-2-3', doc: 'docs/app.md' }),
    feature('plans', { tags: ['workout'] }), feature('glossary')];
  const releases = [
    release('1.2.0', [['fix', 'academy'], ['feat', 'plans', 'plans a'], ['feat', 'workout'],
      ['feat', '', 'no scope'], ['feat', 'unknown']]),
    release('1.1.0', [['feat', 'academy', 'academy b'], ['feat', 'plans', 'older plans']]),
    release('1.0.0', [['feat', 'academy', 'academy a']]),
  ];
  const entries = deriveNews(releases, features);

  it('lists each feature once, at the newest release whose feat changes name it', () => {
    expect(entries.map((e) => [e.id, e.version])).toEqual([['plans', '1.2.0'],
      ['academy', '1.1.0']]);
    // Every scope of that release which names it, and only that release's changes.
    expect(entries[0]).toMatchObject({ scopes: ['plans', 'workout'],
      changes: ['plans a', 'workout change'], opens: 'app/#/plans' });
    expect(entries[1]).toMatchObject({ changes: ['academy b'], doc: 'docs/app.md',
      plays: { technique: '1-2-3' } });
    expect(entries[0].doc).toBeUndefined();
    expect(entries[0].plays).toBeUndefined();
  });

  it('gives the carousel the entries that play, and links each one', () => {
    expect(playing(entries).map((e) => e.id)).toEqual(['academy']);
    expect(newsAnchor('academy')).toBe('novinka-academy');
    // Made news by changes of two scopes (plans, workout): #/zmeny filters by one scope, so the
    // link drops it and shows every change that made the entry news.
    expect(changesHref(entries[0])).toBe('#/zmeny?v=1.2.0&kind=feat');
    expect(changesHref(entries[1])).toBe('#/zmeny?v=1.1.0&kind=feat&scope=academy');
  });

  it('reads a Plays line, and refuses a key it does not know or a key without a value', () => {
    expect(parsePlays('exercise=shadowbox camera=front hidden=hips,knees', 'r'))
      .toEqual({ exercise: 'shadowbox', camera: 'front', hidden: ['hips', 'knees'] });
    expect(parsePlays(' plan=zacatecnik colorBy=speed ', 'r'))
      .toEqual({ plan: 'zacatecnik', colorBy: 'speed' });
    expect(() => parsePlays('speed=2', 'r.md')).toThrow(/r\.md: Plays "speed=2"/);
    expect(() => parsePlays('exercise=', 'r.md')).toThrow(/not one of/);
  });
});

describe('the news of a repository', () => {
  const record = (id: string, tags: string, landing: string) => `---\nschema: feature/v1\n`
    + `id: ${id}\nkind: feature\nstatus: stable\nweight: 20\ntags: [${tags}]\n`
    + `docs: [docs/${id}.md]\n---\n\n## On the landing\n\n${landing}\n`;
  const root = mkdtempSync(join(tmpdir(), 'news-'));
  const features = join(root, '.ai/repo/features');
  mkdirSync(features, { recursive: true });
  const log = (lines: string[]) => ['# Changelog', '', '## v1.1.0 — 2026-12-10', '',
    '### Features', '', ...lines, ''].join('\n');
  const set = (text: string | undefined) => {
    (globalThis as { __CHANGELOG__?: unknown }).__CHANGELOG__ = text;
  };
  afterEach(() => set(undefined));

  it('reads the records\' Opens, Plays, tags and documents, shown statuses only', () => {
    writeFileSync(join(features, 'squat.md'), record('squat', 'legs',
      '- Opens: `app/#/navody?ex=squats`\n- Plays: `exercise=squats`'));
    writeFileSync(join(features, 'gone.md'), record('gone', 'x', '- Opens: `app/#/x`')
      .replace('status: stable', 'status: deprecated'));
    writeFileSync(join(features, 'bare.md'), record('bare', 'y', '').replace(/docs: .*\n/, ''));
    expect(featureFacts(root)).toEqual([
      { id: 'bare', tags: ['y'], weight: 20, opens: 'projekt/#f-bare',
        path: '.ai/repo/features/bare.md' },
      { id: 'squat', tags: ['legs'], weight: 20, opens: 'app/#/navody?ex=squats',
        plays: 'exercise=squats', doc: 'docs/squat.md', path: '.ai/repo/features/squat.md' },
    ]);
  });

  it('adds a card when a record with a Plays line gains a feat change, with no other edit', () => {
    writeFileSync(join(root, 'CHANGELOG.md'), log(['- **legs** squats counted to depth']));
    const before = liveCards('/', releasedNews(root));
    expect(before.map((c) => c.id)).toEqual(['squat']);
    writeFileSync(join(features, 'jab.md'), record('jab', 'punch',
      '- Opens: `app/#/slovnik`\n- Plays: `technique=jab`'));
    writeFileSync(join(root, 'CHANGELOG.md'), log(['- **punch** the jab, graded',
      '- **legs** squats counted to depth']));
    const after = liveCards('/', releasedNews(root));
    expect(after.map((c) => [c.id, c.href, c.news, c.version])).toEqual([
      ['jab', '/app/#/slovnik', '#novinka-jab', '1.1.0'],
      ['squat', '/app/#/navody?ex=squats', '#novinka-squat', '1.1.0']]);
  });

  it('lists the build\'s changelog: the Vite config\'s, else the release script\'s', () => {
    const other = mkdtempSync(join(tmpdir(), 'news-'));
    mkdirSync(join(other, '.ai/repo/features'), { recursive: true });
    writeFileSync(join(other, '.ai/repo/features/jab.md'), record('jab', 'punch',
      '- Opens: `app/#/slovnik`'));
    set(log(['- **punch** the jab, graded']));
    expect(news(other).map((e) => e.id)).toEqual(['jab']);
    // Read once per build.
    set(log([]));
    expect(news(other).map((e) => e.id)).toEqual(['jab']);
    set(undefined);
    expect(news()).toEqual(deriveNews(parseChangelog(pending()), featureFacts()));
  });
});

describe('the news of this repository', () => {
  const entries = news();

  it('holds the newest releases\' features, each with its words in both languages', () => {
    expect(entries.length).toBeGreaterThan(0);
    for (const e of entries) {
      for (const field of ['title', 'line', 'action']) {
        const m = MESSAGES.get(`showcase.feature.${e.id}.${field}`);
        expect(m?.cs && m.en, `${e.id}.${field}`).toBeTruthy();
      }
      expect(e.opens).toMatch(/^(app|projekt)\//);
    }
  });

  it('gives every record that says what it plays a card: a Plays line needs a feat change', () => {
    const plays = featureFacts().filter((f) => f.plays).map((f) => f.id).sort();
    expect(playing(entries).map((e) => e.id).sort()).toEqual(plays);
    expect(liveCards('/').map((c) => c.id)).toEqual(playing(entries).map((e) => e.id));
  });

  it('gives the README the releases CHANGELOG.md holds, without the coming one', () => {
    const file = parseChangelog(readFileSync('CHANGELOG.md', 'utf8')).map((r) => r.version);
    for (const e of releasedNews()) expect(file).toContain(e.version);
  });
});
