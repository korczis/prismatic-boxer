// The figures of the in-app guides (public/guides/*.svg) and the source lines of the constants
// the guides quote (src/guides/sources.json). Every figure is the synthetic athlete of
// src/demo/synth.ts: its poses run through the app's own framing judgement (src/vision/framing.ts)
// and are drawn as skeletons; nothing is drawn by hand. The guide catalogue says which motion,
// which view and which fault; a catalogue that does not match the code stops the build.
import { figure, glowFilter, project } from './skeleton.mjs';
import { BRAND, esc, r } from './svg.mjs';

export const GUIDE_DIR = 'public/guides';

/** `export const NAME =` lines of the analysers and the framing, as {NAME: {path, line}}. */
/**
 * The comment that explains the constant on line `i`: the block or line comments right above it,
 * or above the run of constants it opens with (`EXTENSION_MIN` explains `EXTENSION_FULL` too).
 */
export function docAbove(lines, i) {
  let k = i - 1;
  while (k >= 0 && /^export const [A-Z][A-Z_]+ = /.test(lines[k])) k--;
  const out = [];
  if (k >= 0 && /\*\/\s*$/.test(lines[k])) {
    while (k >= 0) {
      out.unshift(lines[k]);
      if (/^\s*\/\*\*?/.test(lines[k])) break;
      k--;
    }
  } else {
    while (k >= 0 && /^\s*\/\//.test(lines[k])) out.unshift(lines[k--]);
  }
  return out.join(' ').replace(/\/\*\*?|\*\/|^\s*\/\/|\s\/\/\s/g, ' ')
    .replace(/\s\*\s/g, ' ').replace(/\s+/g, ' ').trim();
}

export function constantSources(files) {
  const out = {};
  const scope = (p) => p.startsWith('src/analysis/') || p === 'src/vision/framing.ts';
  for (const f of files.filter((x) => scope(x.path))) {
    const lines = f.text.split('\n');
    lines.forEach((line, i) => {
      const m = /^export const ([A-Z][A-Z_]+) = /.exec(line);
      if (m) out[m[1]] = { path: f.path, line: i + 1, doc: docAbove(lines, i) };
    });
  }
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
}

const svg = (w, h, title, body) => [
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" role="img" `
    + `aria-label="${esc(title)}">`,
  `<title>${esc(title)}</title>`,
  `<defs>${glowFilter()}</defs>`,
  `<rect width="${w}" height="${h}" rx="12" fill="${BRAND.bg}"/>`,
  body,
  '</svg>',
  '',
].join('\n');

/** A motion over one cycle, looked at from the guide's view, as a fading trail. */
export function formSvg(m, motion, view, title, cycleMs = 1000, bones = m.types.BONES) {
  const frames = [];
  for (let t = 0; t <= cycleMs; t += cycleMs / 12) {
    frames.push(project(m.synth.pose(motion, t), ...view));
  }
  return svg(480, 360, title, figure(frames, bones, { x: 20, y: 20, w: 440, h: 320 }));
}

/**
 * What the camera sees: the athlete in a 4:3 picture `zoom` times closer than the demo frames
 * it, with the arm reach and the advice the app's framing gives for that picture.
 */
export function cameraSvg(m, shot) {
  const frame = m.guides.shotFrame(shot);
  const { image } = frame;
  const judged = m.guides.shotFraming(shot);
  const box = { x: 40, y: 30, w: 400, h: 300 };
  const X = (x) => box.x + x * box.w;
  const Y = (y) => box.y + y * box.h;
  const clip = `<clipPath id="pic"><rect x="${box.x}" y="${box.y}" width="${box.w}" `
    + `height="${box.h}"/></clipPath>`;
  const reach = judged.reach.map((c) => {
    const colour = c.overflow > m.framing.REACH_SLACK ? '#f05252' : '#31c48d';
    return `<ellipse cx="${r(X(c.cx))}" cy="${r(Y(c.cy))}" rx="${r(c.rx * box.w)}" `
      + `ry="${r(c.ry * box.h)}" fill="none" stroke="${colour}" stroke-width="2" `
      + 'stroke-dasharray="6 6"/>';
  }).join('\n');
  const seen = (i) => (image[i].visibility ?? 1) >= m.framing.SEEN_VISIBILITY;
  const bones = m.types.BONES.filter(([a, b]) => seen(a) && seen(b)).map(([a, b]) =>
    `M${r(X(image[a].x))} ${r(Y(image[a].y))}L${r(X(image[b].x))} ${r(Y(image[b].y))}`).join('');
  const joints = [...new Set(m.types.BONES.flat())].filter(seen).map((i) =>
    `<circle cx="${r(X(image[i].x))}" cy="${r(Y(image[i].y))}" r="4" fill="${BRAND.bg}" `
    + `stroke="${BRAND.lime}" stroke-width="2"/>`).join('\n');
  // At a desk the table edge crosses the bottom of the picture.
  const desk = shot.desk
    ? `<rect x="${box.x}" y="${box.y + box.h * 0.86}" width="${box.w}" height="${box.h * 0.14}" `
      + `fill="${BRAND.border}"/>`
    : '';
  return svg(480, 360, `${shot.title} (${judged.advice})`, [
    `<defs>${clip}</defs>`,
    `<rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" fill="${BRAND.surface}" `
      + `stroke="${BRAND.border}" stroke-width="2"/>`,
    `<g clip-path="url(#pic)">`,
    `<path d="${bones}" fill="none" stroke="${BRAND.lime}" stroke-width="4" `
      + 'stroke-linecap="round" filter="url(#glow)"/>',
    joints,
    reach,
    desk,
    '</g>',
  ].join('\n'));
}

/**
 * Every guide figure, as {path: svg}; throws when the catalogue does not match the code. The
 * catalogue reads the committed sources.json, which this run is about to rewrite: a constant
 * found in the fresh `sources` is not missing, or a new threshold could never be generated.
 */
export function guideFigures(m, sources = {}) {
  const errors = m.guides.validateGuides()
    .filter((e) => !(e.endsWith(': no source line') && sources[e.split(':')[0]]));
  if (errors.length) throw new Error(`guides: ${errors.join('; ')}`);
  const out = {};
  for (const ex of m.types.EXERCISES) {
    const g = m.guides.GUIDES[ex];
    out[`${GUIDE_DIR}/${ex}.svg`] = formSvg(m, g.motion, g.view,
      `${m.labels.EXERCISE_NAME[ex]}: správně`);
    for (const shot of g.shots) {
      out[`${GUIDE_DIR}/${ex}-${shot.name}.svg`] = cameraSvg(m, shot);
    }
  }
  for (const [fault, g] of Object.entries(m.guides.FAULT_GUIDES)) {
    if (!g.motion) continue;
    const ex = m.types.EXERCISES.find((e) => m.guides.faultsOf(e).includes(fault));
    out[`${GUIDE_DIR}/fault-${fault}.svg`] = formSvg(m, g.motion, m.guides.GUIDES[ex].view,
      `Chyba: ${m.labels.FAULT_TEXT[fault]}`);
  }
  return out;
}
