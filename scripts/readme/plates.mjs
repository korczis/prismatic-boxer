// The algoglyph plates in the Markdown: the README's table, the `algoglyph` region of every
// document a plate names, and the plate links of docs/glossary.md. All of it is read from PLATES
// in src/landing/family.ts (each plate's `about` rows and `docs` sections), the one declaration
// the app's entity pages and glossary read too; nothing here names a plate itself.

/** GitHub's anchor of a Markdown heading. */
export const slug = (heading) => heading.toLowerCase().replace(/[^\p{L}\p{N} _-]/gu, '')
  .replace(/ /g, '-');

/** The heading of `text` whose anchor is `anchor`; a section a plate names must exist. */
export function headingOf(text, anchor, where) {
  const h = text.split('\n').filter((l) => /^#{1,6} /.test(l)).map((l) => l.replace(/^#+ /, ''))
    .find((l) => slug(l) === anchor);
  if (!h) throw new Error(`${where}: no heading with the anchor #${anchor}`);
  return h;
}

const plateLink = (family, p) => `[${family.plateTitle(p.id)}](${family.plateUrl(p.id)})`
  + (p.model ? ' *(model)*' : '');

/** A row's page in the app, titled as the app titles it. */
export function rowLink(world, site, r) {
  const e = world.get(r);
  if (!e) throw new Error(`a plate is about ${r.kind}/${r.id}, which the app has no page for`);
  return `[${e.title}](${site}app/#/k/${r.kind}/${encodeURIComponent(r.id)})`;
}

/** The README's table: each plate, the code it draws, the app's pages and docs that link it. */
export function readmeRegion(family, world, site) {
  return [
    `algoglyph's [catalogue](${family.ALGOGLYPH_URL}catalogue.json) held `
      + `${family.ALGOGLYPH_LIVE} live plates when this page was generated; the plates below `
      + 'are checked against it by `node scripts/algoglyph.mjs --check`. A plate marked '
      + '*model* simulates physics a camera does not measure.',
    '',
    `| algoglyph plate | BoxER code | Linked from | Why it belongs here |`,
    '| --- | --- | --- | --- |',
    ...family.PLATES.map((p) => `| ${plateLink(family, p)} | [\`${p.path}\`](${p.path}) | ${[
      ...p.about.map((r) => rowLink(world, site, r)),
      ...p.docs.map((d) => `[${d.replace(/^docs\//, '').replace('#', ' § ')}](${d})`),
    ].join(', ') || 'the landing page'} | ${p.body.en} |`),
  ].join('\n');
}

/** The `algoglyph` region of one document: the plates that name it, each with its sections. */
export function docRegion(family, file, text) {
  const plates = family.platesInDoc(file);
  return [
    'Live simulations in the sister gallery [algoglyph](' + family.ALGOGLYPH_URL + '), on '
      + 'synthetic data; none of them sees a camera. Written by `scripts/readme.mjs` from '
      + '`PLATES` in [`src/landing/family.ts`](../src/landing/family.ts).',
    '',
    ...plates.map((p) => {
      const here = p.docs.filter((d) => d.split('#')[0] === file).map((d) => d.split('#')[1])
        .filter(Boolean).map((a) => `[${headingOf(text, a, file)}](#${a})`);
      return `- ${plateLink(family, p)}: ${p.body.en}${here.length ? ` Here: ${here.join(', ')}.`
        : ''}`;
    }),
  ].join('\n');
}

/** The documents the plates name, each with its `algoglyph` region; `read` gives a file's text. */
export function docRegions(family, read) {
  const files = [...new Set(family.PLATES.flatMap((p) => p.docs.map((d) => d.split('#')[0])))];
  return Object.fromEntries(files.map((f) => [f, { algoglyph: docRegion(family, f, read(f)) }]));
}

/** The plate links of one glossary entry, for docs/glossary.md; `ref` is the entry's row. */
export const entryPlates = (family, ref) => family.platesAbout(ref)
  .map((p) => `algoglyph: ${plateLink(family, p)}`);
