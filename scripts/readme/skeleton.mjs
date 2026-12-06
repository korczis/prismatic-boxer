// Skeletons drawn from real pose frames: the demo athlete's image landmarks, the same data the
// app's analysers read. Nothing here is clip art.
import { BRAND, esc, r } from './svg.mjs';

/**
 * The frame's world landmarks (metres, y down) seen by an orthographic camera turned `yaw`
 * degrees around the vertical axis and tilted `pitch` degrees, as a frame with image points.
 * A front-on camera hides arm circles (they turn towards the lens); a turned one shows them.
 */
export function project(frame, yaw = 0, pitch = 0) {
  const a = (yaw * Math.PI) / 180;
  const b = (pitch * Math.PI) / 180;
  const image = frame.world.map((p) => {
    const x = p.x * Math.cos(a) + p.z * Math.sin(a);
    const z = -p.x * Math.sin(a) + p.z * Math.cos(a);
    return { x, y: p.y * Math.cos(b) - z * Math.sin(b), z };
  });
  return { t: frame.t, image, world: frame.world };
}

/** Bounding box of the drawn joints of `frames`, in image coordinates. */
export function bounds(frames, bones) {
  const ids = [...new Set(bones.flat())];
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const f of frames) {
    for (const i of ids) {
      const p = f.image[i];
      x0 = Math.min(x0, p.x);
      y0 = Math.min(y0, p.y);
      x1 = Math.max(x1, p.x);
      y1 = Math.max(y1, p.y);
    }
  }
  return { x0, y0, x1, y1 };
}

/** Maps image coordinates of `frames` into the box {x, y, w, h}, keeping the aspect ratio. */
export function fitter(frames, bones, box, margin = 0.08) {
  const b = bounds(frames, bones);
  const s = Math.min(box.w / (b.x1 - b.x0), box.h / (b.y1 - b.y0)) * (1 - 2 * margin);
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  const mx = (b.x0 + b.x1) / 2;
  const my = (b.y0 + b.y1) / 2;
  return (p) => [cx + (p.x - mx) * s, cy + (p.y - my) * s];
}

/**
 * A skeleton figure: the trail frames faint, the last frame bright with a glow. `label` is drawn
 * under the figure.
 */
export function figure(frames, bones, box, opts = {}) {
  const { label = '', colour = BRAND.lime, glow = 'glow' } = opts;
  const fit = fitter(frames, bones, box);
  const last = frames.length - 1;
  const strokes = frames.map((f, k) => {
    const alpha = k === last ? 1 : 0.08 + (0.32 * k) / Math.max(1, last);
    const width = k === last ? 4 : 2;
    const d = bones.map(([a, b]) => {
      const [x1, y1] = fit(f.image[a]);
      const [x2, y2] = fit(f.image[b]);
      return `M${r(x1)} ${r(y1)}L${r(x2)} ${r(y2)}`;
    }).join('');
    const filter = k === last ? ` filter="url(#${glow})"` : '';
    return `<path d="${d}" fill="none" stroke="${colour}" stroke-opacity="${r(alpha, 2)}" `
      + `stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"${filter}/>`;
  });
  const joints = [...new Set(bones.flat())].map((i) => {
    const [x, y] = fit(frames[last].image[i]);
    return `<circle cx="${r(x)}" cy="${r(y)}" r="3.6" fill="${BRAND.bg}" stroke="${colour}" `
      + 'stroke-width="2"/>';
  });
  const text = label
    ? `<text x="${r(box.x + box.w / 2)}" y="${r(box.y + box.h + 22)}" text-anchor="middle" `
      + `font-family="${BRAND.mono}" font-size="13" letter-spacing="2" fill="${BRAND.muted}">`
      + `${esc(label)}</text>`
    : '';
  return [...strokes, ...joints, text].join('\n');
}

/** A glow filter definition for figure(). */
export const glowFilter = (id = 'glow', blur = 4) =>
  `<filter id="${id}" x="-20%" y="-20%" width="140%" height="140%">`
  + `<feGaussianBlur stdDeviation="${blur}" result="b"/>`
  + '<feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>';
