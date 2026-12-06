// The body map: which of the pose model's landmarks each analyser actually reads. The joints are
// derived from the analysers' source (every `LM.<name>` they use, directly or through the
// helpers of src/analysis/body.ts), the poses are the demo athlete's, and D3 (scales, line and
// arc generators, run in Node without a DOM) draws them. Byte-stable: every number goes
// through r().
import * as d3 from 'd3';
import { BRAND, esc, r } from './svg.mjs';

const fnSegments = (text) => {
  const out = {};
  const parts = text.split(/(?=^export function )/m);
  for (const p of parts) {
    const m = /^export function (\w+)/.exec(p);
    if (m) out[m[1]] = p;
  }
  return out;
};

const lmRefs = (text) => new Set([...text.matchAll(/\bLM\.(\w+)/g)].map((m) => m[1]));

/** Landmark names each exported helper of body.ts reads, following calls between helpers. */
export function helperJoints(bodyText) {
  const segs = fnSegments(bodyText);
  const reads = Object.fromEntries(Object.entries(segs).map(([k, v]) => [k, lmRefs(v)]));
  let changed = true;
  while (changed) {
    changed = false;
    for (const [k, v] of Object.entries(segs)) {
      for (const h of Object.keys(segs)) {
        if (h === k || !new RegExp(`\\b${h}\\(`).test(v)) continue;
        for (const j of reads[h]) {
          if (!reads[k].has(j)) {
            reads[k].add(j);
            changed = true;
          }
        }
      }
    }
  }
  return reads;
}

/** Landmark names an analyser's source reads, directly or through body.ts helpers it calls. */
export function jointsRead(text, helpers) {
  const out = lmRefs(text);
  for (const [h, joints] of Object.entries(helpers)) {
    if (new RegExp(`\\b${h}\\(`).test(text)) for (const j of joints) out.add(j);
  }
  return [...out].sort();
}

/** 'lShoulder' -> 'left shoulder'. */
export const jointLabel = (k) =>
  k.replace(/^l([A-Z])/, 'left $1').replace(/^r([A-Z])/, 'right $1').toLowerCase();

/**
 * The SVG. `panels`: [{title, file, frame (image points), read: [index], readNames: [name]}];
 * `bones`: pairs of indices; `tracked`: how many landmarks the figure draws.
 */
export function bodyMapSvg({ panels, bones, width = 1200, height = 500 }) {
  const pad = 28;
  const pw = (width - pad * 2) / panels.length;
  const drawn = [...new Set(bones.flat())].sort((a, b) => a - b);
  const line = d3.line();
  const arc = d3.arc();
  const body = panels.map((p, i) => {
    const x0 = pad + i * pw;
    const xs = drawn.map((k) => p.frame[k].x);
    const ys = drawn.map((k) => p.frame[k].y);
    const [ex0, ex1] = d3.extent(xs);
    const [ey0, ey1] = d3.extent(ys);
    const span = Math.max(ex1 - ex0, ey1 - ey0);
    const cx = x0 + pw / 2;
    const cy = 200;
    const s = d3.scaleLinear().domain([0, span]).range([0, 210]);
    const mx = (ex0 + ex1) / 2;
    const my = (ey0 + ey1) / 2;
    const at = (k) => [cx + s(p.frame[k].x - mx), cy + s(p.frame[k].y - my)];
    const read = new Set(p.read);
    const share = drawn.filter((k) => read.has(k)).length / drawn.length;
    const ring = (start, end, colour, opacity) => `<path d="${roundPath(arc({
      innerRadius: 150, outerRadius: 158, startAngle: start, endAngle: end, cornerRadius: 4,
    }))}" transform="translate(${r(cx)},${r(cy)})" fill="${colour}" fill-opacity="${opacity}"/>`;
    const boneSvg = bones.map(([a, b]) => {
      const lit = read.has(a) && read.has(b);
      return `<path d="${roundPath(line([at(a), at(b)]))}" `
        + `stroke="${lit ? BRAND.lime : BRAND.muted}" `
        + `stroke-opacity="${lit ? 1 : 0.35}" stroke-width="${lit ? 4 : 2.5}" `
        + `stroke-linecap="round"${lit ? ' filter="url(#bm-glow)"' : ''}/>`;
    });
    const joints = drawn.map((k) => {
      const [x, y] = at(k);
      const lit = read.has(k);
      return `<circle cx="${r(x)}" cy="${r(y)}" r="${lit ? 6 : 4}" `
        + `fill="${lit ? BRAND.lime : BRAND.bg}" `
        + `stroke="${lit ? BRAND.bg : BRAND.muted}" stroke-width="2"/>`;
    });
    const names = p.readNames.map(jointLabel);
    const rows = [];
    for (let k = 0; k < names.length; k += 3) rows.push(names.slice(k, k + 3).join(' · '));
    const list = rows.map((t, k) => `<text x="${r(cx)}" y="${404 + k * 18}" text-anchor="middle" `
      + `font-family="${BRAND.mono}" font-size="12" fill="${BRAND.muted}">${esc(t)}</text>`);
    return [
      ring(0, 2 * Math.PI, BRAND.border, 1),
      ring(0, 2 * Math.PI * share, BRAND.lime, 0.9),
      ...boneSvg,
      ...joints,
      `<text x="${r(cx)}" y="${36}" text-anchor="middle" font-family="${BRAND.font}" `
        + `font-size="18" font-weight="700" fill="${BRAND.ink}">${esc(p.title)}</text>`,
      `<text x="${r(cx)}" y="${380}" text-anchor="middle" font-family="${BRAND.font}" `
        + `font-size="13" fill="${BRAND.ink}">reads `
        + `${p.read.filter((k) => drawn.includes(k)).length}`
        + ` of ${drawn.length} tracked joints · ${esc(p.file)}</text>`,
      ...list,
    ].join('\n');
  });
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" `
      + `viewBox="0 0 ${width} ${height}" role="img" `
      + 'aria-label="Which landmarks each analyser reads">',
    '<defs><filter id="bm-glow" x="-30%" y="-30%" width="160%" height="160%">'
      + '<feGaussianBlur stdDeviation="3" result="b"/><feMerge><feMergeNode in="b"/>'
      + '<feMergeNode in="SourceGraphic"/></feMerge></filter></defs>',
    `<rect width="${width}" height="${height}" rx="18" fill="${BRAND.bg}"/>`,
    ...body,
    '</svg>',
  ].join('\n');
}

/** Rounds every number in a D3 path string. */
export const roundPath = (d) => d.replace(/-?\d*\.?\d+(e-?\d+)?/g, (m) => String(r(Number(m), 1)));
