#!/usr/bin/env node
// The section registry gate (rule project.e2e-covers-ui; owner order 2026-12-09: "co neni live a
// pokryto playwright testy neexistuje"): every region the built site shows is named by a
// Playwright spec. A region is a `<section id>` or an element with a `data-testid` in a built
// page (src/i18n/scheme.mjs PAGES in every language: the landing, the app's shell, the project
// page, the embed; the share pages under s/ are judged by the head gate). The list is read from
// dist/, never typed: a section a change adds is judged the moment it is built.
//
// A spec (any .ts under tests/e2e) names
//   a testid  by a string literal equal to it, an exact attribute selector in a literal
//             (`[data-testid="build-stats"] dd`; a prefix selector `^=` names nothing), or a
//             template literal whose fixed parts frame it and whose first part is not empty
//             (`plate-${p.id}` names every plate: a loop over the registry they are drawn from)
//   a section by a literal holding `#<id>` (a locator, an address), its id as a whole literal,
//             or the testid of the section element itself
// Comments and regular expressions name nothing. A name only says a spec reaches the region;
// what the spec asserts there is the spec's (tests/e2e/regions.spec.ts asserts behaviour).
//
// usage: node scripts/gates/sections.mjs [--root <dir>] [--self-test]
//        exit 0 holds (also: no build, nothing judged, said), 1 refused
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { LOCALES, PAGES, prefixOf } from '../../src/i18n/scheme.mjs';
import { read, report, ROOT, walk } from './lib.mjs';

export const SPECS = 'tests/e2e';

/** The built pages of the site, every page of the scheme in every language, that exist. */
export const builtPages = (root) => LOCALES.flatMap((l) => PAGES.map((p) =>
  `dist/${prefixOf(l)}${p}index.html`)).filter((p) => existsSync(join(root, p)));

/** The regions of one page: its section ids (with the section's own testid) and its testids. */
export function regionsOf(html) {
  const attr = (tag, name) => new RegExp(`\\s${name}="([^"]+)"`).exec(tag)?.[1];
  const sections = [...html.matchAll(/<section\b[^>]*>/g)]
    .map((m) => ({ id: attr(m[0], 'id'), testid: attr(m[0], 'data-testid') }))
    .filter((s) => s.id);
  const testids = [...new Set([...html.matchAll(/\sdata-testid="([^"]+)"/g)].map((m) => m[1]))];
  return { sections, testids };
}

/**
 * The string and template literals of a TypeScript source, comments and regular expressions
 * skipped; a template is its fixed parts (one part: a plain string).
 */
export function literals(src) {
  const strings = [];
  const templates = [];
  const n = src.length;
  const quoted = (i, q) => {
    let s = '';
    for (i++; i < n && src[i] !== q && src[i] !== '\n'; i++) {
      if (src[i] === '\\') i++;
      s += src[i];
    }
    strings.push(s);
    return i + 1;
  };
  const regex = (i) => {
    let cls = false;
    for (i++; i < n && src[i] !== '\n'; i++) {
      const c = src[i];
      if (c === '\\') i++;
      else if (cls) cls = c !== ']';
      else if (c === '[') cls = true;
      else if (c === '/') break;
    }
    for (i++; /[a-z]/.test(src[i] ?? ''); i++);
    return i;
  };
  let code;
  const template = (i) => {
    const parts = [''];
    for (i++; i < n && src[i] !== '`';) {
      if (src[i] === '\\') {
        parts[parts.length - 1] += src[i + 1];
        i += 2;
      } else if (src[i] === '$' && src[i + 1] === '{') {
        i = code(i + 2, true);
        parts.push('');
      } else parts[parts.length - 1] += src[i++];
    }
    if (parts.length === 1) strings.push(parts[0]);
    else templates.push(parts);
    return i + 1;
  };
  code = (i, nested) => {
    let depth = 0;
    let prev = '';
    while (i < n) {
      const c = src[i];
      if (c === '/' && src[i + 1] === '/') {
        while (i < n && src[i] !== '\n') i++;
      } else if (c === '/' && src[i + 1] === '*') {
        const end = src.indexOf('*/', i + 2);
        i = end < 0 ? n : end + 2;
      } else if (c === "'" || c === '"' || c === '`') {
        i = c === '`' ? template(i) : quoted(i, c);
        prev = 'x';
      } else if (c === '/' && (prev === '' || '(,=:[!&|?{};>'.includes(prev))) {
        i = regex(i);
        prev = 'x';
      } else {
        if (c === '{') depth++;
        if (c === '}' && nested && depth-- === 0) return i + 1;
        if (!/\s/.test(c)) prev = c;
        i++;
      }
    }
    return i;
  };
  code(0, false);
  return { strings, templates };
}

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** What the specs name: `testid(t)` and `section({ id, testid })` answer whether one is named. */
export function namer(sources) {
  const strings = new Set();
  const templates = [];
  for (const src of sources) {
    const l = literals(src);
    for (const s of l.strings) strings.add(s);
    templates.push(...l.templates);
  }
  // A template with an empty or one-letter head frames nearly anything; it names nothing.
  const patterns = templates.filter((p) => p[0].length >= 2)
    .map((p) => new RegExp(`^${p.map(escape).join('.+')}$`));
  const texts = [...strings, ...templates.flat()];
  // An attribute selector names its testid exactly: `[data-testid="build-stats"] dd`.
  const selected = new Set(texts.flatMap((x) => [...x.matchAll(/data-testid=(?:"([^"]+)"|'([^']+)')/g)]
    .map((m) => m[1] ?? m[2])));
  const testid = (t) => strings.has(t) || selected.has(t) || patterns.some((p) => p.test(t));
  const anchor = (id) => new RegExp(`#${escape(id)}(?![\\w-])`);
  const section = (s) => strings.has(s.id) || texts.some((x) => anchor(s.id).test(x))
    || (!!s.testid && testid(s.testid));
  return { testid, section };
}

/** The specs' sources: every .ts under tests/e2e. */
export const specSources = (root) => walk(root, SPECS, (f) => f.endsWith('.ts'))
  .map((f) => read(root, f));

/** The regions of the build no spec names, one finding per region at the first page with it. */
export function check(root, sources = specSources(root)) {
  const named = namer(sources);
  const seen = new Map();
  for (const page of builtPages(root)) {
    const { sections, testids } = regionsOf(read(root, page));
    const add = (key, what, ok) => {
      if (ok) return;
      const s = seen.get(key) ?? { page, what, pages: 0 };
      s.pages++;
      seen.set(key, s);
    };
    for (const s of sections) add(`#${s.id}`, `section #${s.id}`, named.section(s));
    for (const t of testids) add(`t:${t}`, `data-testid "${t}"`, named.testid(t));
  }
  return [...seen.values()].map((s) => ({
    path: s.page,
    message: `${s.what}${s.pages > 1 ? ` (and ${s.pages - 1} more page(s))` : ''} is named by `
      + `no Playwright spec under ${SPECS}/`,
  }));
}

/** A fixture tree: a built landing in both languages and the specs given. */
export function fixture(specs) {
  const root = mkdtempSync(join(tmpdir(), 'boxer-sections-'));
  const page = '<html><body><nav data-testid="nav-open"></nav><section id="faq">'
    + '<a data-testid="cta-faq" href="#">x</a></section><section id="plates" data-testid="plates">'
    + '<article data-testid="plate-a"></article><article data-testid="plate-b"></article>'
    + '</section></body></html>';
  for (const p of ['dist/index.html', 'dist/en/index.html']) {
    mkdirSync(dirname(join(root, p)), { recursive: true });
    writeFileSync(join(root, p), page);
  }
  for (const [name, src] of Object.entries(specs)) {
    mkdirSync(join(root, SPECS), { recursive: true });
    writeFileSync(join(root, SPECS, name), src);
  }
  return root;
}

const GOOD = [
  "await page.goto('./#faq');",
  "await page.getByTestId('nav-open').click();",
  "await expect(page.locator('[data-testid=\"cta-faq\"]')).toBeVisible();",
  'await page.getByTestId(\'plates\').isVisible();',
  'for (const p of PLATES) await page.getByTestId(`plate-${p.id}`).click();',
].join('\n');

/** Each way a region goes unnamed, and the finding it must give. */
export const BREAKAGES = [
  ['a section no spec names', GOOD.replace("'./#faq'", "'./'"),
    'section #faq (and 1 more page(s)) is named by no Playwright spec'],
  ['a testid no spec names', GOOD.replace('="cta-faq"', '="cta"'),
    'data-testid "cta-faq"'],
  ['a prefix selector', GOOD.replace('="cta-faq"', '^="cta-"'),
    'data-testid "cta-faq"'],
  ['a name only in a comment', GOOD.replace("await page.getByTestId('nav-open').click();",
    "// 'nav-open' is not tested"), 'data-testid "nav-open"'],
  ['a name only in a regular expression', GOOD.replace("await page.getByTestId('nav-open')",
    'await page.getByTestId(/nav-open/)'), 'data-testid "nav-open"'],
  ['a template with no head', GOOD.replace('`plate-${p.id}`', '`${p.id}`'),
    'data-testid "plate-a"'],
];

/** Proves the gate on fixtures: the good specs hold, each breakage is refused by name. */
export function selfTest(log = console.log) {
  const failures = [];
  const good = fixture({ 'a.spec.ts': GOOD });
  const held = check(good);
  if (held.length) failures.push(`the good specs were refused: ${held.map((f) => f.message)}`);
  rmSync(good, { recursive: true, force: true });
  for (const [name, src, want] of BREAKAGES) {
    const root = fixture({ 'a.spec.ts': src });
    const got = check(root).map((f) => f.message);
    if (!got.some((m) => m.includes(want))) failures.push(`${name}: not refused (${got})`);
    else log(`refused: ${name}`);
    rmSync(root, { recursive: true, force: true });
  }
  return failures;
}

export function main(argv) {
  if (argv.includes('--self-test')) {
    const failures = selfTest();
    for (const f of failures) console.error(f);
    console.log(`sections self-test: ${failures.length ? 'FAILED' : 'every breakage refused'}`);
    return failures.length ? 1 : 0;
  }
  const i = argv.indexOf('--root');
  const root = i >= 0 ? argv[i + 1] : ROOT;
  const pages = builtPages(root);
  if (!pages.length) {
    console.log('sections: no build (dist/) to judge; run it after `BASE=/ yarn build`');
    return 0;
  }
  return report('sections', check(root),
    `every section and data-testid of ${pages.length} built pages is named by a spec`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(main(process.argv.slice(2)));
}
