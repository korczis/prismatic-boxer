import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  filterReleases, KIND_ORDER, parseChangelog, RELEASED, RELEASES, scopes,
} from '../../src/changelog/changelog';
import { apiAddress, linkRefs, refUrl } from '../../src/ui/changelog';
import { parse } from '../../src/ui/router';
import { pending, tagged } from '../../scripts/release/changelog.mjs';
import { build } from '../../src/ui/version';

const md = readFileSync('CHANGELOG.md', 'utf8');

describe('the changelog as data', () => {
  it('reads every release and every change of CHANGELOG.md, newest first', () => {
    // The page lists pending(): the file, with the release this build is going to be on top.
    const versions = [...md.matchAll(/^## v(\S+) — /gm)].map((m) => m[1]);
    const listed = RELEASES.map((r) => r.version);
    // The file may trail the tags until the release sync writes it; what it holds is listed.
    expect(listed.slice(listed.length - versions.length)).toEqual(versions);
    const file = parseChangelog(md);
    expect(RELEASES.slice(RELEASES.length - file.length)).toEqual(file);
    expect(RELEASES.every((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.date))).toBe(true);
  });

  it('lists the release being built on top, as the release script derives it', () => {
    expect(RELEASES).toEqual(parseChangelog(pending()));
  });

  it('calls released the tagged versions and a build of main, so only one is coming', () => {
    expect([...RELEASED].sort()).toEqual([...tagged(build().version)].sort());
    expect(RELEASES.filter((r) => !RELEASED.has(r.version)).length).toBeLessThanOrEqual(1);
  });

  it('lists the newest release first, every version a plain X.Y.Z', () => {
    expect(RELEASES.length).toBeGreaterThan(0);
    expect(RELEASES.every((r) => /^\d+\.\d+\.\d+$/.test(r.version))).toBe(true);
    const n = (v: string) => v.split('.').map(Number).reduce((a, b) => a * 1000 + b, 0);
    expect(RELEASES.map((r) => n(r.version))).toEqual(RELEASES.map((r) => n(r.version))
      .sort((a, b) => b - a));
  });

  it('takes the scope, the kind and the references of a change', () => {
    const [r] = parseChangelog(['## v2.0.0 — 2026-12-09', '', '### Features', '',
      '- **kernel** cross times (I050, #102)', '- no scope here', '', '### Fixes', '',
      '- **ui** wraps'].join('\n'));
    expect(r).toEqual({ version: '2.0.0', date: '2026-12-09', changes: [
      { kind: 'feat', scope: 'kernel', text: 'cross times (I050, #102)', refs: ['I050', '#102'] },
      { kind: 'feat', scope: '', text: 'no scope here', refs: [] },
      { kind: 'fix', scope: 'ui', text: 'wraps', refs: [] },
    ] });
  });

  it('reads the breaking changes the release script lists first', () => {
    const [r] = parseChangelog(['## v2.0.0 — 2026-12-09', '', '### Breaking changes', '',
      '- **store** drop the v0 journal', '', '### Features', '', '- **store** drop the v0 journal']
      .join('\n'));
    expect(r.changes.map((c) => c.kind)).toEqual(['breaking', 'feat']);
  });

  it('refuses a section it cannot name, so a new kind is never dropped silently', () => {
    expect(() => parseChangelog('## v1.0.0 — 2026-12-09\n### Surprises\n- x'))
      .toThrow(/unknown section "Surprises"/);
  });

  it('filters by kind, scope, version and words, dropping a release left empty', () => {
    const feat = filterReleases(RELEASES, { kind: 'feat' });
    expect(feat.every((r) => r.changes.every((c) => c.kind === 'feat'))).toBe(true);
    const [top] = scopes(RELEASES);
    const scoped = filterReleases(RELEASES, { scope: top[0] });
    expect(scoped.reduce((n, r) => n + r.changes.length, 0)).toBe(top[1]);
    expect(filterReleases(RELEASES, { version: RELEASES[0].version })).toHaveLength(1);
    expect(filterReleases(RELEASES, { match: () => false })).toEqual([]);
    expect(KIND_ORDER).toContain('feat');
  });

  it('links a plan issue to its record and a pull request to GitHub', () => {
    expect(refUrl('I042')).toMatch(/\/blob\/main\/\.ai\/repo\/project\/issues\/I042\.yaml$/);
    expect(refUrl('#92')).toMatch(/\/issues\/92$/);
    expect(linkRefs('squats <b> (I042, #92)')).toContain('&lt;b&gt;');
    expect(linkRefs('squats (I042, #92)').match(/data-testid="change-ref"/g)).toHaveLength(2);
  });

  it('leads the address the API had on this page to its own page, and no other', () => {
    expect(apiAddress(parse('#/zmeny?api'))).toBe('#/api');
    expect(apiAddress(parse('#/zmeny?try=routes&lang=en'))).toBe('#/api?try=routes&lang=en');
    expect(apiAddress(parse('#/zmeny?api&lang=cs'))).toBe('#/api?lang=cs');
    expect(apiAddress(parse('#/zmeny?kind=feat'))).toBeNull();
    expect(apiAddress(parse('#/zmeny'))).toBeNull();
  });

  it('escapes the words exactly once, so \' " & < > read as themselves', () => {
    const text = `the carousel's "cards" & <b>news</b> (I069, #39)`;
    const html = linkRefs(text);
    // An apostrophe's entity (&#39;) is not a pull request reference.
    expect(html.match(/data-testid="change-ref"/g)).toHaveLength(2);
    expect(html).not.toContain('&amp;#39;');
    expect(html).not.toMatch(/&<a /);
    expect(html).not.toContain('<b>');
    // What a browser shows: the links' tags dropped, each entity read once.
    const entities: Record<string, string> = {
      '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'",
    };
    const shown = html.replace(/<a [^>]*>|<\/a>/g, '')
      .replace(/&(?:amp|lt|gt|quot|#39);/g, (e) => entities[e]);
    expect(shown).toBe(text);
    expect([...html.matchAll(/">(I\d{3}|#\d+)<\/a>/g)].map((m) => m[1])).toEqual(['I069', '#39']);
  });
});
