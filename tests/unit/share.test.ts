import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { afterAll, describe, expect, it, vi } from 'vitest';
import {
  BREAKAGES, checkShare, checkSharePage, fixturePage, fixtureSite, locs, main as headMain,
  selfTest, selfTestPages,
} from '../../scripts/gates/head.mjs';
import { files as claimFiles } from '../../scripts/gates/claims.mjs';
// @ts-expect-error -- plain ESM helpers of the share generator, no type declarations
import * as card from '../../scripts/share/card.mjs';
// @ts-expect-error -- see above
import { sharePageHtml } from '../../scripts/share/html.mjs';
// @ts-expect-error -- see above
import * as P from '../../scripts/share/pages.mjs';
// @ts-expect-error -- see above
import * as png from '../../scripts/share/png.mjs';
// @ts-expect-error -- see above
import * as site from '../../scripts/share/site.mjs';
// @ts-expect-error -- see above
import { inputs, render, routesIn, sha256, write } from '../../scripts/share.mjs';
// @ts-expect-error -- see above
import { sitemapXml } from '../../scripts/readme/site.mjs';
import * as entityRoute from '../../src/entities/route';
import * as registry from '../../src/entities/registry';
import * as story from '../../src/landing/story';
import * as figure from '../../src/ui/figure';
import * as routes from '../../src/ui/routes';
import { alternates } from '../../src/i18n/scheme.mjs';
import { publicPrecache } from '../../src/pwa/precache';
import * as share from '../../src/ui/share';

// The share pages (src/ui/share.ts, scripts/share.mjs): their addresses, tags, cards and images,
// and the head gate that refuses a broken one. Chromium's raster runs in the build (CI); here the
// images are this module's own PNGs, which is what the gate reads anyway.

const M = { registry, routes, entityRoute, share, figure, story };
const R = render(M);
const SITE = story.SITE_URL;
const dirs: string[] = [];
const temp = () => {
  const d = mkdtempSync(join(tmpdir(), 'boxer-share-test-'));
  dirs.push(d);
  return d;
};
afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

type Page = {
  route: string; locale: string; path: string; url: string; image: string; title: string;
  kicker: string; summary: string; fact: string | null; en?: string; alt: string; type: string;
  headTitle: string; description: string; fallbacks: string[];
  figures: Array<{ spec: figure.FigureSpec; marks: number[]; label: string }>;
  jsonLd: Record<string, unknown>; alternates: share.Alternate[];
};
const pages = R.pages as Page[];
const pageOf = (route: string, locale = 'cs') =>
  pages.find((p) => p.route === route && p.locale === locale)!;
const fileOf = (route: string, locale = 'cs') =>
  (R.files as Array<{ page: Page; html: string; svg: string }>)
    .find((f) => f.page.route === route && f.page.locale === locale)!;

describe('share addresses (src/ui/share.ts)', () => {
  it('maps a route to its share page and back, in both languages', () => {
    expect(share.routeOnly('#/plany?plan=x')).toBe('/plany');
    expect(share.routeOnly('')).toBe('/');
    expect(share.sharePath('/k/exercise/squats')).toBe('s/k/exercise/squats/');
    expect(share.sharePath('#/navody?t=jab', 'en')).toBe('en/s/navody/');
    expect(share.sharePath('/')).toBe('s/');
    expect(share.routeOfShare('s/k/exercise/squats/'))
      .toEqual({ route: '/k/exercise/squats', locale: 'cs' });
    expect(share.routeOfShare('/en/s/')).toEqual({ route: '/', locale: 'en' });
    expect(share.routeOfShare('cs/s/plany/')).toBeNull();
    expect(share.routeOfShare('app/')).toBeNull();
    expect(share.localised('app/', 'en')).toBe('en/app/');
    expect(share.shareUrl('/plany', 'https://x.test/', 'en')).toBe('https://x.test/en/s/plany/');
    expect(share.shareImageUrl('/plany', 'https://x.test/'))
      .toBe('https://x.test/s/plany/og.png');
    expect(share.shareDepth('/k/exercise/squats', 'en')).toBe(5);
    expect(share.appAddress('/k/exercise/squats')).toBe('../../../../app/#/k/exercise/squats');
    expect(share.appAddress('/', 'en', 'cs')).toBe('../../app/#/');
    expect(share.appAddress('/plany', 'en')).toBe('../../../en/app/#/plany');
  });

  it('writes every tag of a preview, with language alternates only where they exist', () => {
    const meta = {
      url: 'https://x.test/s/a/', locale: 'cs' as const, title: 'A <b>', description: 'D "q"',
      image: 'https://x.test/s/a/og.png', imageAlt: 'Alt', type: 'article' as const,
      siteName: 'S', alternates: share.shareAlternates('/a', 'https://x.test/'),
      jsonLd: { name: '</script>' },
    };
    const head = share.shareHead(meta);
    expect(head).toContain('<title>A &lt;b&gt;</title>');
    expect(head).toContain('<meta name="description" content="D &quot;q&quot;">');
    // x-default is whatever the i18n scheme names (its alternates()), never chosen here.
    const xDefault = alternates('s/a/', 'https://x.test/').find((a) => a.hreflang === 'x-default')!;
    expect(head).toContain(`<link rel="alternate" hreflang="x-default" href="${xDefault.href}">`);
    expect(head).toContain('<meta property="og:locale" content="cs_CZ">');
    expect(head).toContain('<meta property="og:locale:alternate" content="en_GB">');
    expect(head).toContain('{"name":"\\u003c/script>"}');
    const bare = share.shareHead({ ...meta, alternates: undefined, jsonLd: undefined },
      { text: false });
    expect(bare).not.toContain('<title>');
    expect(bare).not.toContain('hreflang');
    expect(bare).not.toContain('ld+json');
  });

  it('fills the app head from its own title and description, and nothing else', () => {
    const html = '<head><title>T</title><meta name="description"\n content="a\n  b" />'
      + `${share.SHARE_HEAD_MARK}</head>`;
    const out = share.appHead(html, 'https://x.test/', { siteName: 'S', imageAlt: 'I' });
    expect(out).toContain('<meta property="og:title" content="T">');
    expect(out).toContain('<meta property="og:description" content="a b">');
    expect(out).toContain('<link rel="canonical" href="https://x.test/app/">');
    expect(out).toContain('<meta property="og:image" content="https://x.test/og/og.png">');
    expect(share.appHead('<head></head>', 'https://x.test/', { siteName: 'S', imageAlt: 'I' }))
      .toBe('<head></head>');
    expect(share.appHead(`<head>${share.SHARE_HEAD_MARK}</head>`, 'https://x.test/',
      { siteName: 'S', imageAlt: 'I' })).toContain('<meta property="og:title" content="S">');
    expect(share.shareWord('open', 'cs')).toBe('Otevřít v aplikaci');
    expect(share.shareWord('open', 'en')).toBe('Open in the app');
  });

  it('the app figure rings the joints a page is about, and only when asked', () => {
    const spec = { motion: 'shadowbox' as const, from: 0, to: 600, hand: 'left' as const };
    const ringed = figure.figureSvg(spec, { marks: [15] });
    expect(ringed.match(/class="fig-mark"/g)).toHaveLength(1);
    expect(ringed).toContain('.fig-mark{');
    expect(figure.figureSvg(spec)).not.toContain('fig-mark');
  });
});

describe('the share pages (scripts/share/pages.mjs)', () => {
  const world = registry.buildWorld({ sessions: [] });
  const routeCount = routes.ROUTES.length;
  const kinds = world.kinds.filter((k) => !k.personal);
  const rows = kinds.reduce((n, k) => n + world.rows(k.id).length, 0);

  it('has one page per route, kind index and row, in every language', () => {
    const list = P.shareRoutes(inputs(M));
    expect(list).toHaveLength(routeCount + kinds.length + rows);
    expect(new Set(list).size).toBe(list.length);
    expect(list).not.toContain('/k/session');
    expect(pages).toHaveLength(list.length * share.LOCALES.length);
    for (const p of pages) {
      expect(p.title.length).toBeGreaterThan(0);
      expect(p.description.length).toBeLessThanOrEqual(P.DESCRIPTION_MAX);
      expect(p.figures.length).toBeGreaterThan(0);
      expect(p.url).toBe(`${SITE}${p.path}`);
    }
  });

  it('says a row in its own words and draws its own figure', () => {
    const jab = pageOf('/k/technique/jab');
    expect(jab.title).toBe(world.get({ kind: 'technique', id: 'jab' })!.title);
    expect(jab.en).toBe('jab (1)');
    expect(jab.kicker).toMatch(/^Technika · /);
    expect(jab.figures[0].spec).toEqual(world.get({ kind: 'technique', id: 'jab' })!.figure);
    expect(jab.figures[0].marks).toEqual([15]);
    expect(jab.jsonLd['@type']).toBe('DefinedTerm');
    expect(jab.type).toBe('article');
    const en = pageOf('/k/technique/jab', 'en');
    expect(en.title).toBe('jab (1)');
    expect(en.en).toBe(jab.title);
    expect(en.fallbacks).toContain('entity.summary');
    expect(en.fallbacks).not.toContain('entity.title');
    expect(pageOf('/k/exercise/squats').jsonLd['@type']).toBe('ExercisePlan');
    expect(pageOf('/k/exercise').jsonLd['@type']).toBe('DefinedTermSet');
    expect(pageOf('/k/exercise').figures).toHaveLength(P.PANELS);
    expect(pageOf('/trenink').jsonLd['@type']).toBe('WebPage');
    expect(pageOf('/k').fact).toMatch(/^\d+ stránek · \d+ odkazů$/);
    expect(pageOf('/trenink', 'en').fact).toBe(share.shareWord('tagline', 'en'));
  });

  it('picks a fact that is short, not personal, not the group and no claim', () => {
    const facts = (rows: Array<[string, unknown[]]>, facet = 'G') => ({
      facet, sections: [{ blocks: [{ t: 'facts', rows }] }],
    });
    expect(P.factOf(facts([['Skupina', ['G']], ['Dny', ['3 tréninky']]])))
      .toBe('Dny: 3 tréninky');
    expect(P.factOf(facts([['Údery', ['máš 0 z 200']], ['Přesnost', ['1 desetinné místo']],
      ['Soubor', ['src/a.ts']]]))).toBe('Soubor: src/a.ts');
    expect(P.factOf(facts([['Soubor', ['src/a.ts']], ['Symbol', [{ constant: 'X', value: 'v' }]],
    ]))).toBe('Symbol: v');
    expect(P.factOf(facts([['Dlouhé', ['x'.repeat(P.FACT_MAX)]]]))).toBeNull();
    expect(P.plain(['a', { ref: { kind: 'k', id: 'i' }, text: 'b' }])).toBe('ab');
  });

  it('finds a figure for every row: its own, its motion, a related one or the first', () => {
    const metric = world.get({ kind: 'metric', id: 'wristSpeed' })!;
    expect(P.figureOf(world, metric, null).spec.motion).toBe('shadowbox');
    expect(P.figureOf(world, metric, null).marks).toEqual([15, 16]);
    const lone = { ...metric, hook: { key: 'x' }, charts: [] };
    const empty = { out: () => [], back: () => [], get: () => undefined };
    expect(P.figureOf(empty, lone, 'fallback')).toBe('fallback');
    const squats = world.get({ kind: 'exercise', id: 'squats' })!;
    const via = { ...empty, back: () => [{ from: { kind: 'exercise', id: 'squats' } }],
      get: () => squats };
    expect(P.figureOf(via, lone, 'fallback')).toEqual({ spec: squats.figure, marks: [],
      of: squats });
    const combo = world.get({ kind: 'combo', id: '1-2' })!;
    expect(P.figureOf(world, combo, null).marks).toEqual([]);
  });

  it('cuts long text at a word and refuses an id that is no path segment', () => {
    expect(P.clip('short')).toBe('short');
    expect(P.clip('aaa bbb ccc ddd', 10)).toBe('aaa bbb…');
    const x = inputs(M);
    const broken = { ...x.world, rows: (k: string) => (k === 'exercise'
      ? [{ ...x.world.rows('exercise')[0], id: 'a b' }] : x.world.rows(k)) };
    expect(() => P.sharePages({ ...x, world: broken })).toThrow(/no plain path segment/);
  });

  it('counts the English that falls back to Czech, by field', () => {
    const counts = P.fallbackCounts(pages);
    expect(counts['entity.summary']).toBe(rows);
    expect(counts['route.label']).toBe(routeCount);
    expect(P.fallbackCounts(pages.filter((p) => p.locale === 'cs'))).toEqual({});
  });

  it('says a route in the language the app speaks it in', async () => {
    const english = routes.ROUTES.map((r) => ({ ...r, label: `EN ${r.label}`, blurb: 'EN' }));
    const same = routes.ROUTES.map((r) => ({ ...r }));
    const all = P.sharePages({ ...inputs(M), routesIn: { cs: routes.ROUTES, en: english } });
    const en = all.find((p: Page) => p.route === '/plany' && p.locale === 'en');
    expect(en.title).toBe(`EN ${routes.ROUTES[2].label}`);
    expect(en.fallbacks).not.toContain('route.label');
    const untranslated = P.sharePages({ ...inputs(M), routesIn: { en: same } })
      .find((p: Page) => p.route === '/plany' && p.locale === 'en');
    expect(untranslated.fallbacks).toContain('route.label');
    const loaded = await routesIn(process.cwd(), share);
    expect(loaded.en[2].label).not.toBe(loaded.cs[2].label);
    expect(Object.hasOwn(globalThis, 'document')).toBe(false);
  }, 60_000);
});

describe('the share card and the page', () => {
  it('draws the same bytes for the same page, at 1200 x 630, with its words', () => {
    const f = fileOf('/k/technique/jab');
    expect(render(M).files.find((g: { page: Page }) => g.page === undefined)).toBeUndefined();
    const again = card.shareCardSvg(f.page, { figureSvg: figure.figureSvg, site: SITE });
    expect(again).toBe(f.svg);
    expect(f.svg).toContain('width="1200" height="630"');
    expect(f.svg).toContain('jab (1)');
    expect(f.svg).toContain('class="fig-pose"');
    expect(f.svg).toContain('korczis.github.io/prismatic-boxer</text>');
    expect(fileOf('/k/exercise').svg.match(/<svg x=/g)).toHaveLength(P.PANELS);
  });

  it('sizes and wraps text so it stays in its column', () => {
    expect(card.titleSize('Kliky', 600)).toBe(72);
    expect(card.titleSize('SHADOWBOX_MIN_PUNCH_SPEED_FACTOR', 600)).toBeLessThan(52);
    expect(card.titleSize('x'.repeat(200), 600)).toBe(32);
    expect(card.emOf('ABC')).toBeGreaterThan(card.emOf('abc'));
    const ls = card.lines('slovo '.repeat(60), 300, 25, 2);
    expect(ls).toHaveLength(2);
    expect(ls[1].endsWith('…')).toBe(true);
    expect(card.lines('a b', 300, 25, 2)).toEqual(['a b']);
  });

  it('writes a page a crawler reads and a browser leaves for the app', () => {
    const f = fileOf('/k/exercise/squats', 'en');
    expect(f.html).toContain('<html lang="en"');
    expect(f.html).toContain('href="../../../../../icons/icon.svg"');
    expect(f.html).toContain('href="../../../../../en/app/#/k/exercise/squats"');
    expect(f.html).toContain('location.replace(');
    expect(f.html).not.toContain('http-equiv="refresh"');
    const cs = sharePageHtml(f.page, share, { siteName: 'S', appLocale: 'cs' });
    expect(cs).toContain('href="../../../../../app/#/k/exercise/squats"');
    expect(sharePageHtml(f.page, share, { siteName: 'S' })).toContain('en/app/#');
  });
});

describe('the share images (scripts/share/png.mjs)', () => {
  /** A PNG of `rgb` with bytes per pixel `bpp` (3 or 4) and every row filtered by `filter`. */
  function filtered(width: number, height: number, px: Buffer, bpp: number, filter: number) {
    const stride = width * bpp;
    const raw = Buffer.alloc(height * (stride + 1));
    for (let y = 0; y < height; y += 1) {
      raw[y * (stride + 1)] = filter;
      for (let i = 0; i < stride; i += 1) {
        const x = px[y * stride + i];
        const a = i >= bpp ? px[y * stride + i - bpp] : 0;
        const b = y ? px[(y - 1) * stride + i] : 0;
        const c = y && i >= bpp ? px[(y - 1) * stride + i - bpp] : 0;
        const p = a + b - c;
        const pr = Math.abs(p - a) <= Math.abs(p - b) && Math.abs(p - a) <= Math.abs(p - c) ? a
          : Math.abs(p - b) <= Math.abs(p - c) ? b : c;
        const pred = [0, a, b, (a + b) >> 1, pr][filter];
        raw[y * (stride + 1) + 1 + i] = (x - pred) & 0xff;
      }
    }
    const chunk = (type: string, data: Buffer) => {
      const len = Buffer.alloc(4);
      len.writeUInt32BE(data.length);
      const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
      const crc = Buffer.alloc(4);
      crc.writeUInt32BE(png.crc32(body));
      return Buffer.concat([len, body, crc]);
    };
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(width, 0);
    ihdr.writeUInt32BE(height, 4);
    ihdr.set([8, bpp === 4 ? 6 : 2, 0, 0, 0], 8);
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr),
      chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
  }

  it('reads every row filter of RGB and RGBA screenshots', () => {
    const [w, h] = [7, 5];
    for (const bpp of [3, 4]) {
      const px = Buffer.from(Array.from({ length: w * h * bpp }, (_, i) => (i * 37 + 11) % 256));
      const rgb = Buffer.alloc(w * h * 3);
      for (let i = 0; i < w * h; i += 1) px.copy(rgb, i * 3, i * bpp, i * bpp + 3);
      for (const filter of [0, 1, 2, 3, 4]) {
        const d = png.decodePng(filtered(w, h, px, bpp, filter));
        expect([d.width, d.height]).toEqual([w, h]);
        expect(d.rgb.equals(rgb)).toBe(true);
      }
    }
  });

  it('writes an indexed PNG that is exact up to 256 colours and stamped', () => {
    const [w, h] = [16, 16];
    const rgb = Buffer.from(Array.from({ length: w * h * 3 }, (_, i) => (i % 3 === 0
      ? Math.floor(i / 3) : 9)));
    const out = png.encodePng({ width: w, height: h, rgb }, { [png.STAMP]: 'abc', a: 'b' });
    expect(png.decodePng(out).rgb.equals(rgb)).toBe(true);
    expect(png.textOf(out)).toEqual({ [png.STAMP]: 'abc', a: 'b' });
    expect(png.encodePng({ width: w, height: h, rgb }, { [png.STAMP]: 'abc', a: 'b' })
      .equals(out)).toBe(true);
    expect(png.quantise(rgb).exact).toBe(true);
  });

  it('maps more than 256 colours to the nearest of the most frequent', () => {
    // 300 colours, each twice: the palette keeps the 256 lowest, (0..127, 0 or 200).
    const [w, h] = [300, 2];
    const rgb = Buffer.alloc(w * h * 3);
    for (let i = 0; i < w * h; i += 1) rgb.set([i % 150, i % 300 >= 150 ? 200 : 0, 0], i * 3);
    const q = png.quantise(rgb);
    expect(q.exact).toBe(false);
    expect(q.palette).toHaveLength(256);
    expect(q.palette[q.at((149 << 16) | (200 << 8))]).toBe((127 << 16) | (200 << 8));
    q.done();
    const back = png.decodePng(png.encodePng({ width: w, height: h, rgb })).rgb;
    expect([...back.subarray(299 * 3, 299 * 3 + 3)]).toEqual([127, 200, 0]);
  });

  it('refuses what it cannot read', () => {
    expect(() => png.chunks(Buffer.from('nope'))).toThrow(/signature/);
    expect(png.textOf(Buffer.from('nope'))).toEqual({});
    const ok = filtered(2, 2, Buffer.alloc(12), 3, 0);
    const interlaced = Buffer.from(ok);
    interlaced[8 + 8 + 12] = 1;
    expect(() => png.decodePng(interlaced)).toThrow(/unsupported/);
    const badFilter = filtered(2, 2, Buffer.alloc(12), 3, 0);
    const noIhdr = Buffer.concat([badFilter.subarray(0, 8), badFilter.subarray(33)]);
    expect(() => png.decodePng(noIhdr)).toThrow(/IHDR/);
    const wrong = filtered(2, 1, Buffer.alloc(6), 3, 0);
    const raw = Buffer.from([7, 0, 0, 0, 0, 0, 0]);
    const at = wrong.indexOf('IDAT');
    const idat = deflateSync(raw);
    const len = Buffer.alloc(4);
    len.writeUInt32BE(idat.length);
    const body = Buffer.concat([Buffer.from('IDAT'), idat]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(png.crc32(body));
    const fixed = Buffer.concat([wrong.subarray(0, at - 4), len, body, crc,
      wrong.subarray(wrong.indexOf('IEND') - 4)]);
    expect(() => png.decodePng(fixed)).toThrow(/unknown filter 7/);
  });
});

describe('writing the share pages (scripts/share.mjs)', () => {
  it('writes every page and card, clears what an earlier run left, and counts', async () => {
    const out = temp();
    mkdirSync(join(out, 's/old'), { recursive: true });
    const some = R.files.slice(0, 3);
    const log = vi.fn();
    expect(await write(out, some, { raster: false, log })).toBe(0);
    expect(existsSync(join(out, 's/old'))).toBe(false);
    for (const f of some) {
      expect(readFileSync(join(out, f.page.path, 'index.html'), 'utf8')).toBe(f.html);
      expect(readFileSync(join(out, f.page.path, 'og.svg'), 'utf8')).toBe(f.svg);
    }
    expect(log.mock.calls[0][0]).toMatch(/^share: 3 pages, 0 images/);
    expect(sha256('a')).toBe(createHash('sha256').update('a').digest('hex'));
  });
});

describe('the sitemap and the README of the share pages', () => {
  it('lists every share page in every language with its alternates', () => {
    const entries = site.sitemapEntries(inputs(M), share);
    expect(entries).toHaveLength(pages.length / share.LOCALES.length);
    expect(entries[0]).toBe('s/');
    const xml = sitemapXml('https://x.test/', ['', entries[0]]);
    expect(xml).toContain('<xhtml:link rel="alternate" hreflang="en" '
      + 'href="https://x.test/en/s/"/>');
    expect(locs(xml)).toEqual(['https://x.test/', 'https://x.test/en/',
      'https://x.test/s/', 'https://x.test/en/s/']);
    const committed = locs(readFileSync('public/sitemap.xml', 'utf8'));
    for (const p of pages) expect(committed).toContain(p.url);
  });

  it('keeps the share pages out of the service worker\'s precache', () => {
    expect(publicPrecache(['s/a/index.html', 'en/s/a/og.png', 's/og.svg', 'icons/icon.svg']))
      .toEqual(['icons/icon.svg']);
    // They are written after vite build, whose last plugin writes the worker's manifest.
    const build = JSON.parse(readFileSync('package.json', 'utf8')).scripts.build as string;
    expect(build.indexOf('scripts/share.mjs')).toBeGreaterThan(build.indexOf('vite build'));
  });

  it('counts the pages for the README and names its example cards', () => {
    const x = inputs(M);
    const md = site.shareRegion({ ...x, pages });
    expect(md).toContain(`${pages.length / 2} share pages in each of 2 languages`);
    expect(md).toContain('`entity.summary` ×');
    expect(site.shareRegion({ ...x, pages: pages.filter((p) => p.locale === 'cs') }))
      .toContain('Every English page has its own English text.');
    const ex = site.examples(x.world);
    expect(ex).toHaveLength(2);
    expect(site.examplePath(ex[0])).toMatch(/^docs\/img\/share-exercise-\w+\.svg$/);
    expect(readFileSync(site.examplePath(ex[0]), 'utf8'))
      .toBe(fileOf(`/k/${ex[0].kind}/${ex[0].id}`).svg);
  });
});

describe('head gate: the share pages', () => {
  /** A real page of the generator, with a stamped image of its card, in a site of its own. */
  function realSite(routesOf: string[]) {
    const root = temp();
    const chosen = R.files.filter((f: { page: Page }) => routesOf.includes(f.page.route));
    mkdirSync(join(root, 'public'), { recursive: true });
    writeFileSync(join(root, 'public/sitemap.xml'), sitemapXml(SITE,
      ['', ...chosen.filter((f: { page: Page }) => f.page.locale === 'cs')
        .map((f: { page: Page }) => f.page.path)]));
    for (const f of chosen) {
      const dir = join(root, 'dist', f.page.path);
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, 'index.html'), f.html);
      writeFileSync(join(dir, 'og.svg'), f.svg);
      writeFileSync(join(dir, 'og.png'), png.encodePng({ width: 1200, height: 630,
        rgb: Buffer.alloc(1200 * 630 * 3, 11) }, { [png.STAMP]: sha256(f.svg) }));
    }
    return root;
  }

  it('holds the generator\'s own pages in both languages', () => {
    const root = realSite(['/k/exercise/squats', '/k', '/']);
    expect(checkShare(root)).toEqual([]);
    expect(claimFiles(root).filter((p) => p.startsWith('dist/'))).toHaveLength(12);
  });

  it('refuses each breakage of a page, on the generator\'s pages and on the fixture', () => {
    const root = realSite(['/k/exercise/squats']);
    const t = { site: SITE, from: root, pages: ['s/k/exercise/squats/',
      'en/s/k/exercise/squats/'] };
    const log = vi.fn();
    expect(selfTest(t, log)).toEqual([]);
    expect(log).toHaveBeenCalledTimes(1 + BREAKAGES.length);
    expect(selfTest(selfTestPages(temp()), () => {})).toEqual([]);
    expect(selfTestPages(root).from).toBe(root);
  });

  it('says what is wrong with a page', () => {
    const root = fixtureSite([fixturePage('s/a/'), fixturePage('en/s/a/')]);
    dirs.push(root);
    writeFileSync(join(root, 'dist/s/a/index.html'), fixturePage('en/s/b/')[1]);
    rmSync(join(root, 'dist/en/s/a/og.svg'));
    const messages = [...checkSharePage(root, 's/a/', 'https://example.org/boxer/'),
      ...checkSharePage(root, 'en/s/a/', 'https://example.org/boxer/')].map((f) => f.message);
    expect(messages).toEqual(expect.arrayContaining([
      'og:url is not https://example.org/boxer/s/a/',
      'canonical is not https://example.org/boxer/s/a/',
      'og:image is not the page\'s own og.png',
      'og:locale is not cs_CZ',
      'the head has no og:locale:alternate en_GB',
      'its og.svg is missing',
    ]));
    const noLang = fixtureSite([fixturePage('s/a/')]);
    dirs.push(noLang);
    writeFileSync(join(noLang, 'dist/s/a/index.html'), fixturePage('s/a/')[1]
      .replace(/<link rel="alternate" hreflang="cs"[^>]*>/, ''));
    expect(checkShare(noLang).map((f) => f.message)).toContain('the head has no hreflang cs');
    const noSitemap = temp();
    mkdirSync(join(noSitemap, 'dist/s/a'), { recursive: true });
    writeFileSync(join(noSitemap, 'dist/s/a/index.html'), '');
    expect(checkShare(noSitemap)[0].message).toMatch(/not in public\/sitemap\.xml/);
    expect(checkShare(temp())).toEqual([]);
  });

  it('runs its self-test from the command line', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(headMain(['--self-test'])).toBe(0);
    log.mockRestore();
    err.mockRestore();
  });
});
