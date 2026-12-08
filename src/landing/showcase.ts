// What the landing sells, read from the repository at build time: every feature record of
// .ai/repo/features grouped by its domain (what a person does with it), and the engineering
// numbers (rules, decisions, gates, tests, releases, exercise scripts) counted from the files that
// hold them. Nothing here is typed by hand: a new record, rule, gate or test file is on the page
// at the next build. Node only (node:fs), like src/landing/project.ts.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { records, type AiRecord } from './ai-records';
import { tr, type Lang, type Pair } from './showcase-i18n';

/** The heading of a record's body that carries its Czech words for the landing (ADR 0008). */
export const LANDING_HEADING = '## On the landing';

/**
 * The `- Key: value` lines under `## On the landing` of a record's body, quotes and backticks
 * stripped: `Title`, `Line`, and for a feature `Opens` (an address under the site's base) and
 * `Action` (the call to action). A plain key is the Czech text; `Key (en):` is its English. The
 * records stay English (ADR 0008) and quote the product's words, as the names they are.
 */
export function landingBlock(body: string): Record<string, Partial<Pair>> {
  const at = body.indexOf(`${LANDING_HEADING}\n`);
  if (at < 0) return {};
  const section = body.slice(at + LANDING_HEADING.length).split(/\n#{1,6} /)[0];
  const out: Record<string, Partial<Pair>> = {};
  for (const line of section.split('\n')) {
    const m = /^- ([A-Z][a-z]+)(?: \((cs|en)\))?: (.+)$/.exec(line.trim());
    if (!m) continue;
    (out[m[1]] ??= {})[(m[2] ?? 'cs') as Lang] = m[3].trim().replace(/^(["`])(.*)\1$/, '$2');
  }
  return out;
}

/** A pair from a landing key, each language falling back to `fallback` (the record's English). */
const pairOf = (p: Partial<Pair> | undefined, fallback: string): Pair =>
  ({ cs: p?.cs ?? fallback, en: p?.en ?? fallback });

/** The statuses a landing card shows; a deprecated record is listed nowhere (feature/v1). */
export const SHOWN = ['stable', 'draft'] as const;
export type Shown = (typeof SHOWN)[number];

export interface FeatureCard {
  id: string;
  title: Pair;
  line: Pair;
  /** Under the site's base: `app/#/…` or another page of the site. */
  opens: string;
  action: Pair;
  status: Shown;
  weight: number;
  path: string;
  /** False when the record lacks a word of its landing block in either language. */
  complete: boolean;
}

export interface FeatureGroup {
  id: string;
  title: Pair;
  line: Pair;
  weight: number;
  path: string;
  features: FeatureCard[];
}

const one = (v: string | string[] | undefined): string =>
  (Array.isArray(v) ? v.join(', ') : v ?? '');
const weightOf = (r: AiRecord): number => Number(one(r.meta.weight) || 99);
const byWeight = <T extends { weight: number; id: string }>(a: T, b: T) =>
  a.weight - b.weight || a.id.localeCompare(b.id);

/** Where a card leads when its record names no place: its record on the "under the hood" page. */
export const recordAnchor = (id: string): string => `projekt/#f-${id}`;

/** One card per stable or draft feature record. */
export function featureCards(root = process.cwd()): Array<FeatureCard & { domain: string }> {
  return records(root, '.ai/repo/features', 'feature')
    .filter((r) => (SHOWN as readonly string[]).includes(one(r.meta.status)))
    .map((r) => {
      const id = one(r.meta.id);
      const l = landingBlock(r.body);
      return {
        id,
        domain: one(r.meta.domain),
        title: pairOf(l.Title, one(r.meta.short_title) || one(r.meta.title)),
        line: pairOf(l.Line, one(r.meta.headline)),
        opens: l.Opens?.cs ?? recordAnchor(id),
        action: { cs: l.Action?.cs ?? tr('features.fallbackAction', {}, 'cs'),
          en: l.Action?.en ?? tr('features.fallbackAction', {}, 'en') },
        status: one(r.meta.status) as Shown,
        weight: weightOf(r),
        path: r.path,
        complete: ['Title', 'Line', 'Action'].every((k) => l[k]?.cs && l[k]?.en)
          && Boolean(l.Opens?.cs),
      };
    }).sort(byWeight);
}

/**
 * The features grouped by their domain, the domains in their own weight order. A domain no shown
 * feature names is left out; a feature whose domain has no record is a build error, as it is for
 * `majordomus product validate`.
 */
export function featureGroups(root = process.cwd()): FeatureGroup[] {
  const cards = featureCards(root);
  const domains = records(root, '.ai/repo/features/domains', 'domain')
    .filter((d) => one(d.meta.status) !== 'deprecated');
  const known = new Set(domains.map((d) => one(d.meta.id)));
  const orphan = cards.find((c) => !known.has(c.domain));
  if (orphan) throw new Error(`${orphan.path}: domain "${orphan.domain}" has no record`);
  return domains.map((d) => {
    const id = one(d.meta.id);
    const l = landingBlock(d.body);
    return {
      id,
      title: pairOf(l.Title, one(d.meta.title)),
      line: pairOf(l.Line, one(d.meta.headline)),
      weight: weightOf(d),
      path: d.path,
      features: cards.filter((c) => c.domain === id).map(({ domain: _, ...c }) => c),
    };
  }).filter((g) => g.features.length > 0).sort(byWeight);
}

/** Every file under `dir` (recursively), as paths relative to `root`. */
function filesUnder(root: string, dir: string): string[] {
  if (!existsSync(join(root, dir))) return [];
  return readdirSync(join(root, dir)).sort().flatMap((n) => {
    const p = `${dir}/${n}`;
    return statSync(join(root, p)).isDirectory() ? filesUnder(root, p) : [p];
  });
}

const read = (root: string, p: string): string =>
  (existsSync(join(root, p)) ? readFileSync(join(root, p), 'utf8') : '');
const count = (text: string, re: RegExp): number => text.match(re)?.length ?? 0;

/** A test declared in source: `test('…'`, `it('…'`, `test.skip(…` and the like. */
export const TEST_DECLARATION = /^\s*(?:test|it)(?:\.(?:only|skip|fixme|fail))?\(\s*['"`]/gm;
/** A release section of CHANGELOG.md: `## v1.2.0 — 2026-12-08`. */
export const RELEASE_HEADING = /^## v(\d+\.\d+\.\d+)\b/gm;

export interface RepoFacts {
  /** Rules in force (not retired): all, the repository's own, the vendored, the blocking. */
  rules: { total: number; project: number; vendor: number; blocking: number; dir: string };
  adrs: { count: number; dir: string };
  features: { stable: number; draft: number; domains: number; dir: string };
  /** The gates of .ai/repo/ci/gates.yaml: what CI or `majordomus finish` runs and refuses on. */
  gates: { count: number; path: string };
  /** Test files and the tests declared in them (a loop that declares many counts once). */
  tests: { unitFiles: number; e2eFiles: number; declared: number; dir: string };
  releases: { count: number; latest: string; path: string };
  /** The plan's issues and how many of them carry `completed_at`. */
  plan: { issues: number; closed: number; milestones: number; dir: string };
  /** One file per definition under content/ (not its schemas); `.rhai` files are scripts. */
  content: { files: number; scripts: number; dir: string };
  /** `#[test]` functions of the Rust kernel. */
  kernel: { tests: number; dir: string };
}

/** The engineering numbers of the repository at `root`, each with the place it was counted in. */
export function repoFacts(root = process.cwd()): RepoFacts {
  const rules = records(root, '.ai/repo/rules', 'rule')
    .filter((r) => one(r.meta.status) !== 'retired');
  const vendor = rules.filter((r) => r.path.includes('/rules/vendor/')).length;
  const features = records(root, '.ai/repo/features', 'feature');
  const status = (s: string) => features.filter((f) => one(f.meta.status) === s).length;
  const unit = filesUnder(root, 'tests/unit').filter((p) => p.endsWith('.test.ts'));
  const e2e = filesUnder(root, 'tests/e2e').filter((p) => p.endsWith('.spec.ts'));
  const releases = [...read(root, 'CHANGELOG.md').matchAll(RELEASE_HEADING)].map((m) => m[1]);
  const issues = filesUnder(root, '.ai/repo/project/issues').filter((p) => p.endsWith('.yaml'));
  const content = filesUnder(root, 'content')
    .filter((p) => !p.startsWith('content/schema/') && !p.endsWith('README.md'));
  const kernel = filesUnder(root, 'crates/kernel/src').filter((p) => p.endsWith('.rs'));
  return {
    rules: { total: rules.length, project: rules.length - vendor, vendor,
      blocking: rules.filter((r) => one(r.meta.class) === 'blocking').length,
      dir: '.ai/repo/rules' },
    adrs: { count: records(root, '.ai/repo/adrs', 'adr').length, dir: '.ai/repo/adrs' },
    features: { stable: status('stable'), draft: status('draft'),
      domains: records(root, '.ai/repo/features/domains', 'domain').length,
      dir: '.ai/repo/features' },
    gates: { count: count(read(root, '.ai/repo/ci/gates.yaml'), /^ {2}- id: /gm),
      path: '.ai/repo/ci/gates.yaml' },
    tests: { unitFiles: unit.length, e2eFiles: e2e.length,
      declared: [...unit, ...e2e].reduce((n, p) => n + count(read(root, p), TEST_DECLARATION), 0),
      dir: 'tests' },
    releases: { count: releases.length, latest: releases[0] ?? '', path: 'CHANGELOG.md' },
    plan: { issues: issues.length,
      closed: issues.filter((p) => /^completed_at: \S/m.test(read(root, p))).length,
      milestones: filesUnder(root, '.ai/repo/project/milestones')
        .filter((p) => p.endsWith('.yaml')).length,
      dir: '.ai/repo/project' },
    content: { files: content.length, scripts: content.filter((p) => p.endsWith('.rhai')).length,
      dir: 'content' },
    kernel: { tests: kernel.reduce((n, p) => n + count(read(root, p), /#\[test\]/g), 0),
      dir: 'crates/kernel' },
  };
}

/** The path of the rule `id` (without its version), or an error: a link must lead somewhere. */
export function rulePath(id: string, root = process.cwd()): string {
  const r = records(root, '.ai/repo/rules', 'rule').find((x) => one(x.meta.id) === id);
  if (!r) throw new Error(`no rule ${id} under .ai/repo/rules`);
  return r.path;
}
