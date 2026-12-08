// The preview image of a share page (scripts/share/pages.mjs), 1200 x 630 like the site's own
// card (public/og/og.svg): the dark brand surface, the kicker in lime, the page's name, its
// sentence and one fact on the left; on the right the page's own figure of the synthetic
// athlete, drawn by the app's own figureSvg (src/ui/figure.ts), or three for an index. Text is
// laid out here (an SVG does not wrap), so every size is chosen to stay readable when the card
// is shown small. Deterministic: the same page gives the same bytes.
import { text, wrap } from '../readme/figures.mjs';
import { glowFilter } from '../readme/skeleton.mjs';
import { BRAND, esc, r } from '../readme/svg.mjs';
import { clip } from './pages.mjs';

export const WIDTH = 1200;
export const HEIGHT = 630;
const LEFT = 64;
const FOOT = 64;
/** Average advance of a character, in ems: Inter or its fallbacks, bold and regular. */
const EM_BOLD = 0.56;
const EM = 0.5;
const EM_MONO = 0.6;

/** Lines of `s` in a column `width` wide at `size`, at most `max`, the last one clipped. */
export function lines(s, width, size, max, em = EM) {
  const per = Math.max(8, Math.floor(width / (size * em)));
  const all = wrap(s, per);
  if (all.length <= max) return all;
  const kept = all.slice(0, max);
  kept[max - 1] = clip(`${kept[max - 1]} ${all[max]}`, per);
  if (!kept[max - 1].endsWith('…')) kept[max - 1] += '…';
  return kept;
}

/** Ems per character of a bold title: capitals (a constant's name) run wider than lower case. */
export const emOf = (s) =>
  EM_BOLD + 0.14 * ((s.match(/[A-Z_]/g) ?? []).length / (s.length || 1));

/** The title's size: the largest at which it takes two lines of the column at most and its
 *  longest word fits one. */
export function titleSize(s, width) {
  const longest = Math.max(...s.split(/\s+/).map((w) => w.length));
  for (const size of [72, 62, 52, 44, 38, 32]) {
    const per = Math.floor(width / (size * emOf(s)));
    if (longest <= per && wrap(s, per).length <= 2) return size;
  }
  return 32;
}

/** One figure in a panel: the app's drawing, the pose in lime, its label under it. */
function panel(f, box, figureSvg) {
  const pad = 12;
  const fig = figureSvg(f.spec, { width: box.w - 2 * pad, height: box.h - 2 * pad - 40,
    marks: f.marks })
    .replace('<svg ', `<svg x="${box.x + pad}" y="${box.y + pad}" color="${BRAND.lime}" `);
  return `<rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" rx="18" `
    + `fill="${BRAND.surface}" stroke="${BRAND.border}"/>`
    + fig
    + text(box.x + box.w / 2, box.y + box.h - 22, clip(f.label.toUpperCase(),
      Math.floor((box.w - 16) / (13 * EM_MONO))), { size: 13, mono: true, anchor: 'middle',
      spacing: 1, fill: BRAND.muted });
}

/**
 * The card of a page. `figureSvg` is src/ui/figure.ts's; `site` the site's address, shown in
 * the footer without its scheme.
 */
export function shareCardSvg(page, { figureSvg, site }) {
  const many = page.figures.length > 1;
  const panelW = many ? 150 : 364;
  const gap = 16;
  const x0 = WIDTH - 64 - page.figures.length * panelW - (page.figures.length - 1) * gap;
  const col = x0 - LEFT - 40;
  const out = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" `
      + `viewBox="0 0 ${WIDTH} ${HEIGHT}" role="img" aria-label="${esc(page.alt)}">`,
    `<title>${esc(page.alt)}</title>`,
    `<defs>${glowFilter('glow', 4)}`
      + '<pattern id="grid" width="24" height="24" patternUnits="userSpaceOnUse">'
      + `<path d="M24 0H0V24" fill="none" stroke="${BRAND.ink}" stroke-opacity="0.04"/></pattern>`
      + `<radialGradient id="halo" cx="80%" cy="42%" r="55%"><stop offset="0" `
      + `stop-color="${BRAND.lime}" stop-opacity="0.14"/><stop offset="1" `
      + `stop-color="${BRAND.lime}" stop-opacity="0"/></radialGradient></defs>`,
    '<style>.fig-pose{filter:url(#glow)}</style>',
    `<rect width="${WIDTH}" height="${HEIGHT}" fill="${BRAND.bg}"/>`,
    `<rect width="${WIDTH}" height="${HEIGHT}" fill="url(#grid)"/>`,
    `<rect width="${WIDTH}" height="${HEIGHT}" fill="url(#halo)"/>`,
  ];
  let y = 100;
  out.push(`<path d="M${LEFT} ${y - 6}h36" stroke="${BRAND.lime}" stroke-width="3"/>`);
  out.push(text(LEFT + 50, y, clip(page.kicker.toUpperCase(), Math.floor((col - 50) / 10.5)),
    { size: 17, mono: true, spacing: 2, fill: BRAND.lime }));
  const size = titleSize(page.title, col);
  y += 22;
  for (const l of lines(page.title, col, size, 2, emOf(page.title))) {
    y += size * 1.05;
    out.push(text(LEFT, y, l, { size, weight: 800, spacing: -1 }));
  }
  if (page.en) {
    y += 40;
    out.push(text(LEFT, y, clip(page.en, Math.floor(col / (24 * EM))), { size: 24,
      italic: true, fill: BRAND.muted }));
  }
  y += 12;
  for (const l of lines(page.summary, col, 25, page.en ? 2 : 3)) {
    y += 34;
    out.push(text(LEFT, y, l, { size: 25, opacity: 0.92 }));
  }
  if (page.fact) {
    const fact = clip(page.fact, Math.floor((col - 32) / (16 * EM_MONO)));
    const w = Math.min(col, fact.length * 16 * EM_MONO + 32);
    const fy = HEIGHT - FOOT - 74;
    out.push(`<rect x="${LEFT}" y="${fy}" width="${r(w)}" height="42" rx="21" `
      + `fill="${BRAND.surface}" stroke="${BRAND.limeDim}"/>`);
    out.push(text(LEFT + 16, fy + 27, fact, { size: 16, mono: true }));
  }
  page.figures.forEach((f, i) => {
    out.push(panel(f, { x: x0 + i * (panelW + gap), y: 56, w: panelW, h: HEIGHT - FOOT - 80 },
      figureSvg));
  });
  out.push(`<rect x="0" y="${HEIGHT - FOOT}" width="${WIDTH}" height="${FOOT}" `
    + `fill="${BRAND.surface}"/>`);
  out.push(`<path d="M0 ${HEIGHT - FOOT}H${WIDTH}" stroke="${BRAND.lime}" stroke-opacity="0.5"/>`);
  out.push(`<text x="${LEFT}" y="${HEIGHT - 22}" font-family="${BRAND.font}" font-size="26" `
    + `font-weight="800" letter-spacing="-0.5" fill="${BRAND.ink}">Prismatic Box<tspan `
    + `fill="${BRAND.lime}" font-style="italic">ER</tspan></text>`);
  out.push(text(WIDTH - 64, HEIGHT - 24, site.replace(/^https:\/\//, '').replace(/\/$/, ''),
    { size: 17, mono: true, anchor: 'end', fill: BRAND.muted }));
  out.push('</svg>');
  return `${out.join('\n')}\n`;
}
