import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ALLOWLIST, allowlistText, check, checkBuilt, checkCatalogue, checkLiterals, czechCounts,
  czechHtmlLines, czechLines, main, PAIRS, pairLines, readAllowlist, selfTest, shrink,
} from '../../scripts/gates/i18n.mjs';
import {
  i18nSource, keysOf, loadCatalogue, messageProblems, schemaLocales,
} from '../../scripts/i18n.mjs';
// @ts-expect-error -- plain ESM helpers of the README generator, no type declarations
import { sitemapXml } from '../../scripts/readme/site.mjs';

const dirs: string[] = [];
afterEach(() => {
  dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true }));
  vi.restoreAllMocks();
});

function tree(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'boxer-i18n-test-'));
  dirs.push(root);
  for (const [p, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, p)), { recursive: true });
    writeFileSync(join(root, p), text);
  }
  return root;
}

const SCHEMA = { 'content/schema/localized-text.schema.json':
  readFileSync('content/schema/localized-text.schema.json', 'utf8') };
const quiet = () => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
};

describe('the catalogue (rule project.bilingual-web)', () => {
  it('holds as it is, and gives every key to the type and every page to the sitemap', () => {
    const { namespaces, errors } = loadCatalogue(process.cwd());
    expect(errors).toEqual([]);
    expect(keysOf(namespaces)).toContain('routes.overview.label');
    expect(schemaLocales(process.cwd())).toEqual(['cs', 'en']);
    const ts = i18nSource(namespaces);
    expect(ts).toContain("  | 'shell.skip'");
    expect(ts).toContain("  'labels.fault.shallow': { deg: string | number; };");
    expect(readFileSync('src/i18n/generated.ts', 'utf8')).toBe(ts);
    const map = sitemapXml('https://x.test/', ['', 'app/', 'projekt/']);
    expect(map).toContain('<loc>https://x.test/en/app/</loc>');
    expect(map).toContain('<xhtml:link rel="alternate" hreflang="x-default" '
      + 'href="https://x.test/en/app/"/>');
    expect(map.match(/<url>/g)).toHaveLength(6);
    expect(readFileSync('public/sitemap.xml', 'utf8'))
      .toContain('hreflang="en" href="https://korczis.github.io/prismatic-boxer/en/projekt/"');
  });

  it.each([
    [null, 'is not an object'],
    [{ cs: 'a', en: 'b', de: 'c' }, 'unknown key de'],
    [{ cs: 'a', en: 'b', same: false }, 'same must be true'],
    [{ cs: 'a', en: 'b', note: 1 }, 'note must be a string'],
    [{ cs: 'a', en: '' }, 'en is missing or empty'],
    [{ cs: '{a', en: 'b' }, 'cs: message'],
    [{ cs: '{a}', en: '{b}' }, 'placeholders differ'],
    [{ cs: '{n, plural, one {#} other {#}}', en: '{n, plural, one {#} other {#s}}' }, 'lacks few'],
    [{ cs: 'Plank', en: 'Plank' }, 'same text'],
    [{ cs: 'Kliky', en: 'Push-ups', same: true }, 'the languages differ'],
  ])('refuses the message %j', (entry, why) => {
    expect(messageProblems(entry).join('; ')).toContain(why);
  });

  it('refuses a file that is no namespace, and a schema that names other languages', () => {
    const root = tree({
      'content/schema/localized-text.schema.json': JSON.stringify({ required: ['cs'] }),
      'content/i18n/readme.txt': 'x',
      'content/i18n/bad.json': '{',
      'content/i18n/b.json': JSON.stringify({ namespace: 'c', extra: 1, $schema: 'x',
        messages: { 'Bad-Key': { cs: 'a', en: 'b' } } }),
      'content/i18n/Up.json': JSON.stringify({ namespace: 'Up', messages: [] }),
    });
    const { errors, namespaces } = loadCatalogue(root);
    const said = errors.join('\n');
    expect(namespaces).toEqual([]);
    for (const why of ['requires cs, the site speaks cs, en', 'readme.txt: not a namespace',
      'bad.json: ', '/namespace: must equal', ': unknown key extra', '/$schema: must be',
      'Bad-Key: not a key', 'Up is not a lowercase', '/messages: must be an object']) {
      expect(said).toContain(why);
    }
    expect(loadCatalogue(tree({})).errors).toEqual(['content/i18n is missing']);
    expect(schemaLocales(tree({}))).toEqual([]);
  });
});

describe('the literal scanner', () => {
  it('finds Czech in strings and templates, and a hard-coded Czech locale', () => {
    const src = [
      "// Přehled in a comment",
      "const a = 'Přehled';",
      '/* Dřepy\n in a block */ const b = "ok";',
      'const c = `text ${f("Kliků")} more ${`inner ž`} tail ě`;',
      "const d = x.replace(/[ě']/g, '');",
      "const e = n.toLocaleString('cs-CZ');",
      "const f = 'escaped \\' quote ř';",
      'const g = `multi',
      'line š`;',
      'const h = { k: 1 }; const i = a / 2; const j = "plain";',
    ].join('\n');
    expect(czechLines(src)).toEqual([2, 5, 7, 8, 10]);
  });

  it('reads HTML text and attributes, not comments or scripts', () => {
    expect(czechHtmlLines('<!-- Čau -->\n<p title="Ahoj">Čau</p>\n<script>"ř"</script>\n'
      + '<style>p{content:"ž"}</style>\n<p>ok</p>')).toEqual([2]);
  });

  it('ratchets: a new or grown file is refused, a shrunk one must shrink the list', () => {
    expect(checkLiterals('.', { 'src/a.ts': 2 }, { 'src/a.ts': 2 })).toEqual([]);
    const said = (counts: Record<string, number>, allowed: Record<string, number>) =>
      checkLiterals('.', counts, allowed).map((f: { message: string }) => f.message).join('\n');
    expect(said({ 'src/a.ts': 1 }, {})).toContain('outside the catalogue');
    expect(said({ 'src/a.ts': 3 }, { 'src/a.ts': 2 })).toContain('allows 2');
    expect(said({ 'src/a.ts': 1 }, { 'src/a.ts': 2 })).toContain('--shrink');
    expect(said({}, { 'src/a.ts': 2 })).toContain('has no Czech left');
  });

  it('counts {cs, en} pairs in code and in JSON, and ratchets them as well', () => {
    expect(pairLines("// { cs: 'x' }\nconst a = { cs: 'Ahoj', en: 'Hi' };\n"
      + "/* cs: 'y' */ const b = {\n  cs: `Čau`,\n};\nconst c = { css: 'x' };")).toEqual([2, 4]);
    expect(pairLines('{ "a": { "cs": "Ahoj", "en": "Hi" } }', true)).toEqual([1]);
    const root = tree({ 'src/p.json': '{\n  "a": { "cs": "Dřep", "en": "Squat" }\n}',
      'src/q.ts': "export const q = { cs: 'Dřepy', en: 'Squats' };\n" });
    expect(czechCounts(root)).toEqual({ 'src/p.json': 1, [`src/p.json${PAIRS}`]: 1,
      'src/q.ts': 1, [`src/q.ts${PAIRS}`]: 1 });
    const said = (counts: Record<string, number>, allowed: Record<string, number>) =>
      checkLiterals('.', counts, allowed).map((f: { message: string }) => f.message).join('\n');
    const k = `src/q.ts${PAIRS}`;
    expect(said({ [k]: 1 }, {})).toContain('pair(s) outside the catalogue');
    expect(said({ [k]: 2 }, { [k]: 1 })).toContain('allows 1');
    expect(said({ [k]: 1 }, { [k]: 2 })).toContain('--shrink');
    expect(said({ [k]: 1 }, { [k]: 1 })).toBe('');
  });

  it('shrinks the list, never raising or adding an entry', () => {
    const root = tree({
      'src/a.ts': "const a = 'Přehled';\n",
      'src/b.ts': "const b = 'Dřep';\nconst c = 'Klik ů';\n",
      'src/c.ts': "const c = 'Úder';\n",
      'app/index.html': '<p>Čau</p>',
      [ALLOWLIST]: allowlistText({ 'src/a.ts': 3, 'src/b.ts': 1, 'src/gone.ts': 4 }),
    });
    expect(czechCounts(root)).toEqual({ 'src/a.ts': 1, 'src/b.ts': 2, 'src/c.ts': 1,
      'app/index.html': 1 });
    expect(shrink(root)).toEqual({ files: 2, lines: 2 });
    expect(readAllowlist(root)).toEqual({ 'src/a.ts': 1, 'src/b.ts': 1 });
    expect(readAllowlist(tree({}))).toEqual({});
  });
});

describe('the bilingual gate', () => {
  it('holds for the repository and its built pages, and proves its refusals', () => {
    quiet();
    expect(check(process.cwd())).toEqual([]);
    expect(main([])).toBe(0);
    expect(selfTest()).toBe(0);
    expect(checkCatalogue(process.cwd())).toEqual([]);
  });

  it('judges built pages page by page', () => {
    const page = (lang: string, og: string) => `<html lang="${lang}">`
      + ['cs', 'en', 'x-default'].map((h) => `<link rel="alternate" hreflang="${h}" `
        + `href="https://x/${h === 'cs' ? '' : 'en/'}">`)
        .join('') + `<meta property="og:locale" content="${og}">`;
    expect(checkBuilt(tree({}))).toEqual([]);
    const ok = tree({ 'dist/index.html': page('cs', 'cs_CZ'), 'dist/en/index.html':
      page('en', 'en_GB'), 'dist/app/index.html': page('cs', 'cs_CZ'),
    'dist/en/app/index.html': page('en', 'en_GB') });
    expect(checkBuilt(ok)).toEqual([]);
  });

  it('shrinks from the command line and reports what is left', () => {
    quiet();
    const root = tree({ ...SCHEMA,
      'content/i18n/a.json': JSON.stringify({ namespace: 'a', messages: {
        x: { cs: 'Ahoj', en: 'Hello' } } }),
      'src/a.ts': "const a = 'Přehled';\n",
      [ALLOWLIST]: allowlistText({ 'src/a.ts': 2 }) });
    expect(main(['--root', root])).toBe(1);
    expect(main(['--root', root, '--shrink'])).toBe(0);
    expect(readAllowlist(root)).toEqual({ 'src/a.ts': 1 });
    expect(main(['--self-test'])).toBe(0);
  });
});
