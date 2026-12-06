// The README banner: the wordmark, the story in one line, and the demo athlete caught in three
// exercises, drawn from its real landmarks.
import { figure, glowFilter } from './skeleton.mjs';
import { BRAND, esc } from './svg.mjs';

/**
 * `panels` is [{label, frames}] (frames: a short trail, the last one is the pose shown).
 * `facts` are short mono captions under the tagline.
 */
export function bannerSvg({ panels, bones, facts, width = 1280, height = 420 }) {
  const left = 64;
  const figW = 200;
  const gap = 24;
  const x0 = width - left - panels.length * figW - (panels.length - 1) * gap;
  const figs = panels.map((p, i) => {
    const box = { x: x0 + i * (figW + gap), y: 70, w: figW, h: 250 };
    const card = `<rect x="${box.x - 8}" y="${box.y - 14}" width="${figW + 16}" `
      + `height="${box.h + 58}" `
      + `rx="16" fill="${BRAND.surface}" stroke="${BRAND.border}"/>`;
    return card + figure(p.frames, bones, box, { label: p.label });
  });
  const caption = facts.map((f, i) =>
    `<text x="${left}" y="${318 + i * 24}" font-family="${BRAND.mono}" font-size="14" `
    + `fill="${BRAND.muted}">${esc(f)}</text>`);
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" `
      + `viewBox="0 0 ${width} ${height}" role="img" `
      + 'aria-label="Prismatic BoxER: an emergency room for your technique">',
    `<defs>${glowFilter('glow', 5)}`,
    '<radialGradient id="halo" cx="78%" cy="40%" r="60%">'
      + `<stop offset="0" stop-color="${BRAND.lime}" stop-opacity="0.16"/>`
      + `<stop offset="1" stop-color="${BRAND.lime}" stop-opacity="0"/></radialGradient>`,
    '<pattern id="grid" width="24" height="24" patternUnits="userSpaceOnUse">'
      + `<path d="M24 0H0V24" fill="none" stroke="${BRAND.ink}" stroke-opacity="0.04"/></pattern>`,
    '</defs>',
    `<rect width="${width}" height="${height}" rx="24" fill="${BRAND.bg}"/>`,
    `<rect width="${width}" height="${height}" rx="24" fill="url(#grid)"/>`,
    `<rect width="${width}" height="${height}" rx="24" fill="url(#halo)"/>`,
    `<path d="M${left} 96h36" stroke="${BRAND.lime}" stroke-width="3"/>`,
    `<text x="${left + 48}" y="101" font-family="${BRAND.mono}" font-size="14" `
      + `letter-spacing="3" fill="${BRAND.lime}">POHOTOVOST PRO TVOU TECHNIKU</text>`,
    `<text x="${left}" y="170" font-family="${BRAND.font}" font-size="64" font-weight="800" `
      + `letter-spacing="-1.5" fill="${BRAND.ink}">Prismatic</text>`,
    `<text x="${left}" y="236" font-family="${BRAND.font}" font-size="64" font-weight="800" `
      + `letter-spacing="-1.5" fill="${BRAND.ink}">Box<tspan fill="${BRAND.lime}" `
      + 'font-style="italic">ER</tspan></text>',
    `<text x="${left}" y="278" font-family="${BRAND.font}" font-size="22" `
      + `fill="${BRAND.ink}" fill-opacity="0.86">An emergency room for your technique.</text>`,
    ...caption,
    ...figs,
    '</svg>',
  ].join('\n');
}
