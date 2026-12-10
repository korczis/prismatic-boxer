import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { programmeAt, PROGRAMMES } from '../../src/demo/synth';
import { ALGOGLYPH_CATALOGUE } from '../../src/landing/algoglyph-catalogue';
import {
  ALGOGLYPH_LIVE, FAMILY, PLATES, plateTitle, plateUrl, SHARED,
} from '../../src/landing/family';
import { figure, figures } from '../../src/landing/figures';
import {
  AUTHOR, fillLanding, OG_SIZE, PROJECT_HEAD_MARK, PROJECT_MARK, renderProjectHead,
} from '../../src/landing/html';
import {
  LAB_ANGLES, LAB_CHARTS, LAB_DEFAULTS, labOptions, NOISE_MAX, readLab, runLab, shake, SPEEDS,
  writeLab,
} from '../../src/landing/lab';
import {
  firstParagraph, frontMatter, projectData, records, renderProject,
} from '../../src/landing/project';
import {
  carousel, esc, externalChip, news as newsSection, renderPage,
} from '../../src/landing/render';
import { liveCards } from '../../src/landing/live-cards';
import { changesHref, news, newsAnchor, type NewsEntry } from '../../src/landing/news';
import { SITE_URL, STORY } from '../../src/landing/story';
import { EXERCISES } from '../../src/vision/types';

// The landing's newer sections (laboratory, carousel, news, family, algoglyph) and the "under
// the hood" page, judged on their data and their markup; the browser specs drive them.

describe('the laboratory', () => {
  it('reads and writes its parameters in the address, refusing nonsense', () => {
    expect(readLab('')).toEqual(LAB_DEFAULTS);
    // An old link's programme name still opens arm circles.
    expect(readLab('?lab=circles&speed=1.5&noise=1.2')).toEqual({
      motion: 'armCircles', speed: 1.5, noise: 1,
    });
    expect(readLab('?lab=nope&speed=7&noise=99')).toEqual({ ...LAB_DEFAULTS, noise: NOISE_MAX });
    expect(readLab('?noise=-3').noise).toBe(0);
    expect(writeLab('?utm=x', { motion: 'faults', speed: 2, noise: 0.5 }))
      .toBe('?utm=x&lab=faults&speed=2&noise=0.5');
  });

  it('shakes a frame by the noise asked, and leaves it alone at zero', () => {
    const f = programmeAt(PROGRAMMES.pushups, 2000)!;
    expect(shake(f, 0, 0)).toBe(f);
    const s = shake(f, 100, 2);
    const d = Math.abs(s.world[11].x - f.world[11].x);
    expect(d).toBeGreaterThan(0);
    expect(d).toBeLessThanOrEqual(0.01);
  });

  it('counts push-ups, and sees circles wind in one plane', () => {
    const push = runLab({ motion: 'pushups', speed: 1, noise: 0 });
    expect(push.angles).toHaveLength(LAB_ANGLES);
    expect(push.actions.length).toBeGreaterThan(2);
    expect(push.state.some(([, v]) => v === EXERCISES.indexOf('pushups') + 1)).toBe(true);
    const circles = runLab({ motion: 'armCircles', speed: 1, noise: 0 });
    const last = (xs: Array<[number, number]>) => Math.abs(xs.at(-1)![1]);
    expect(last(circles.winding.sagittal)).toBeGreaterThan(5);
    expect(last(circles.winding.frontal)).toBeLessThan(1);
    // Camera noise must not wind the plane the wrist never reaches out in.
    const noisy = runLab({ motion: 'armCircles', speed: 1, noise: NOISE_MAX });
    expect(last(noisy.winding.frontal)).toBeLessThan(1.5);
  });

  it('counts more at double speed, and the faults programme reports faults', () => {
    const slow = runLab({ motion: 'pushups', speed: 1, noise: 0 }, 8);
    const fast = runLab({ motion: 'pushups', speed: 2, noise: 0 }, 8);
    expect(fast.actions.length).toBeGreaterThan(slow.actions.length);
    expect(runLab({ motion: 'faults', speed: 1, noise: 1 }).faults.length).toBeGreaterThan(0);
  });

  it('builds the four charts in both themes', () => {
    const r = runLab({ motion: 'shadowbox', speed: 1, noise: 0 }, 4);
    for (const dark of [true, false]) {
      const o = labOptions(r, STORY.lab.words, { dark }) as Record<string, { series: unknown[] }>;
      expect(Object.keys(o)).toEqual([...LAB_CHARTS]);
      expect(o['lab-angles'].series).toHaveLength(LAB_ANGLES);
      expect(o['lab-winding'].series).toHaveLength(2);
    }
    expect(SPEEDS).toContain(1);
  });
});

describe('family, algoglyph and what is new', () => {
  it('links every sibling and shared thing to something that exists', () => {
    for (const f of FAMILY) expect(f.url).toMatch(/^https:\/\//);
    const ids = new Set(FAMILY.map((f) => f.id));
    for (const s of SHARED) {
      expect(ids.has(s.from)).toBe(true);
      expect(existsSync(s.path), s.path).toBe(true);
    }
  });

  it('takes plate titles from algoglyph\'s own catalogue', () => {
    expect(ALGOGLYPH_LIVE).toBe(ALGOGLYPH_CATALOGUE.live);
    for (const p of PLATES) {
      expect(plateTitle(p.id).length).toBeGreaterThan(0);
      expect(existsSync(p.path)).toBe(true);
    }
    expect(() => plateTitle('nope')).toThrow(/not in the algoglyph snapshot/);
    expect(plateUrl('x')).toBe('https://korczis.github.io/algoglyph/#/p/x');
  });

  it('links each news entry to a document that exists', () => {
    for (const x of news()) if (x.doc) expect(existsSync(x.doc), x.doc).toBe(true);
  });

  it('lists every generated figure with the label it carries, and refuses one without', () => {
    const all = figures();
    expect(all.map((f) => f.name)).toContain('journey');
    for (const f of all) expect(f.caption.length, f.name).toBeGreaterThan(0);
    expect(all.find((f) => f.name === 'family')!.caption).toBe('BoxER a rodina Prismatic');
    const root = mkdtempSync(join(tmpdir(), 'figures-'));
    mkdirSync(join(root, 'public', 'fig'), { recursive: true });
    writeFileSync(join(root, 'public', 'fig', 'a.cs.svg'),
      '<svg width="2" height="1" aria-label="R &amp; D &quot;x&quot; &lt;y&gt;"></svg>');
    expect(figures(root)).toEqual([{ name: 'a', src: 'fig/a.cs.svg', width: 2, height: 1,
      caption: 'R & D "x" <y>' }]);
    writeFileSync(join(root, 'public', 'fig', 'b.cs.svg'), '<svg width="2" height="1"></svg>');
    expect(() => figures(root)).toThrow(/carries no aria-label/);
  });

  it('reads a figure\'s size from its SVG and refuses one never generated', () => {
    expect(figure('journey')).toMatchObject({ width: 1200, src: 'fig/journey.cs.svg' });
    expect(() => figure('nope')).toThrow();
    expect(() => figure('journey', 'tests/unit/no-such-root')).toThrow();
  });
});

describe('the landing page markup', () => {
  const page = renderPage('/b/');

  it('renders the teaser, the laboratory, the carousel and every new section', () => {
    for (const id of ['teaser', 'lab', 'carousel', 'algoglyph-visit', 'hero-promise',
      'footer-project', ...LAB_CHARTS, ...news().map((x) => `news-${x.id}`),
      ...FAMILY.map((f) => `family-${f.id}`), ...PLATES.map((p) => `plate-${p.id}`)]) {
      expect(page, id).toContain(`data-testid="${id}"`);
    }
    for (const id of ['laborator', 'ukazky', 'novinky', 'prismatic', 'algoglyph']) {
      expect(page).toContain(`id="${id}"`);
    }
    expect(page).toContain('src="/b/fig/journey.cs.svg"');
  });

  it('gives the carousel one live card, one dot and one link per news entry that plays', () => {
    const html = carousel('/');
    const n = liveCards('/').length;
    expect(html.match(/aria-roledescription="slide"/g)).toHaveLength(n);
    expect(html.match(/data-testid="slide-dot-/g)).toHaveLength(n);
    expect(html.match(/data-card data-testid="slide-link-/g)).toHaveLength(n);
    expect(html.match(/data-clip="/g)).toHaveLength(n);
    expect(html).toContain('@keydown.arrow-left.prevent="prev()"');
    // Its words are the catalogue's, in the page's language; it says which language that is.
    expect(html).toContain('lang="{{lang}}"');
    expect(html).not.toMatch(/[ěščřžýáíéůú]/i);
    for (const x of liveCards('/')) {
      expect(html).toContain(`href="${esc(x.href)}"`);
      expect(html).toContain(`{{t:${x.title}}}`);
      expect(html).toContain(`href="${x.news}"`);
    }
    expect(html.match(/data-testid="slide-news-/g)).toHaveLength(n);
  });

  it('lists the news by release, each entry linked to its place, changes and document', () => {
    const at = (id: string, version: string, doc?: string): NewsEntry => ({ id, version,
      date: '2026-12-09', scopes: [id], changes: ['x'], opens: `app/#/${id}`, path: 'p',
      ...(doc ? { doc } : {}) });
    const html = newsSection('/b/', [at('academy', '1.2.0', 'docs/app.md'), at('glossary', '1.2.0'),
      at('library', '1.1.0')]);
    expect(html).toContain('lang="{{lang}}"');
    expect(html).not.toMatch(/[ěščřžýáíéůú]/i);
    expect(html.match(/data-testid="news-at-/g)).toHaveLength(2);
    expect(html).toContain('href="/b/app/#/zmeny?v=1.2.0" class=');
    expect(html).toContain(`id="${newsAnchor('academy')}"`);
    expect(html).toContain('href="/b/app/#/academy" class=');
    expect(html).toContain(`href="/b/app/${esc(changesHref(at('academy', '1.2.0')))}"`);
    expect(html).toContain('{{t:showcase.feature.glossary.line}}');
    expect(html.match(/data-source="docs\/app.md"/g)).toHaveLength(1);
    // The page's own news is the derived one.
    expect(renderPage('/').match(/data-testid="news-at-/g)!.length)
      .toBe(new Set(news().map((e) => e.version)).size);
  });

  it('marks external links as such', () => {
    expect(externalChip('a', 'https://x', 't')).toContain('data-testid="t"');
    expect(externalChip('a', 'https://x')).not.toContain('data-testid');
  });
});

describe('the "under the hood" page', () => {
  it('parses front matter scalars and lists, and the first paragraph', () => {
    const text = '---\nid: x\nrules: [a, b]\ntitle: "Q"\nempty:\n---\n# H\n\n- item\n\n'
      + 'First `code` line\nwraps.\n';
    expect(frontMatter(text)).toEqual({ id: 'x', rules: ['a', 'b'], title: 'Q' });
    expect(frontMatter('no front matter')).toEqual({});
    expect(firstParagraph(text)).toBe('First code line wraps.');
    expect(firstParagraph('')).toBe('');
  });

  it('reads every feature, ADR, rule and lesson of the .ai layer', () => {
    const d = projectData();
    expect(d.features.length).toBeGreaterThan(3);
    expect(d.adrs.length).toBeGreaterThan(2);
    expect(d.rules.some((r) => r.meta.id === 'project.readme-derived')).toBe(true);
    expect(d.knowledge.some((k) => k.meta.id === 'recognition-tuned-on-a-model')).toBe(true);
    expect(d.bySource.map(([k]) => k)).toContain('project');
    expect(records('.', 'no/such/dir', 'rule')).toEqual([]);
  });

  it('renders them with links to their sources', () => {
    const html = renderProject('/b/');
    const d = projectData();
    for (const f of d.features) expect(html).toContain(`data-testid="feature-${f.meta.id}"`);
    for (const a of d.adrs) expect(html).toContain(`data-testid="adr-${a.meta.id}"`);
    expect(html).toContain('data-testid="knowledge-recognition-tuned-on-a-model"');
    expect(html).toContain('href="/b/"');
  });

  it('has its own head and fills its marks', () => {
    const head = renderProjectHead();
    expect(head).toContain(`<link rel="canonical" href="${SITE_URL}projekt/">`);
    expect(head).toContain(esc(STORY.project.meta.title));
    const doc = readFileSync('projekt/index.html', 'utf8');
    expect(doc).toContain(PROJECT_MARK);
    expect(doc).toContain(PROJECT_HEAD_MARK);
    const out = fillLanding(doc, '/');
    expect(out).not.toContain(PROJECT_MARK);
    expect(out).toContain('href="/#faq"');
    expect(OG_SIZE).toEqual({ width: 1200, height: 630 });
    expect(AUTHOR).toBe(JSON.parse(readFileSync('package.json', 'utf8')).author);
  });
});
