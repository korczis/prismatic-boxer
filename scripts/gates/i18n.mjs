#!/usr/bin/env node
// Rule project.bilingual-web (ADR 0014): the served web speaks Czech and English, every page in
// both, every message in both. The gate refuses:
//
//   catalogue  a message missing or empty in a language, placeholders that differ between the
//              languages, a plural without a category its language needs, Czech equal to English
//              unless marked `same: true` (scripts/i18n.mjs, which the content gate runs too)
//   pages      a `{{t:<key>}}` placeholder in a page's source that the catalogue lacks
//   built      when dist/ exists: a page without its sibling in the other language, without
//              `<html lang>` of its address, without an hreflang alternate for every language
//              and x-default (x-default the English address), or without `og:locale`
//   literals   a Czech user-facing literal in src/**.ts or a page's source outside the catalogue
//              (a string with Czech letters, or a hard-coded 'cs-CZ' locale). The files not yet
//              extracted are listed in scripts/gates/i18n-allowlist.json with their count of such
//              lines; the list may only shrink: a new file, a grown count, or a count that fell
//              without the list following it (`--shrink` writes the lower counts) is refused.
//   pairs      a `{ cs: …, en: … }` object in src/**.ts or src/**.json: a second translation
//              mechanism beside the catalogue and LocalizedText, ratcheted the same way.
//
// usage: node scripts/gates/i18n.mjs [--root <dir>] [--shrink] [--self-test]
//        exit 0 holds, 1 refused, 2 bad input
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { keysOf, loadCatalogue } from '../i18n.mjs';
import {
  DEFAULT_LOCALE, LOCALES, OG_LOCALE, PAGES, prefixOf, X_DEFAULT_LOCALE,
} from '../../src/i18n/scheme.mjs';
import { read, report, ROOT, walk } from './lib.mjs';

export const ALLOWLIST = 'scripts/gates/i18n-allowlist.json';
/** Files that are the catalogue's own output, not sources of words. */
const DERIVED = new Set(['src/i18n/generated.ts']);
const CZECH = /[áčďéěíňóřšťúůýžÁČĎÉĚÍŇÓŘŠŤÚŮÝŽ]/;

/** The page sources: index.html, app/, projekt/, embed/ (the en/ mirrors are their copies). */
export const pageSources = (root) =>
  PAGES.map((p) => `${p}index.html`).filter((p) => existsSync(join(root, p)));

/** Findings of the catalogue (content/i18n). */
export function checkCatalogue(root) {
  return loadCatalogue(root).errors.map((e) => {
    const at = e.search(/[:/]/);
    return { path: e.slice(0, at), message: e.slice(at).replace(/^:\s*/, '') };
  });
}

/** Placeholders in the page sources that name no message. */
export function checkPageKeys(root) {
  const keys = new Set(keysOf(loadCatalogue(root).namespaces));
  return pageSources(root).flatMap((path) => read(root, path).split('\n').flatMap((l, i) =>
    [...l.matchAll(/\{\{t:([\w.-]+)\}\}/g)].filter((m) => !keys.has(m[1]))
      .map((m) => ({ path, line: i + 1,
        message: `{{t:${m[1]}}} is no message of content/i18n` }))));
}

/** Findings of the built pages under `dist`, when there is a build. */
export function checkBuilt(root, dist = 'dist') {
  if (!existsSync(join(root, dist, 'index.html'))) return [];
  const out = [];
  for (const rest of PAGES) {
    if (!existsSync(join(root, dist, rest, 'index.html'))) continue;
    for (const l of LOCALES) {
      const path = `${dist}/${prefixOf(l)}${rest}index.html`;
      if (!existsSync(join(root, path))) {
        out.push({ path, message: `missing: ${dist}/${rest}index.html has no ${l} sibling` });
        continue;
      }
      const html = read(root, path);
      if (!new RegExp(`<html[^>]* lang="${l}"`).test(html)) {
        out.push({ path, message: `<html> does not say lang="${l}"` });
      }
      const href = (h) =>
        new RegExp(`<link rel="alternate" hreflang="${h}" href="(https://[^"]+)"`).exec(html)?.[1];
      for (const h of [...LOCALES, 'x-default']) {
        if (!href(h)) out.push({ path, message: `no hreflang="${h}" alternate` });
      }
      if (href('x-default') && href('x-default') !== href(X_DEFAULT_LOCALE)) {
        out.push({ path, message: `hreflang="x-default" is not the ${X_DEFAULT_LOCALE} address `
          + `(${href(X_DEFAULT_LOCALE)})` });
      }
      if (!html.includes(`<meta property="og:locale" content="${OG_LOCALE[l]}">`)) {
        out.push({ path, message: `no og:locale ${OG_LOCALE[l]}` });
      }
    }
  }
  return out;
}

/**
 * The 1-based lines of a TypeScript source on which a string, template or 'cs-CZ' literal holds
 * Czech. Comments are skipped, and so are regular expression literals.
 */
export function czechLines(text) {
  const lines = new Set();
  let line = 1;
  let i = 0;
  let prev = '';
  const n = text.length;
  const mark = (c) => {
    if (CZECH.test(c)) lines.add(line);
  };
  // A stack of open template literals: the brace depth at which each `${` started.
  const templates = [];
  let depth = 0;
  const string = (q) => {
    const start = line;
    let body = '';
    i++;
    while (i < n && text[i] !== q) {
      if (text[i] === '\\') {
        body += text[i + 1] ?? '';
        i += 2;
        continue;
      }
      if (text[i] === '\n') line++;
      mark(text[i]);
      body += text[i++];
    }
    i++;
    if (body === 'cs-CZ') lines.add(start);
  };
  const template = () => {
    i++;
    while (i < n) {
      const c = text[i];
      if (c === '\\') {
        i += 2;
        continue;
      }
      if (c === '`') {
        i++;
        return;
      }
      if (c === '$' && text[i + 1] === '{') {
        templates.push(depth);
        depth++;
        i += 2;
        return;
      }
      if (c === '\n') line++;
      mark(c);
      i++;
    }
  };
  while (i < n) {
    const c = text[i];
    const next = text[i + 1];
    if (c === '\n') {
      line++;
      i++;
      continue;
    }
    if (c === '/' && next === '/') {
      while (i < n && text[i] !== '\n') i++;
      continue;
    }
    if (c === '/' && next === '*') {
      const end = text.indexOf('*/', i + 2);
      const stop = end < 0 ? n : end + 2;
      for (; i < stop; i++) if (text[i] === '\n') line++;
      continue;
    }
    if (c === '/' && (prev === '' || /[(,=:[!&|?{};+\-*%<>~^]/.test(prev))) {
      // A regular expression literal: to its closing slash, past classes and escapes.
      let cls = false;
      i++;
      while (i < n && text[i] !== '\n' && (cls || text[i] !== '/')) {
        if (text[i] === '\\') i++;
        else if (text[i] === '[') cls = true;
        else if (text[i] === ']') cls = false;
        i++;
      }
      i++;
      prev = '/';
      continue;
    }
    if (c === '\'' || c === '"') {
      string(c);
      prev = 'a';
      continue;
    }
    if (c === '`') {
      template();
      prev = 'a';
      continue;
    }
    if (c === '{') depth++;
    if (c === '}') {
      depth--;
      if (templates.length && templates[templates.length - 1] === depth) {
        templates.pop();
        // Back inside the template: read on as its text.
        i--;
        template();
        prev = 'a';
        continue;
      }
    }
    if (!/\s/.test(c)) prev = c;
    i++;
  }
  return [...lines].sort((a, b) => a - b);
}

/** The lines of an HTML source whose text or attributes hold Czech (comments and scripts out). */
export function czechHtmlLines(text) {
  const blank = (m) => m.replace(/[^\n]/g, ' ');
  const kept = text.replace(/<!--[\s\S]*?-->/g, blank)
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/g, blank);
  return kept.split('\n').flatMap((l, i) => (CZECH.test(l) ? [i + 1] : []));
}

/** The suffix of an allowlist key that counts `{cs, en}` pairs, not Czech lines. */
export const PAIRS = ' {cs,en}';

/** A line that opens a pair of languages: a `cs` key with a string value (TS or JSON). */
const PAIR = /(?:^|[{,\s])(["']?)cs\1\s*:\s*["'`]/;

/**
 * The 1-based lines that open a `{cs, en}` pair: a second translation mechanism beside the
 * catalogue. Comments are skipped in TypeScript.
 */
export function pairLines(text, json = false) {
  const code = json ? text : text.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:'"`])\/\/[^\n]*/g, '$1');
  return code.split('\n').flatMap((l, i) => (PAIR.test(l) ? [i + 1] : []));
}

/**
 * Every judged file with its count of Czech lines, by path, and of its `{cs, en}` pairs, by
 * path + PAIRS (files with none left out). Judged: src/**.ts, src/**.json and the pages' sources.
 */
export function czechCounts(root) {
  const ts = walk(root, 'src', (p) => p.endsWith('.ts') && !p.endsWith('.d.ts') && !DERIVED.has(p));
  const json = walk(root, 'src', (p) => p.endsWith('.json'));
  const out = {};
  const put = (path, n) => {
    if (n) out[path] = n;
  };
  for (const path of ts) {
    const text = read(root, path);
    put(path, czechLines(text).length);
    put(`${path}${PAIRS}`, pairLines(text).length);
  }
  for (const path of json) {
    const text = read(root, path);
    put(path, text.split('\n').filter((l) => CZECH.test(l)).length);
    put(`${path}${PAIRS}`, pairLines(text, true).length);
  }
  for (const path of pageSources(root)) put(path, czechHtmlLines(read(root, path)).length);
  return out;
}

/** The allowlist under `root`, or {} when there is none. */
export function readAllowlist(root) {
  const p = join(root, ALLOWLIST);
  return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')).files ?? {} : {};
}

/** Findings of the literal ratchet: counts against the allowlist. */
export function checkLiterals(root, counts = czechCounts(root), allowed = readAllowlist(root)) {
  const out = [];
  for (const [key, n] of Object.entries(counts)) {
    const max = allowed[key];
    const pairs = key.endsWith(PAIRS);
    const path = pairs ? key.slice(0, -PAIRS.length) : key;
    if (pairs && max === undefined) {
      out.push({ path, message: `${n} {cs, en} pair(s) outside the catalogue: read the words `
        + 'with t() from content/i18n, or give the definition a LocalizedText field (ADR 0014)' });
    } else if (pairs && n !== max) {
      out.push({ path, message: n > max ? `${n} {cs, en} pair(s), the allowlist allows ${max}`
        : `${n} {cs, en} pair(s), the allowlist still says ${max}: run --shrink` });
    } else if (pairs) {
      continue;
    } else if (max === undefined) {
      out.push({ path, message: `${n} line(s) of Czech outside the catalogue; put the words in `
        + 'content/i18n/ and read them with t() (ADR 0014)' });
    } else if (n > max) {
      out.push({ path, message: `${n} line(s) of Czech, the allowlist allows ${max}: new words `
        + 'go into content/i18n/, both languages at once' });
    } else if (n < max) {
      out.push({ path, message: `${n} line(s) of Czech, the allowlist still says ${max}: run `
        + 'node scripts/gates/i18n.mjs --shrink so the list follows' });
    }
  }
  for (const path of Object.keys(allowed)) {
    if (!(path in counts)) {
      out.push({ path: ALLOWLIST, message: `${path} has no Czech left (or is gone): drop it with `
        + '--shrink' });
    }
  }
  return out;
}

/** The allowlist file for `files` ({path: lines}), sorted by path. */
export function allowlistText(files) {
  const sorted = Object.fromEntries(Object.entries(files).sort(([a], [b]) => a.localeCompare(b)));
  return `${JSON.stringify({
    description: 'Files not yet extracted into content/i18n (ADR 0014), each with its count of '
      + 'lines that hold Czech outside the catalogue. scripts/gates/i18n.mjs refuses a file not '
      + 'listed here and a count above its entry. The list only shrinks (--shrink); each '
      + 'extraction slice empties part of it.',
    files: sorted,
  }, null, 2)}\n`;
}

/** Writes the allowlist down to the counts as they are; never raises an entry or adds one. */
export function shrink(root) {
  const counts = czechCounts(root);
  const files = Object.fromEntries(Object.entries(readAllowlist(root))
    .filter(([p]) => counts[p]).map(([p, max]) => [p, Math.min(max, counts[p])]));
  writeFileSync(join(root, ALLOWLIST), allowlistText(files));
  return { files: Object.keys(files).length,
    lines: Object.values(files).reduce((a, b) => a + b, 0) };
}

export function check(root) {
  return [...checkCatalogue(root), ...checkPageKeys(root), ...checkBuilt(root),
    ...checkLiterals(root)];
}

/** Proves the gate refuses each case on fixture trees, and holds for a clean one. */
export function selfTest() {
  const schema = readFileSync(join(ROOT, 'content/schema/localized-text.schema.json'), 'utf8');
  const made = [];
  const fixture = (files) => {
    const root = mkdtempSync(join(tmpdir(), 'boxer-i18n-'));
    made.push(root);
    const all = {
      'content/schema/localized-text.schema.json': schema,
      'content/i18n/a.json': JSON.stringify({ namespace: 'a', messages: {
        hi: { cs: 'Ahoj {name}', en: 'Hello {name}' },
        n: { cs: '{n, plural, one {# kolo} few {# kola} other {# kol}}',
          en: '{n, plural, one {# round} other {# rounds}}' },
        brand: { cs: 'BoxER', en: 'BoxER', same: true },
      } }),
      'app/index.html': '<title>{{t:a.hi}}</title>',
      [ALLOWLIST]: JSON.stringify({ files: {} }),
      'src/x.ts': "export const x = 'plain';\n",
      ...files,
    };
    for (const [p, text] of Object.entries(all)) {
      if (text === null) continue;
      mkdirSync(dirname(join(root, p)), { recursive: true });
      writeFileSync(join(root, p), text);
    }
    return root;
  };
  const page = (lang, og) => `<html lang="${lang}"><head>`
    + `<link rel="alternate" hreflang="cs" href="https://x/">`
    + `<link rel="alternate" hreflang="en" href="https://x/en/">`
    + `<link rel="alternate" hreflang="x-default" href="https://x/en/">`
    + `<meta property="og:locale" content="${og}"></head></html>`;
  const built = { 'dist/index.html': page('cs', 'cs_CZ'),
    'dist/en/index.html': page('en', 'en_GB') };
  const msg = (entry) => ({ 'content/i18n/a.json': JSON.stringify({ namespace: 'a',
    messages: { hi: { cs: 'Ahoj {name}', en: 'Hello {name}' }, x: entry } }) });
  const cases = [
    ['a message missing a language', msg({ cs: 'Ahoj' }), 'en is missing or empty'],
    ['a message empty in a language', msg({ cs: 'Ahoj', en: ' ' }), 'en is missing or empty'],
    ['placeholders that differ', msg({ cs: 'Ahoj {a}', en: 'Hello {b}' }), 'placeholders differ'],
    ['a plural without a category', msg({ cs: '{n, plural, one {#} other {#}}',
      en: '{n, plural, one {#} other {# x}}' }), 'lacks few'],
    ['Czech equal to English', msg({ cs: 'Plank', en: 'Plank' }), 'same text'],
    ['a page key the catalogue lacks', { 'app/index.html': '{{t:a.nope}}' }, 'no message'],
    ['a built page without its sibling', { 'dist/index.html': page('cs', 'cs_CZ') },
      'has no en sibling'],
    ['a built page without lang', { ...built, 'dist/en/index.html': page('cs', 'en_GB') },
      'lang="en"'],
    ['a built page without hreflang', { ...built, 'dist/en/index.html': page('en', 'en_GB')
      .replace(/<link rel="alternate" hreflang="x-default"[^>]*>/, '') }, 'x-default'],
    ['an x-default that is not English', { ...built, 'dist/en/index.html': page('en', 'en_GB')
      .replace('"x-default" href="https://x/en/"', '"x-default" href="https://x/"') },
    'is not the en address'],
    ['a built page without og:locale', { ...built, 'dist/en/index.html': page('en', 'cs_CZ') },
      'og:locale en_GB'],
    ['a new file with Czech', { 'src/y.ts': "export const y = 'Přehled';\n" }, 'outside the'],
    ['a hard-coded Czech locale', { 'src/y.ts': "export const y = n.toLocaleString('cs-CZ');\n" },
      'outside the'],
    ['an allowlisted file grown', { 'src/y.ts': "const a = 'Kliků';\nconst b = 'Dřepy';\n",
      [ALLOWLIST]: JSON.stringify({ files: { 'src/y.ts': 1 } }) }, 'allows 1'],
    ['a {cs, en} pair in code', { 'src/y.ts': "const y = { cs: 'Ahoj', en: 'Hello' };\n",
      [ALLOWLIST]: JSON.stringify({ files: { 'src/y.ts': 1 } }) }, '{cs, en} pair'],
    ['a {cs, en} pair file in src', { 'src/y.json': '{ "a": { "cs": "Hi", "en": "Hello" } }' },
      '{cs, en} pair'],
    ['an allowlisted file shrunk without the list', { 'src/y.ts': "const a = 'Dřepy';\n",
      [ALLOWLIST]: JSON.stringify({ files: { 'src/y.ts': 2 } }) }, '--shrink'],
  ];
  let failed = 0;
  try {
    const clean = check(fixture(built));
    if (clean.length) {
      failed++;
      console.error(`i18n self-test: a clean tree was refused: ${JSON.stringify(clean)}`);
    }
    for (const [name, files, expect] of cases) {
      const found = check(fixture(files));
      if (!found.some((f) => f.message.includes(expect))) {
        failed++;
        console.error(`i18n self-test: did not refuse ${name} (${JSON.stringify(found)})`);
      }
    }
  } finally {
    for (const d of made) rmSync(d, { recursive: true, force: true });
  }
  if (failed) {
    console.error(`i18n self-test: FAILED, ${failed} case(s)`);
    return 1;
  }
  console.log(`i18n self-test: refuses all ${cases.length} cases and holds for a clean tree`);
  return 0;
}

export function main(argv) {
  if (argv.includes('--self-test')) return selfTest();
  const at = argv.indexOf('--root');
  const root = at >= 0 ? argv[at + 1] : ROOT;
  if (argv.includes('--shrink')) {
    const { files, lines } = shrink(root);
    console.log(`i18n: allowlist ${files} file(s), ${lines} line(s) left to extract`);
  }
  const all = Object.entries(readAllowlist(root));
  const left = Object.fromEntries(all.filter(([k]) => !k.endsWith(PAIRS)));
  const pairs = all.filter(([k]) => k.endsWith(PAIRS));
  const lines = Object.values(left).reduce((a, b) => a + b, 0);
  const pairCount = pairs.reduce((a, [, n]) => a + n, 0);
  const built = existsSync(join(root, 'dist/index.html')) ? 'built pages in both languages, '
    : '';
  return report('i18n', check(root), `${built}every message in ${LOCALES.join(' and ')}, `
    + `no new Czech outside content/i18n (${Object.keys(left).length} file(s), ${lines} line(s) `
    + `left to extract, ${pairCount} {cs, en} pair(s) in ${pairs.length} file(s); default `
    + `${DEFAULT_LOCALE})`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(main(process.argv.slice(2)));
}
