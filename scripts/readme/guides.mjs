// The figures of the in-app guides (public/guides/*.svg) and the source lines of the constants
// the guides quote (src/guides/sources.json). Every figure is the synthetic athlete of
// src/demo/synth.ts: its poses run through the app's own framing judgement (src/vision/framing.ts)
// and are drawn as skeletons; nothing is drawn by hand. The guide catalogue says which motion,
// which view and which fault; a catalogue that does not match the code stops the build.
import { figure, glowFilter, project } from './skeleton.mjs';
import { BRAND, esc, r } from './svg.mjs';

export const GUIDE_DIR = 'public/guides';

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

/** The units a constant's comment may name in brackets, "(ms)", "(shoulder widths, ...)". */
const UNIT = 'degrees|radians|rad/s|ms|m/s|m|shoulder widths|heights of the neck|share|frames';
/** What a comment without a bracketed unit measures, by its words; the first that matches. */
const UNIT_WORDS = [
  [/multiple of shoulder width/, 'shoulder widths'],
  [/\bshare of\b|confidence|\b0\.\.1\b/i, 'share'],
  [/\bangle\b|\btilt\b/i, 'degrees'],
  [/per second/, 'fps'],
  [/^Frames /, 'frames'],
  [/\bsessions\b/, 'sessions'],
];

/**
 * A constant's unit: the one its own line ends with (`// ms`), else the one its comment names.
 * A comment shared by constants of different units cannot say which is whose, and a guess puts
 * "110 m" on an elbow's page, so that stops the build until each line names its own.
 */
export function unitAt(name, line, doc) {
  const own = /;\s*\/\/ (.+?)\s*$/.exec(line)?.[1];
  if (own) return own;
  const named = [...new Set([...doc.matchAll(new RegExp(`\\((${UNIT})(?![\\w/])`, 'g'))]
    .map((m) => m[1]))];
  if (named.length > 1) {
    throw new Error(`${name}: its comment names ${named.join(' and ')}; end its line with its own `
      + 'unit (`// ms`)');
  }
  const unit = named[0] ?? UNIT_WORDS.find(([re]) => re.test(doc))?.[1];
  if (!unit) throw new Error(`${name}: no unit; name it in its comment or end its line with one`);
  return unit;
}

/**
 * `export const NAME =` lines of the analysers and the framing, and the files of
 * content/thresholds/ (ADR 0012), as {NAME: {path, line, doc}}, a number with its unit.
 */
export function constantSources(files, thresholds = []) {
  const out = {};
  for (const t of thresholds) {
    out[t.name] = { path: t.path, line: t.line, doc: t.doc,
      unit: t.unit === 'deg' ? 'degrees' : t.unit };
  }
  const scope = (p) => p.startsWith('src/analysis/') || p === 'src/vision/framing.ts';
  for (const f of files.filter((x) => scope(x.path))) {
    const lines = f.text.split('\n');
    lines.forEach((line, i) => {
      const m = /^export const ([A-Z][A-Z_]+) = (-?[\d.]+;)?/.exec(line);
      if (!m) return;
      const doc = docAbove(lines, i);
      out[m[1]] = { path: f.path, line: i + 1, doc,
        ...(m[2] ? { unit: unitAt(m[1], line, doc) } : {}) };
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
