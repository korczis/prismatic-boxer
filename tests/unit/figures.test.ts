import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
// @ts-expect-error -- plain ESM helpers of the README generator, no type declarations
import * as fig from '../../scripts/readme/figures.mjs';
// @ts-expect-error -- see above
import { checkLinks, pages, targets } from '../../scripts/readme/links.mjs';
// @ts-expect-error -- see above
import { humansTxt, robotsTxt, sitemapXml } from '../../scripts/readme/site.mjs';
// @ts-expect-error -- see above
import * as algoglyph from '../../scripts/algoglyph.mjs';
import { ALGOGLYPH_CATALOGUE } from '../../src/landing/algoglyph-catalogue';
import { PLATES } from '../../src/landing/family';

// The illustrated figures, the site's text files, the README link check and the algoglyph
// snapshot: each judged on small inputs whose answer is written here by hand.

const dirs: string[] = [];
function tree(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'boxer-fig-'));
  dirs.push(root);
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}
afterEach(() => {
  while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
  vi.restoreAllMocks();
});

describe('figure helpers', () => {
  it('wraps text at spaces and escapes it', () => {
    expect(fig.wrap('aa bb cc dd', 5)).toEqual(['aa bb', 'cc dd']);
    expect(fig.wrap('', 5)).toEqual([]);
    expect(fig.text(1, 2, '<x>', { mono: true, anchor: 'end', spacing: 2, opacity: 0.5,
      italic: true })).toContain('&lt;x&gt;');
  });

  it('maps points into a box, upside down like a chart', () => {
    const s = fig.scaler([[0, 0], [10, 10]], { x: 0, y: 0, w: 100, h: 50 });
    expect(s([0, 0])).toEqual([0, 50]);
    expect(s([10, 10])).toEqual([100, 0]);
    const flat = fig.scaler([[1, 1]], { x: 0, y: 0, w: 10, h: 10 }, { x: [1, 1], y: [1, 1] });
    expect(flat([1, 1])).toEqual([0, 10]);
  });

  it('tells a circle from a line', () => {
    const circle = Array.from({ length: 12 }, (_, i) => [Math.cos(i), Math.sin(i)]);
    expect(fig.shapeOf(circle)).toBe('circle');
    expect(fig.shapeOf([[0, 0], [0.001, 1], [0, 2]])).toBe('line');
  });

  it('starts and ends a minimum-jerk move at rest', () => {
    expect(fig.minJerk(0)).toBe(0);
    expect(fig.minJerk(1)).toBe(1);
    expect(fig.minJerk(0.5)).toBeCloseTo(0.5);
  });

  it('draws the timeline with an untimed phase hatched', () => {
    const svg = fig.timelineSvg({
      phases: [
        { exercise: 'pushups', kind: 'work', durationS: null },
        { exercise: 'pushups', kind: 'rest', durationS: 30 },
        { exercise: 'shadowbox', kind: 'countdown', durationS: 5 },
        { exercise: 'odd', kind: 'mystery', durationS: 5 },
      ],
      names: { pushups: 'P', shadowbox: 'S' },
    }, { label: 'l', title: 't', work: 'w', rest: 'r', wait: 'x' });
    expect(svg).toContain('url(#hatch)');
    expect(svg).toContain('>P</text>');
    expect(svg).toContain('>S</text>');
  });
});

describe('site text files', () => {
  it('names the sitemap, lists the pages and credits the author', () => {
    expect(robotsTxt('https://x.test/')).toContain('Sitemap: https://x.test/sitemap.xml');
    expect(sitemapXml('https://x.test/', ['', 'a/'])).toContain('<loc>https://x.test/a/</loc>');
    const h = humansTxt({ author: 'A', license: 'MIT', engines: { node: '>=22' },
      devDependencies: { vite: '1', '@types/x': '1' } }, { repo: 'r', site: 's' });
    expect(h).toContain('Author: A');
    expect(h).toContain('Components: vite');
    expect(h).not.toContain('@types');
    expect(humansTxt({ author: 'A', license: 'MIT' }, { repo: 'r', site: 's' }))
      .toContain('Components: ');
  });
});

describe('README link check', () => {
  it('collects relative targets, not addresses, anchors or code', () => {
    const md = '[a](x.md#h) ![i](img/p.png "t") [w](https://x) [h](#top) <img src="b.svg">\n'
      + '```\n[c](inside.md)\n```\n<a href="mailto:x">m</a> [q](y.md?raw=1)';
    expect(targets(md).sort()).toEqual(['b.svg', 'img/p.png', 'x.md', 'y.md']);
  });

  it('finds a link that leads nowhere, relative to its page', () => {
    const root = tree({
      'README.md': '[ok](docs/a.md) [gone](nope.md)',
      'docs/a.md': '[up](../README.md) [img](img/x.png)',
      'docs/img/x.png': '',
    });
    expect(pages(root)).toEqual(['README.md', 'docs/a.md']);
    expect(checkLinks(root)).toEqual([{ page: 'README.md', target: 'nope.md' }]);
    expect(pages(tree({ 'README.md': '' }))).toEqual(['README.md']);
  });

  it('holds on this repository', () => {
    expect(checkLinks(process.cwd())).toEqual([]);
  });
});

describe('algoglyph snapshot', () => {
  const catalogue = {
    roots: ['a', 'b'],
    entries: [
      ...PLATES.map((p) => ({ id: p.id, title: `T ${p.id}`, status: 'live' })),
      { id: 'other', title: 'O', status: 'planned' },
    ],
  };
  const quiet = () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  };
  const family = "export const PLATES: Plate[] = [\n  {\n    id: 'a',\n  },\n  {\n    id: 'b',\n  },\n];\n";

  it('reads the linked plate ids from the family module', () => {
    expect(algoglyph.linkedIds(family)).toEqual(['a', 'b']);
    expect(() => algoglyph.linkedIds('nothing')).toThrow(/PLATES/);
  });

  it('writes a snapshot of the linked plates and counts the live ones', () => {
    const ids = PLATES.map((p) => p.id);
    const text = algoglyph.snapshot(catalogue, ids);
    expect(text).toContain(`"live": ${PLATES.length}`);
    expect(text).toContain('"wings": 2');
    expect(() => algoglyph.snapshot(catalogue, ['missing'])).toThrow(/no plate missing/);
    expect(algoglyph.snapshot({}, [])).toContain('"live": 0');
    // Stamped with the day it was taken: the landing says how old its count is.
    expect(algoglyph.snapshot({}, [], '2026-01-02')).toContain('"taken": "2026-01-02"');
    expect(algoglyph.snapshot({}, [])).toMatch(/"taken": "\d{4}-\d{2}-\d{2}"/);
    expect(ALGOGLYPH_CATALOGUE.taken).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('refuses a plate that is gone, not live or renamed', () => {
    const snap = { plates: [{ id: 'x', title: 'X' }, { id: 'y', title: 'Y' }, { id: 'z',
      title: 'Z' }] };
    const live = { entries: [{ id: 'y', title: 'Y', status: 'planned' },
      { id: 'z', title: 'Zed', status: 'live' }] };
    const out = algoglyph.compare(live, snap);
    expect(out).toHaveLength(3);
    expect(out[0]).toMatch(/x: no such plate/);
    expect(out[1]).toMatch(/not live/);
    expect(out[2]).toMatch(/titled "Zed"/);
    expect(algoglyph.compare({}, { plates: [] })).toEqual([]);
  });

  it('checks the committed snapshot against a catalogue, and writes a new one', async () => {
    quiet();
    const ok = { ok: true, status: 200, json: async () => ({ roots: [], entries:
      ALGOGLYPH_CATALOGUE.plates.map((p) => ({ ...p })) }) };
    const fetch = vi.fn(async () => ok);
    expect(await algoglyph.main(['--check'], { fetch })).toBe(0);
    expect(await algoglyph.main(['--check'], { fetch, snapshot: { ALGOGLYPH_CATALOGUE: {
      plates: [] } } })).toBe(1);
    const writes: string[] = [];
    expect(await algoglyph.main([], { fetch, write: (_p: string, s: string) => writes.push(s) }))
      .toBe(0);
    expect(writes[0]).toContain('ALGOGLYPH_CATALOGUE');
    const down = vi.fn(async () => ({ ok: false, status: 503 }));
    expect(await algoglyph.main(['--check'], { fetch: down })).toBe(12);
  });
});
