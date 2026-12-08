// docs/glossary.md and its figures, from the app's own glossary (src/analysis/glossary.ts) and
// its own drawing of the synthetic athlete (src/ui/figure.ts). GitHub shows an SVG as an image,
// which has no text colour to inherit, so the figure's ink is a grey that reads on both themes.
const INK = '#6b7280';

/** {docs/img/technique-<id>.svg: svg} for every entry with a figure. */
export function techniqueFigures(glossary, figure, dir) {
  return Object.fromEntries(glossary.GLOSSARY.filter((e) => e.figure).map((e) => [
    `${dir}/technique-${e.id}.svg`,
    `${figure.figureSvg(e.figure, { title: e.name }).replaceAll('currentColor', INK)}\n`,
  ]));
}

/** Every entry, by group: anchor, names, explanation, signal, limits, figure and links;
 *  `plates(id)` gives the entry's algoglyph links (scripts/readme/plates.mjs). */
export function glossaryRegion({ glossary }, constants, plates = () => []) {
  const at = new Map(constants.map((c) => [c.name, c]));
  const entry = (e) => [
    `### <a id="${e.id}"></a>${e.name}${e.en ? ` (${e.en})` : ''}`,
    e.figure ? `![${e.name}](img/technique-${e.id}.svg)` : '',
    e.text,
    e.signal ? `**Jak se pozná:** ${e.signal}` : '',
    e.limits ? `**Co nerozliší${e.reliability === 'experimental' ? ' (experimentální)' : ''}:** `
      + e.limits : '',
    [
      e.constants.map((n) => {
        const c = at.get(n);
        if (!c) throw new Error(`glossary: ${e.id} names ${n}, which no threshold file exports`);
        return `[\`${n}\` = ${c.value}](../${c.path}#L${c.line})`;
      }).join(', '),
      `[\`${e.source}\`](../${e.source})`,
      ...new Set(e.docs.map((d) => `[${d.split('#')[1]}](${d.replace('docs/', '')})`)),
      ...e.related.map((id) => `[${glossary.entryById(id).name}](#${id})`),
      ...plates(e.id),
    ].filter(Boolean).join(' · '),
  ].filter(Boolean).join('\n\n');
  return Object.entries(glossary.GROUP_NAME).map(([g, name]) => [
    `## ${name}`,
    ...glossary.GLOSSARY.filter((e) => e.group === g).map(entry),
  ].join('\n\n')).join('\n\n');
}
