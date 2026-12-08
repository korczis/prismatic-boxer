import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { projectData, renderProject } from '../../src/landing/project';
import {
  BUILD_DOMAIN, engineering, featureCard, features, programmeFamilies, renderMain, sectionCta,
} from '../../src/landing/render';
import {
  featureGroups, landingBlock, recordAnchor, RELEASE_HEADING, repoFacts, rulePath,
  TEST_DECLARATION,
} from '../../src/landing/showcase';
import { fill, LANGS, STRINGS, tr } from '../../src/landing/showcase-i18n';
import { routeOf } from '../../src/ui/routes';
import { LEVELS, PLANS } from '../../src/workout/plans';
import { EXERCISES } from '../../src/vision/types';

// The landing's feature grid and engineering section (src/landing/showcase.ts, render.ts): both
// derived from the repository at build time. A fixture repository proves the derivation (a new
// record appears with no landing edit, the numbers are counted, not typed); the real one proves
// every record of this repository leads somewhere that exists, in both languages.

const fixtures: string[] = [];
afterAll(() => fixtures.forEach((d) => rmSync(d, { recursive: true, force: true })));

/** A repository of `files` (path to text) in a temporary directory. */
function repo(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'boxer-showcase-'));
  fixtures.push(root);
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}

const feature = (id: string, extra: string, body = '') => `---\nschema: feature/v1\nid: ${id}\n`
  + `kind: feature\ntitle: The ${id} title\nshort_title: ${id} short\nheadline: The ${id} `
  + `headline.\nsummary: s\n${extra}---\n\n## What it does\n\nIt works.\n${body}`;
const domain = (id: string, weight: number, body = '') => `---\nschema: domain/v1\nid: ${id}\n`
  + `kind: domain\ntitle: ${id} title\nheadline: The ${id} domain.\nproblem: p\nstatus: stable\n`
  + `weight: ${weight}\n---\n\n# ${id}\n${body}`;
const block = (lines: string[]) => `\n## On the landing\n\n${lines.join('\n')}\n`;
const FULL = block(['- Title: "Kamera"', '- Title (en): "Camera"', '- Line: "Pozná cvik."',
  '- Line (en): "Knows the exercise."', '- Opens: `app/#/trenink`', '- Action: "Trénovat"',
  '- Action (en): "Train"']);

describe('the landing block of a record', () => {
  it('reads Czech, its English and the address, and stops at the next heading', () => {
    expect(landingBlock(`# X\n${FULL}\n## Later\n\n- Title: "no"\n`)).toEqual({
      Title: { cs: 'Kamera', en: 'Camera' },
      Line: { cs: 'Pozná cvik.', en: 'Knows the exercise.' },
      Opens: { cs: 'app/#/trenink' }, Action: { cs: 'Trénovat', en: 'Train' },
    });
    expect(landingBlock('# No block\n\n- Title: "x"\n')).toEqual({});
    expect(landingBlock(block(['- lower: "x"', 'Title: "not a list item"']))).toEqual({});
  });
});

describe('the feature grid, derived from the records', () => {
  const files = {
    '.ai/repo/features/domains/train.md': domain('train', 10, block(['- Title: "Trénuj"',
      '- Title (en): "Train"', '- Line: "Cvič."', '- Line (en): "Work out."'])),
    '.ai/repo/features/domains/learn.md': domain('learn', 5),
    '.ai/repo/features/domains/empty.md': domain('empty', 1),
    '.ai/repo/features/camera.md': feature('camera', 'status: stable\nweight: 20\ndomain: train\n',
      FULL),
    '.ai/repo/features/plans.md': feature('plans', 'status: draft\nweight: 10\ndomain: train\n'),
    '.ai/repo/features/glossary.md': feature('glossary', 'status: stable\ndomain: learn\n'),
    '.ai/repo/features/old.md': feature('old', 'status: deprecated\ndomain: train\n'),
    '.ai/repo/features/README.md': '---\nkind: context\n---\n# Not a feature\n',
  };

  it('groups records by domain, both in weight order; a deprecated one is listed nowhere', () => {
    const groups = featureGroups(repo(files));
    expect(groups.map((g) => [g.id, g.features.map((f) => f.id)])).toEqual([
      ['learn', ['glossary']], ['train', ['plans', 'camera']],
    ]);
    expect(groups[1].title).toEqual({ cs: 'Trénuj', en: 'Train' });
    // A domain without its block speaks its record's English in both languages.
    expect(groups[0].title).toEqual({ cs: 'learn title', en: 'learn title' });
    expect(groups[0].line.en).toBe('The learn domain.');
  });

  it('takes a card from the block, and a record without one still appears, at its record', () => {
    const root = repo(files);
    const [plans, camera] = featureGroups(root)[1].features;
    expect(camera).toMatchObject({ title: { cs: 'Kamera', en: 'Camera' }, opens: 'app/#/trenink',
      action: { cs: 'Trénovat', en: 'Train' }, status: 'stable', complete: true });
    expect(plans).toMatchObject({ title: { cs: 'plans short', en: 'plans short' },
      line: { en: 'The plans headline.' }, opens: recordAnchor('plans'), status: 'draft',
      action: { cs: tr('features.fallbackAction', {}, 'cs'),
        en: tr('features.fallbackAction', {}, 'en') }, complete: false });
    // A new record is a new card, with no edit of the landing.
    writeFileSync(join(root, '.ai/repo/features/new.md'),
      feature('new', 'status: stable\ndomain: learn\n'));
    expect(featureGroups(root)[0].features.map((f) => f.id)).toEqual(['glossary', 'new']);
    const html = features('/base/', featureGroups(root));
    expect(html).toContain('href="/base/projekt/#f-new" data-card data-feature="new"');
  });

  it('refuses a feature whose domain has no record', () => {
    const root = repo({ ...files,
      '.ai/repo/features/lost.md': feature('lost', 'status: stable\ndomain: nowhere\n') });
    expect(() => featureGroups(root)).toThrow(/lost\.md: domain "nowhere" has no record/);
  });

  it('renders each card as one link with its status, words and action', () => {
    const [, train] = featureGroups(repo(files));
    const card = featureCard('/b/', train.features[1]);
    expect(card).toMatch(/^<li class="flex"><a href="\/b\/app\/#\/trenink" data-card /);
    expect(card).toContain(`>${tr('features.status.stable')}</span>`);
    expect(card).toContain('>Kamera</span>');
    expect(featureCard('/b/', train.features[1], 'en')).toContain('>Knows the exercise.</span>');
    expect(featureCard('/b/', train.features[0], 'en')).toContain(
      `>${tr('features.status.draft', {}, 'en')}</span>`);
    expect(card.match(/<a /g)).toHaveLength(1);
  });
});

describe('the feature records of this repository', () => {
  const groups = featureGroups();
  const cards = groups.flatMap((g) => g.features);

  it('puts every stable and draft record on the landing, each in Czech and English', () => {
    const records = projectData().features.filter((f) => f.meta.status !== 'deprecated');
    expect(cards.map((c) => c.id).sort()).toEqual(records.map((r) => r.meta.id).sort());
    expect(cards.filter((c) => !c.complete).map((c) => c.id)).toEqual([]);
    for (const c of cards) {
      for (const lang of LANGS) {
        expect(c.title[lang], c.id).not.toBe('');
        expect(c.line[lang], c.id).not.toBe('');
      }
      expect(c.title.cs, `${c.id} has its own Czech`).not.toBe(c.title.en);
    }
    for (const g of groups) expect(g.title.cs, g.id).not.toBe(g.title.en);
  });

  it('groups them by what a person does, the build domain last', () => {
    expect(groups.map((g) => g.id)).toEqual(['training', 'learning', 'analysis', 'spatial',
      'install', BUILD_DOMAIN]);
  });

  it('sends every card to a route of the app that exists, or to a record on the site', () => {
    const project = renderProject('/');
    const plans = new Set(PLANS.map((p) => p.id));
    for (const c of cards) {
      if (c.opens.startsWith('app/')) {
        const hash = c.opens.slice('app/'.length);
        expect(routeOf(hash), `${c.id}: ${c.opens}`).toBeDefined();
        const q = new URLSearchParams(hash.split('?')[1] ?? '');
        if (q.has('ex')) expect(EXERCISES).toContain(q.get('ex'));
        if (q.has('plan')) expect(plans.has(q.get('plan')!)).toBe(true);
      } else {
        const [page, anchor] = c.opens.split('#');
        expect(page, c.id).toBe('projekt/');
        expect(project, c.id).toContain(`id="${anchor}"`);
      }
    }
  });

  it('renders the grid with every non-build card and the plan families', () => {
    const html = features('/');
    const shown = groups.filter((g) => g.id !== BUILD_DOMAIN).flatMap((g) => g.features);
    expect(html.match(/data-card /g)).toHaveLength(shown.length);
    expect(html).toContain(`data-count="${shown.length}"`);
    for (const g of groups.filter((x) => x.id !== BUILD_DOMAIN)) {
      expect(html).toContain(`href="#funkce-${g.id}"`);
      expect(html).toContain(`id="funkce-${g.id}"`);
    }
    for (const p of PLANS) expect(html).toContain(`app/#/plany?plan=${p.id}"`);
    expect(html).toContain('data-cta="features"');
  });

  it('families the plans by level, in the catalogue\'s order, leaving an empty one out', () => {
    const families = programmeFamilies();
    expect(families.flatMap((f) => f.plans)).toHaveLength(PLANS.length);
    expect(families.map((f) => f.id))
      .toEqual(LEVELS.filter((l) => PLANS.some((p) => p.level === l)));
    expect(programmeFamilies([PLANS.find((p) => p.level === 'break')!]).map((f) => f.id))
      .toEqual(['break']);
  });
});

describe('the engineering numbers, counted from the repository', () => {
  const rule = (id: string, cls: string, extra = '') => `---\nid: ${id}\nkind: rule\n`
    + `class: ${cls}\n`
    + `status: active\n${extra}---\n# r\n`;
  const files = {
    '.ai/repo/rules/project/a.v1.md': rule('project.a', 'blocking'),
    '.ai/repo/rules/project/b.v1.md': rule('project.b', 'advisory'),
    '.ai/repo/rules/project/gone.v1.md': rule('project.gone', 'blocking', 'x: 1\n')
      .replace('status: active', 'status: retired'),
    '.ai/repo/rules/vendor/majordomus/c.v1.md': rule('majordomus.c', 'blocking'),
    '.ai/repo/adrs/0001-x.md': '---\nid: adr-0001\nkind: adr\n---\n',
    '.ai/repo/features/f.md': feature('f', 'status: stable\ndomain: d\n'),
    '.ai/repo/features/g.md': feature('g', 'status: draft\ndomain: d\n'),
    '.ai/repo/features/domains/d.md': domain('d', 1),
    '.ai/repo/ci/gates.yaml': 'version: 1\ngates:\n  - id: types\n    job: v\n  - id: unit\n',
    'tests/unit/a.test.ts': "it('one', () => {});\n  it.skip(\"two\", () => {});\n// it('no')\n",
    'tests/unit/helpers.ts': "it('not a test file', () => {});\n",
    'tests/e2e/b.spec.ts': "test('three', async () => {});\ntest.fixme(`four`, () => {});\n",
    'CHANGELOG.md': '# Changelog\n\n## v2.0.0 — 2026-12-09\n\n## v1.0.0 — 2026-12-01\n',
    '.ai/repo/project/issues/I001.yaml': 'id: "I001"\ncompleted_at: 2026-12-08T08:18:58Z\n',
    '.ai/repo/project/issues/I002.yaml': 'id: "I002"\n',
    '.ai/repo/project/milestones/M001.yaml': 'id: "M001"\n',
    'content/exercises/pushups.json': '{}',
    'content/exercises/pushups.rhai': '',
    'content/schema/exercise.schema.json': '{}',
    'content/README.md': '# c',
    'crates/kernel/src/lib.rs': '#[test]\nfn a() {}\n#[test]\nfn b() {}\n',
  };

  it('counts each from its files', () => {
    expect(repoFacts(repo(files))).toEqual({
      rules: { total: 3, project: 2, vendor: 1, blocking: 2, dir: '.ai/repo/rules' },
      adrs: { count: 1, dir: '.ai/repo/adrs' },
      features: { stable: 1, draft: 1, domains: 1, dir: '.ai/repo/features' },
      gates: { count: 2, path: '.ai/repo/ci/gates.yaml' },
      tests: { unitFiles: 1, e2eFiles: 1, declared: 4, dir: 'tests' },
      releases: { count: 2, latest: '2.0.0', path: 'CHANGELOG.md' },
      plan: { issues: 2, closed: 1, milestones: 1, dir: '.ai/repo/project' },
      content: { files: 2, scripts: 1, dir: 'content' },
      kernel: { tests: 2, dir: 'crates/kernel' },
    });
  });

  it('counts nothing where a repository has none of it', () => {
    const facts = repoFacts(repo({ 'README.md': '# empty' }));
    expect(facts.rules.total + facts.adrs.count + facts.gates.count + facts.tests.declared
      + facts.releases.count + facts.plan.issues + facts.content.files + facts.kernel.tests)
      .toBe(0);
    expect(facts.releases.latest).toBe('');
  });

  it('agrees with this repository read another way', () => {
    const facts = repoFacts();
    const d = projectData();
    expect(facts.rules.total).toBe(d.rules.length);
    expect(facts.adrs.count).toBe(d.adrs.length);
    expect(facts.features.stable + facts.features.draft)
      .toBe(d.features.filter((f) => f.meta.status !== 'deprecated').length);
    const log = readFileSync('CHANGELOG.md', 'utf8');
    expect(facts.releases.count).toBe([...log.matchAll(RELEASE_HEADING)].length);
    expect(facts.releases.latest).toBe(JSON.parse(readFileSync('package.json', 'utf8')).version);
    expect(facts.tests.unitFiles).toBe(readdirSync('tests/unit')
      .filter((f) => f.endsWith('.test.ts')).length);
    expect(readFileSync('tests/unit/landing-showcase.test.ts', 'utf8').match(TEST_DECLARATION)
      ?.length).toBeGreaterThan(10);
    expect(facts.content.scripts).toBeGreaterThan(0);
  });

  it('shows each number with the file it was counted in, and the commit it was counted at', () => {
    const facts = repoFacts();
    const html = engineering('/');
    for (const [id, value, path] of [
      ['rules', facts.rules.total, facts.rules.dir], ['adrs', facts.adrs.count, facts.adrs.dir],
      ['features', facts.features.stable, facts.features.dir],
      ['gates', facts.gates.count, facts.gates.path],
      ['tests', facts.tests.declared, facts.tests.dir],
      ['releases', facts.releases.count, facts.releases.path],
      ['plan', facts.plan.closed, facts.plan.dir], ['kernel', facts.kernel.tests, facts.kernel.dir],
    ] as const) {
      const at = html.indexOf(`data-stat="${id}" data-value="${value}"`);
      expect(at, id).toBeGreaterThan(0);
      expect(html.slice(at, html.indexOf('</div>', at)), id).toContain(`data-source="${path}"`);
    }
    expect(html).toContain('https://majordomus.dev/');
    expect(html).toContain('https://github.com/korczis/prismatic-boxer"');
    expect(html).toContain('href="/projekt/" data-cta="build"');
    expect(html).toContain(tr('build.majordomus.body', { blocking: facts.rules.blocking,
      total: facts.rules.total }));
    const own = featureGroups().find((g) => g.id === BUILD_DOMAIN)!.features;
    expect(html.match(/data-card /g)).toHaveLength(own.length);
    const counted = (sha: string) => engineering('/', facts, [], { version: '9.9.9', sha,
      date: '2026-12-08' });
    expect(counted('abcdef1234567890')).toContain('/commit/abcdef1234567890"');
    expect(counted('abcdef1234567890')).not.toContain('data-card');
    expect(counted('')).toMatch(/build-counted">[^<]*<\/p>/);
  });

  it('links a rule by its id, and refuses one that does not exist', () => {
    expect(rulePath('project.mobile-first')).toMatch(/^\.ai\/repo\/rules\/project\/mobile-first/);
    expect(() => rulePath('project.nothing')).toThrow(/no rule project\.nothing/);
  });
});

describe('the calls to action', () => {
  it('end every section of the landing, one marked per section', () => {
    const sections = renderMain('/').split('<section').slice(1);
    expect(sections.length).toBeGreaterThan(15);
    const without = sections.filter((s) => !/data-cta="/.test(s)).map((s) => s.slice(0, 80));
    expect(without).toEqual([]);
    const ids = renderMain('/').match(/data-cta="[^"]+"/g)!;
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('take a thumb and the whole width of a phone', () => {
    const cta = sectionCta('/app/#/', 'Jdi', 'x');
    expect(cta).toContain('min-h-12');
    expect(cta).toContain('w-full sm:w-auto');
    expect(sectionCta('/app/#/', 'Jdi', 'x', true)).toContain('bg-primary-400');
  });
});

describe('the words in both languages', () => {
  it('has every key in Czech and English, with the same slots', () => {
    const slots = (t: string) => [...t.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    for (const [key, pair] of Object.entries(STRINGS)) {
      expect(pair.cs, key).not.toBe('');
      expect(pair.en, key).not.toBe('');
      expect(slots(pair.en), key).toEqual(slots(pair.cs));
    }
    expect(tr('features.count', { n: 3 }, 'en')).toBe('Features: 3');
  });

  it('refuses a slot without a value', () => {
    expect(fill('{a} and {b}', { a: 1, b: 'x' })).toBe('1 and x');
    expect(() => fill('{a}', {})).toThrow(/no value for \{a\}/);
  });
});
