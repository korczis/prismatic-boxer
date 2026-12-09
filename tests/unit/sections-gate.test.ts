import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BREAKAGES, builtPages, check, fixture, literals, main, namer, regionsOf, selfTest, specSources,
} from '../../scripts/gates/sections.mjs';

// The section registry gate (scripts/gates/sections.mjs, audit item #8): every section and
// data-testid of the build is named by a Playwright spec, proved on fixture builds.

const dirs: string[] = [];
const keep = (root: string) => (dirs.push(root), root);
afterEach(() => {
  while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
  vi.restoreAllMocks();
});
const quiet = () => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
};

describe('section registry gate', () => {
  it('reads the sections and testids of a built page', () => {
    const html = '<section id="faq" data-testid="faq-box"><a data-testid="cta-faq"></a>'
      + '</section><section class="x"></section><div :data-testid="dyn" data-testid="a"></div>'
      + '<p data-testid="a"></p>';
    expect(regionsOf(html)).toEqual({
      sections: [{ id: 'faq', testid: 'faq-box' }],
      testids: ['faq-box', 'cta-faq', 'a'],
    });
  });

  it('reads string and template literals, never comments or regular expressions', () => {
    const src = [
      "const a = 'one'; const b = \"two\" // 'not-this'",
      '/* \'nor-this\' */ const re = /\'nor-regex\'/g; const d = x / 2 / y;',
      // A template with an expression holding a template of its own.
      'const t = `plate-${p.id}-${`inner-${q}`}`; const plain = `whole`;',
      "const esc = 'it\\'s';",
    ].join('\n');
    const l = literals(src);
    expect(l.strings).toEqual(['one', 'two', 'whole', "it's"]);
    expect(l.templates).toEqual([['inner-', ''], ['plate-', '-', '']]);
  });

  it('names a testid by a literal, an exact selector or a framed template', () => {
    const n = namer([
      "getByTestId('nav-open'); locator('[data-testid=\"build-stats\"] dd');",
      "locator(\"[data-testid='quoted']\"); locator('[data-testid^=\"feature-\"]');",
      'getByTestId(`plate-${p.id}`); getByTestId(`${x}-tail`); getByTestId(`a${x}`);',
      "goto('./#faq'); locator('#cviky [data-tile]'); expect(id).toBe('zaber');",
    ]);
    for (const t of ['nav-open', 'build-stats', 'quoted', 'plate-lissajous']) {
      expect(n.testid(t), t).toBe(true);
    }
    for (const t of ['feature-x', 'a-tail', 'ab', 'plate-']) expect(n.testid(t), t).toBe(false);
    expect(n.section({ id: 'faq' })).toBe(true);
    expect(n.section({ id: 'cviky' })).toBe(true);
    expect(n.section({ id: 'zaber' })).toBe(true);
    expect(n.section({ id: 'fa' })).toBe(false);
    expect(n.section({ id: 'other', testid: 'nav-open' })).toBe(true);
    expect(n.section({ id: 'other', testid: 'unnamed' })).toBe(false);
  });

  it('refuses a build where a section or a testid has no spec, once per region', () => {
    const root = keep(fixture({ 'a.spec.ts': "goto('./'); getByTestId('nav-open');" }));
    expect(builtPages(root)).toEqual(['dist/index.html', 'dist/en/index.html']);
    expect(specSources(root)).toHaveLength(1);
    const found = check(root).map((f) => `${f.path}: ${f.message}`);
    expect(found).toContain('dist/index.html: section #faq (and 1 more page(s)) is named by no '
      + 'Playwright spec under tests/e2e/');
    expect(found).toContain('dist/index.html: data-testid "plate-a" (and 1 more page(s)) is '
      + 'named by no Playwright spec under tests/e2e/');
    expect(found.some((f) => f.includes('"nav-open"'))).toBe(false);
    quiet();
    expect(main(['--root', root])).toBe(1);
  });

  it('holds for specs that name every region, and says so when there is no build', () => {
    quiet();
    const good = keep(fixture({ 'a.spec.ts': "goto('./#faq'); goto('#plates');\n"
      + "getByTestId('nav-open'); getByTestId('cta-faq'); getByTestId('plates');\n"
      + 'for (const p of PLATES) getByTestId(`plate-${p.id}`);' }));
    expect(check(good)).toEqual([]);
    expect(main(['--root', good])).toBe(0);
    const empty = keep(mkdtempSync(join(tmpdir(), 'boxer-sections-')));
    expect(main(['--root', empty])).toBe(0);
    expect(console.log).toHaveBeenCalledWith(expect.stringContaining('no build'));
  });

  it('a section counts once per page set, whatever language holds it', () => {
    const root = keep(mkdtempSync(join(tmpdir(), 'boxer-sections-')));
    for (const p of ['dist/projekt/index.html', 'dist/en/app/index.html']) {
      mkdirSync(dirname(join(root, p)), { recursive: true });
      writeFileSync(join(root, p), '<section id="only"></section>');
    }
    expect(check(root, []).map((f) => f.message)).toEqual([
      'section #only (and 1 more page(s)) is named by no Playwright spec under tests/e2e/',
    ]);
  });

  it('its self-test refuses every breakage by name', () => {
    const log = vi.fn();
    expect(selfTest(log)).toEqual([]);
    expect(log).toHaveBeenCalledTimes(BREAKAGES.length);
    quiet();
    expect(main(['--self-test'])).toBe(0);
  });
});
