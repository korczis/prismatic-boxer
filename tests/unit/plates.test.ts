import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { entryById, GLOSSARY } from '../../src/analysis/glossary';
import { glossaryRef } from '../../src/entities/kinds/refs';
import { buildWorld } from '../../src/entities/registry';
import { ALGOGLYPH_CATALOGUE } from '../../src/landing/algoglyph-catalogue';
import {
  PLATES, platesAbout, platesInDoc, plateTitle, plateUrl,
} from '../../src/landing/family';
import { pageHtml } from '../../src/ui/entity-html';
import { detail } from '../../src/ui/glossary';
import { platesHtml } from '../../src/ui/plates';
// @ts-expect-error -- plain ESM helpers of the README generator, no type declarations
import * as md from '../../scripts/readme/plates.mjs';

const world = buildWorld({ sessions: [] });
const STATE = { open: null, at: 0.5, metric: null, side: null, max: null };
const SITE = 'https://example.test/boxer/';
const read = (f: string) => readFileSync(f, 'utf8');

describe('the algoglyph plates BoxER links', () => {
  it('declares every plate once, each in the committed catalogue snapshot', () => {
    const ids = PLATES.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ALGOGLYPH_CATALOGUE.plates.map((p) => p.id)).toEqual(ids);
    for (const p of PLATES) expect(plateTitle(p.id).length).toBeGreaterThan(0);
  });

  it('relates each plate to rows the app has a page for', () => {
    for (const p of PLATES) {
      for (const r of p.about) expect(world.get(r), `${p.id}: ${r.kind}/${r.id}`).toBeDefined();
    }
  });

  it('names sections of documents that exist, each carrying the algoglyph region', () => {
    for (const p of PLATES) {
      for (const d of p.docs) {
        const [file, anchor] = d.split('#');
        const text = read(file);
        expect(text, file).toContain('<!-- boxer:derived:begin algoglyph -->');
        expect(md.headingOf(text, anchor, file).length).toBeGreaterThan(0);
        expect(platesInDoc(file)).toContain(p);
      }
    }
    expect(platesInDoc('docs/nothing.md')).toEqual([]);
  });

  it('cites the plates of physics a camera cannot measure as models, and only those', () => {
    const models = PLATES.filter((p) => p.model);
    expect(models.map((p) => p.id)).toEqual(['punch-impulse', 'kinetic-chain']);
    for (const p of models) {
      expect(p.body.en).toMatch(/\bmodel\b/i);
      expect(p.body.cs).toMatch(/\bmodel\b/i);
    }
    // The force BoxER shows comes with the mass it assumes, never as a measured impact.
    const impulse = PLATES.find((p) => p.id === 'punch-impulse')!;
    expect(impulse.body.en).toMatch(/estimate from the body mass/);
    expect(impulse.body.cs).toMatch(/odhad\s+z hmotnosti/);
  });

  it('finds the plates of a row, in the order PLATES lists them', () => {
    expect(platesAbout({ kind: 'term', id: 'oneEuro' }).map((p) => p.id))
      .toEqual(['biquad-filters', 'one-euro-filter', 'landmark-filters']);
    expect(platesAbout({ kind: 'metric', id: 'oneEuro' })).toEqual([]);
    expect(platesAbout({ kind: 'term', id: 'deload' })).toEqual([]);
  });
});

describe('the plates on the app\'s pages', () => {
  it('draws one card per plate, with its title, address and a model badge where it is one', () => {
    const html = platesHtml({ kind: 'metric', id: 'punchForce' }, 2);
    expect(html).toContain('data-testid="plates"');
    expect(html).toContain('<h2 id="plates-title"');
    expect(html).toContain(`href="${plateUrl('punch-impulse')}"`);
    expect(html).toContain(plateTitle('punch-impulse'));
    expect(html).toContain('data-testid="plate-model"');
    expect(html).toContain('target="_blank" rel="noopener"');
    const filter = platesHtml({ kind: 'term', id: 'oneEuro' }, 3);
    expect(filter).toContain('<h3 id="plates-title"');
    expect(filter.match(/data-testid="plate-card"/g)).toHaveLength(3);
    expect(filter).not.toContain('plate-model');
    expect(platesHtml({ kind: 'term', id: 'deload' }, 2)).toBe('');
  });

  it('puts the panel on the page of every row a plate explains, and on no other', () => {
    for (const k of world.kinds) {
      for (const e of world.rows(k.id)) {
        const html = pageHtml(world, e, STATE);
        expect(html.includes('data-testid="plates"'), `${e.kind}/${e.id}`)
          .toBe(platesAbout(e).length > 0);
      }
    }
  });

  it('puts the panel in the glossary entries of those rows', () => {
    for (const e of GLOSSARY) {
      const html = detail(e, 0.5, false);
      expect(html.includes('data-testid="plates"'), e.id)
        .toBe(platesAbout(glossaryRef(e.id)!).length > 0);
    }
    expect(detail(entryById('oneEuro')!, 0, false)).toContain(plateUrl('one-euro-filter'));
  });
});

describe('the plates in the Markdown (scripts/readme/plates.mjs)', () => {
  it('makes GitHub\'s anchors and refuses a section that is not there', () => {
    expect(md.slug('Push-ups (`pushups.ts`)')).toBe('push-ups-pushupsts');
    expect(md.headingOf('# A\n\n## The filter\n', 'the-filter', 'x.md')).toBe('The filter');
    expect(() => md.headingOf('## Other\n', 'the-filter', 'x.md'))
      .toThrow(/x\.md: no heading with the anchor #the-filter/);
  });

  it('links a row to its page and refuses a row the app does not have', () => {
    expect(md.rowLink(world, SITE, { kind: 'term', id: 'oneEuro' }))
      .toBe(`[${world.get({ kind: 'term', id: 'oneEuro' })!.title}](${SITE}app/#/k/term/oneEuro)`);
    expect(() => md.rowLink(world, SITE, { kind: 'term', id: 'nope' }))
      .toThrow(/term\/nope/);
  });

  it('writes the README table, every plate with where it is linked from', async () => {
    const family = await import('../../src/landing/family');
    const out = md.readmeRegion(family, world, SITE);
    for (const p of PLATES) expect(out).toContain(`(${plateUrl(p.id)})`);
    expect(out).toContain(`${SITE}app/#/k/metric/punchForce`);
    expect(out).toContain('*(model)*');
    // A plate that explains no row and no document is linked from the landing alone.
    const alone = { ...family, PLATES: [{ ...family.PLATES[0], about: [], docs: [] }] };
    expect(md.readmeRegion(alone, world, SITE)).toContain('| the landing page |');
  });

  it('writes one region per document named, each plate with its sections there', async () => {
    const family = await import('../../src/landing/family');
    const regions = md.docRegions(family, read);
    expect(Object.keys(regions).sort()).toEqual([...new Set(PLATES.flatMap((p) =>
      p.docs.map((d) => d.split('#')[0])))].sort());
    const wasm = regions['docs/wasm.md'].algoglyph;
    expect(wasm).toContain(plateUrl('one-euro-filter'));
    expect(wasm).toContain('Here: [The filter](#the-filter).');
    expect(md.entryPlates(family, { kind: 'term', id: 'oneEuro' })).toHaveLength(3);
    expect(md.entryPlates(family, { kind: 'metric', id: 'punchForce' })[0])
      .toContain('*(model)*');
    // A plate that names a document without a section is listed without a "Here".
    const loose = { ...family, platesInDoc: () => [{ ...PLATES[1], docs: ['docs/wasm.md'] }] };
    expect(md.docRegion(loose, 'docs/wasm.md', '')).not.toContain('Here:');
  });
});
