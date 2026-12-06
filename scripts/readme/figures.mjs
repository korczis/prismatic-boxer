// The illustrated figures of the README and the landing page, each drawn from the demo athlete,
// the kernel's TypeScript twin, the routine engine or src/landing/family.ts. Nothing here is
// clip art: a pose is synth.pose() at a stated time, an angle is the kernel's, a speed is a
// finite difference of two frames. Each figure takes its words as `L`, so the README gets the
// English copy (public/fig/<name>.svg) and the Czech landing its own (<name>.cs.svg).
import { figure, fitter, glowFilter, project } from './skeleton.mjs';
import { BRAND, esc, pathOf, r } from './svg.mjs';

const CYAN = BRAND.series[0];
const ORANGE = BRAND.series[1];
const GREEN = BRAND.series[2];

/** The opening tags, the background and the shared definitions of every figure. */
export function canvas(width, height, label, rx = 20) {
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" `
      + `viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(label)}">`,
    `<title>${esc(label)}</title>`,
    `<defs>${glowFilter('glow', 4)}`,
    '<pattern id="grid" width="24" height="24" patternUnits="userSpaceOnUse">'
      + `<path d="M24 0H0V24" fill="none" stroke="${BRAND.ink}" stroke-opacity="0.04"/>`
      + '</pattern>',
    '<pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" '
      + 'patternTransform="rotate(45)">'
      + `<path d="M0 0V6" stroke="${BRAND.muted}" stroke-opacity="0.5" stroke-width="2"/></pattern>`,
    `<marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" `
      + `orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="${BRAND.lime}"/></marker>`,
    '</defs>',
    `<rect width="${width}" height="${height}" rx="${rx}" fill="${BRAND.bg}"/>`,
    `<rect width="${width}" height="${height}" rx="${rx}" fill="url(#grid)"/>`,
  ];
}

/** A line of text; `o` carries size, colour, weight, anchor, family, spacing. */
export function text(x, y, s, o = {}) {
  const { size = 14, fill = BRAND.ink, weight = 400, anchor = 'start', mono = false,
    spacing = 0, opacity = 1, italic = false } = o;
  return `<text x="${r(x)}" y="${r(y)}" font-family="${mono ? BRAND.mono : BRAND.font}" `
    + `font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}"`
    + (spacing ? ` letter-spacing="${spacing}"` : '')
    + (opacity !== 1 ? ` fill-opacity="${opacity}"` : '')
    + (italic ? ' font-style="italic"' : '')
    + `>${esc(s)}</text>`;
}

/** Splits `s` into lines of at most `n` characters, at spaces. */
export function wrap(s, n) {
  const out = [];
  let line = '';
  for (const w of s.split(/\s+/)) {
    if (line && (line + ' ' + w).length > n) {
      out.push(line);
      line = w;
    } else {
      line = line ? `${line} ${w}` : w;
    }
  }
  if (line) out.push(line);
  return out;
}

const card = (x, y, w, h, o = {}) => `<rect x="${r(x)}" y="${r(y)}" width="${r(w)}" `
  + `height="${r(h)}" rx="${o.rx ?? 14}" fill="${o.fill ?? BRAND.surface}" `
  + `stroke="${o.stroke ?? BRAND.border}"${o.dash ? ' stroke-dasharray="6 5"' : ''}/>`;

/** A small chip of mono text with a border; returns {svg, w}. */
function chip(x, y, s, o = {}) {
  const w = s.length * 7.8 + 24;
  return {
    w,
    svg: card(x, y, w, 30, { rx: 15, fill: o.fill ?? BRAND.surface, stroke: o.stroke })
      + text(x + w / 2, y + 20, s, { size: 13, mono: true, anchor: 'middle',
        fill: o.color ?? BRAND.ink }),
  };
}

/** Maps a series of [x, y] into a box, with optional fixed domains. */
export function scaler(points, box, dom = {}) {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const [x0, x1] = dom.x ?? [Math.min(...xs), Math.max(...xs)];
  const [y0, y1] = dom.y ?? [Math.min(...ys), Math.max(...ys)];
  const sx = (v) => box.x + ((v - x0) / (x1 - x0 || 1)) * box.w;
  const sy = (v) => box.y + box.h - ((v - y0) / (y1 - y0 || 1)) * box.h;
  return (p) => [sx(p[0]), sy(p[1])];
}

const line = (pts, colour, width = 2.5, extra = '') => `<path d="${pathOf(pts)}" fill="none" `
  + `stroke="${colour}" stroke-width="${width}" stroke-linecap="round" `
  + `stroke-linejoin="round"${extra}/>`;

/**
 * The README banner (1280 x 480) and the social card (1200 x 630): the wordmark, the story in
 * a line or two, derived facts, the demo athlete caught in three exercises and, on the banner,
 * the pipeline a frame travels.
 */
export function cardSvg({ width, height, panels, bones, kicker, tagline, sub, facts, strip, url,
  label }) {
  const left = 64;
  const tall = height > 520;
  const figW = 160;
  const gap = tall ? 18 : 16;
  const top = tall ? 96 : 56;
  const figH = tall ? 380 : 250;
  const x0 = width - (tall ? 48 : left) - panels.length * figW - (panels.length - 1) * gap;
  const figs = panels.map((p, i) => {
    const box = { x: x0 + i * (figW + gap), y: top + 14, w: figW, h: figH };
    return card(box.x - 8, box.y - 14, figW + 16, box.h + 58, { rx: 16 })
      + figure(p.frames, bones, box, { label: p.label });
  });
  const big = tall ? 80 : 64;
  const y = tall ? { kicker: 120, a: 214, b: 296, tag: 352 } : { kicker: 96, a: 170, b: 236,
    tag: 278 };
  const tagLines = wrap(tagline, tall ? 38 : 60);
  let cursor = y.tag;
  const tagSvg = tagLines.map((l) => {
    const s = text(left, cursor, l, { size: tall ? 28 : 22, opacity: 0.9 });
    cursor += tall ? 36 : 28;
    return s;
  });
  const subSvg = sub ? text(left, cursor, sub, { size: tall ? 18 : 16, fill: BRAND.muted }) : '';
  if (sub) cursor += tall ? 40 : 34;
  const factSvg = facts.map((f, i) => text(left, cursor + 4 + i * 24, f, { size: 14, mono: true,
    fill: BRAND.muted }));
  let stripSvg = '';
  if (strip) {
    let x = left;
    const sy = height - 70;
    stripSvg = strip.map((s, i) => {
      const c = chip(x, sy, s, { stroke: i === 2 ? BRAND.lime : BRAND.border,
        color: i === 2 ? BRAND.lime : BRAND.ink });
      const arrow = i < strip.length - 1
        ? `<path d="M${r(x + c.w + 4)} ${sy + 15}h14" stroke="${BRAND.limeDim}" stroke-width="2" `
          + 'marker-end="url(#arrow)"/>'
        : '';
      x += c.w + 26;
      return c.svg + arrow;
    }).join('');
  }
  const urlSvg = url
    ? `<rect x="0" y="${height - 56}" width="${width}" height="56" fill="${BRAND.surface}"/>`
      + `<path d="M0 ${height - 56}H${width}" stroke="${BRAND.lime}" stroke-opacity="0.5"/>`
      + text(left, height - 22, url, { size: 18, mono: true, fill: BRAND.lime })
    : '';
  return [
    ...canvas(width, height, label, tall ? 0 : 24),
    `<radialGradient id="halo" cx="78%" cy="40%" r="60%"><stop offset="0" `
      + `stop-color="${BRAND.lime}" stop-opacity="0.16"/><stop offset="1" `
      + `stop-color="${BRAND.lime}" stop-opacity="0"/></radialGradient>`,
    `<rect width="${width}" height="${height}" rx="${tall ? 0 : 24}" fill="url(#halo)"/>`,
    `<path d="M${left} ${y.kicker - 5}h36" stroke="${BRAND.lime}" stroke-width="3"/>`,
    text(left + 48, y.kicker, kicker, { size: 14, mono: true, spacing: 3, fill: BRAND.lime }),
    text(left, y.a, 'Prismatic', { size: big, weight: 800, spacing: -1.5 }),
    `<text x="${left}" y="${y.b}" font-family="${BRAND.font}" font-size="${big}" `
      + `font-weight="800" letter-spacing="-1.5" fill="${BRAND.ink}">Box<tspan `
      + `fill="${BRAND.lime}" font-style="italic">ER</tspan></text>`,
    ...tagSvg,
    subSvg,
    ...factSvg,
    ...figs,
    stripSvg,
    urlSvg,
    '</svg>',
  ].join('\n');
}

/**
 * How a frame becomes a count: six stations, each showing what it holds for the demo athlete.
 * `d` is {frame, bones, kern, analysers, sessions, totals, counts}; `L` the words.
 */
export function journeySvg(d, L) {
  const W = 1200;
  const H = 440;
  const colW = 182;
  const gap = 21.6;
  const out = canvas(W, H, L.label);
  out.push(text(24, 36, L.title, { size: 20, weight: 700 }));
  const cols = L.steps.map((s, i) => ({ ...s, x: 12 + i * (colW + gap) }));
  cols.forEach((c, i) => {
    out.push(card(c.x, 56, colW, 360));
    out.push(text(c.x + 14, 82, String(i + 1).padStart(2, '0'), { size: 13, mono: true,
      fill: BRAND.lime, spacing: 2 }));
    out.push(text(c.x + 14, 106, c.name, { size: 17, weight: 700 }));
    wrap(c.detail, 21).forEach((l, k) => out.push(text(c.x + 14, 360 + k * 18, l, { size: 12,
      mono: true, fill: BRAND.muted })));
    if (i < cols.length - 1) {
      out.push(`<path d="M${r(c.x + colW + 2)} 236h${r(gap - 6)}" stroke="${BRAND.lime}" `
        + 'stroke-width="2" marker-end="url(#arrow)"/>');
    }
  });
  const box = (i) => ({ x: cols[i].x + 14, y: 124, w: colW - 28, h: 210 });
  // 1. The camera's picture: the athlete as the camera sees it.
  const b0 = box(0);
  out.push(card(b0.x, b0.y, b0.w, b0.h, { rx: 8, fill: '#000', stroke: BRAND.border }));
  out.push(figure([d.frame], d.bones, b0));
  // 2. The landmarks: every one of them, as points.
  const b1 = box(1);
  const all = d.frame.image.map((_, k) => [k, k]).flat();
  const fit = fitter([d.frame], all.map((k) => [k, k]), b1);
  d.frame.image.forEach((p) => {
    const [x, y] = fit(p);
    out.push(`<circle cx="${r(x)}" cy="${r(y)}" r="3.2" fill="${BRAND.lime}"/>`);
  });
  // 3. The kernel: raw against smoothed reach.
  const b2 = box(2);
  const s2 = scaler([...d.kern.raw, ...d.kern.smooth], { ...b2, y: b2.y + 30, h: b2.h - 60 });
  out.push(line(d.kern.raw.map(s2), ORANGE, 1.2, ' stroke-opacity="0.8"'));
  out.push(line(d.kern.smooth.map(s2), BRAND.lime, 2.5));
  out.push(text(b2.x, b2.y + 12, L.raw, { size: 11, mono: true, fill: ORANGE }));
  out.push(text(b2.x + b2.w, b2.y + 12, L.smooth, { size: 11, mono: true, fill: BRAND.lime,
    anchor: 'end' }));
  // 4. The analysers: how many landmarks each reads.
  const b3 = box(3);
  const most = Math.max(...d.analysers.map((a) => a.n));
  d.analysers.forEach((a, k) => {
    const y = b3.y + 22 + k * 64;
    out.push(text(b3.x, y, a.name, { size: 13, weight: 600 }));
    out.push(`<rect x="${b3.x}" y="${y + 10}" width="${r((b3.w - 30) * (a.n / most))}" `
      + `height="14" rx="4" fill="${BRAND.series[k]}"/>`);
    out.push(text(b3.x + b3.w, y + 22, String(a.n), { size: 12, mono: true, anchor: 'end' }));
  });
  // 5. The coach: the sessions it opened over the demo programme.
  const b4 = box(4);
  d.sessions.forEach((s, k) => {
    const y = b4.y + 22 + k * 64;
    out.push(text(b4.x, y, s.name, { size: 13, weight: 600 }));
    out.push(text(b4.x, y + 24, `${s.count} · ${s.seconds} s`, { size: 13, mono: true,
      fill: BRAND.lime }));
  });
  // 6. The journal: one record of the control routine.
  const b5 = box(5);
  out.push(card(b5.x, b5.y, b5.w, b5.h, { rx: 8 }));
  d.totals.forEach(([k, v], j) => {
    out.push(text(b5.x + 12, b5.y + 30 + j * 44, k, { size: 11, mono: true, fill: BRAND.muted }));
    out.push(text(b5.x + 12, b5.y + 50 + j * 44, v, { size: 16, weight: 700 }));
  });
  out.push('</svg>');
  return out.join('\n');
}

/** Bones split by whether both ends are among `seen`; the rest are drawn as out of frame. */
function partialSkeleton(frame, bones, fit, seen) {
  return bones.map(([a, b]) => {
    const [x1, y1] = fit(frame.image[a]);
    const [x2, y2] = fit(frame.image[b]);
    const on = seen.has(a) && seen.has(b);
    return `<path d="M${r(x1)} ${r(y1)}L${r(x2)} ${r(y2)}" stroke="${on ? BRAND.lime : BRAND.muted}" `
      + `stroke-width="${on ? 4 : 2}" stroke-linecap="round"`
      + (on ? ' filter="url(#glow)"' : ' stroke-dasharray="4 6" stroke-opacity="0.6"') + '/>';
  }).join('');
}

/**
 * A camera at a desk: the same pose in full view and with everything below the hips out of
 * frame. `hidden` is the set of landmark indices a desk hides (hips and below).
 */
export function deskSvg({ frame, bones, hidden, shoulders }, L) {
  const W = 1200;
  const H = 440;
  const out = canvas(W, H, L.label);
  const boxes = [{ x: 40, y: 70, w: 540, h: 320 }, { x: 620, y: 70, w: 540, h: 320 }];
  const titles = [L.full, L.desk];
  boxes.forEach((b, i) => {
    out.push(card(b.x, b.y - 14, b.w, b.h + 28));
    out.push(text(b.x, 40, titles[i], { size: 17, weight: 700 }));
    const fit = fitter([frame], bones, b);
    const seen = new Set(bones.flat().filter((k) => i === 0 || !hidden.has(k)));
    out.push(partialSkeleton(frame, bones, fit, seen));
    if (i === 1) {
      const hipY = Math.min(...[...hidden].filter((k) => bones.flat().includes(k))
        .map((k) => fit(frame.image[k])[1]));
      const top = hipY - 18;
      out.push(`<rect x="${b.x}" y="${r(top)}" width="${b.w}" height="${r(b.y + b.h + 14 - top)}" `
        + `fill="${BRAND.surface}" fill-opacity="0.88"/>`);
      out.push(`<path d="M${b.x} ${r(top)}H${b.x + b.w}" stroke="${BRAND.ink}" stroke-width="3"/>`);
      out.push(text(b.x + b.w - 16, top + 28, L.table, { size: 13, mono: true, anchor: 'end',
        fill: BRAND.muted }));
      for (const k of shoulders) {
        const [x, y] = fit(frame.image[k]);
        out.push(`<circle cx="${r(x)}" cy="${r(y)}" r="13" fill="none" stroke="${CYAN}" `
          + 'stroke-width="2.5"/>');
      }
      const [sx, sy] = fit(frame.image[shoulders[0]]);
      out.push(`<path d="M${r(sx + 14)} ${r(sy - 8)}L${r(sx + 70)} ${r(sy - 46)}" stroke="${CYAN}" `
        + 'stroke-width="1.5"/>');
      out.push(text(sx + 76, sy - 50, L.presence, { size: 13, mono: true, fill: CYAN }));
    }
  });
  out.push('</svg>');
  return out.join('\n');
}

/** The shape a path makes in a plane: a circle when both spans are comparable, else a line. */
export function shapeOf(points) {
  const span = (k) => Math.max(...points.map((p) => p[k])) - Math.min(...points.map((p) => p[k]));
  const a = span(0);
  const b = span(1);
  return Math.min(a, b) / Math.max(a, b, 1e-9) < 0.15 ? 'line' : 'circle';
}

/**
 * Arm circles in both planes: the wrist's path around the shoulder over one turn, seen from the
 * side (depth against height) and from the front (width against height), for the demo's forward
 * circles and for the same path turned a quarter turn to face the camera (a windmill).
 * `path` is [{x, y, z}] relative to the shoulder, metres, y down.
 */
export function planesSvg({ path }, L) {
  const W = 1200;
  const H = 480;
  const out = canvas(W, H, L.label);
  const windmill = path.map((p) => ({ x: p.z, y: p.y, z: -p.x }));
  const rows = [{ name: L.forward, pts: path }, { name: L.windmill, pts: windmill }];
  const colsDef = [
    { name: L.side, pick: (p) => [p.z, p.y] },
    { name: L.front, pick: (p) => [p.x, p.y] },
  ];
  const reach = Math.max(...path.map((p) => Math.hypot(p.x, p.y, p.z))) * 1.15;
  colsDef.forEach((c, j) => out.push(text(320 + j * 440 + 200, 40, c.name, { size: 15,
    weight: 700, anchor: 'middle' })));
  rows.forEach((row, i) => {
    const y0 = 64 + i * 200;
    out.push(text(24, y0 + 96, row.name, { size: 15, weight: 700 }));
    colsDef.forEach((c, j) => {
      const b = { x: 320 + j * 440, y: y0, w: 400, h: 180 };
      out.push(card(b.x, b.y, b.w, b.h));
      const pts = row.pts.map(c.pick);
      const cx = b.x + b.w / 2;
      const cy = b.y + b.h / 2;
      const k = (b.h / 2 - 14) / reach;
      const xy = pts.map(([u, v]) => [cx + u * k, cy + v * k]);
      out.push(`<path d="M${b.x + 20} ${cy}H${b.x + b.w - 20}M${cx} ${b.y + 10}V${b.y + b.h - 10}" `
        + `stroke="${BRAND.border}" stroke-dasharray="3 4"/>`);
      const shape = shapeOf(pts);
      out.push(line(xy, shape === 'circle' ? BRAND.lime : ORANGE, 3,
        shape === 'circle' ? ' filter="url(#glow)"' : ''));
      out.push(`<circle cx="${r(cx)}" cy="${r(cy)}" r="5" fill="${BRAND.ink}"/>`);
      out.push(text(b.x + b.w - 14, b.y + b.h - 14, shape === 'circle' ? L.circle : L.line, {
        size: 13, mono: true, anchor: 'end', fill: shape === 'circle' ? BRAND.lime : ORANGE }));
    });
  });
  out.push(text(24, H - 18, L.note, { size: 13, fill: BRAND.muted }));
  out.push('</svg>');
  return out.join('\n');
}

/**
 * A preview of the biomechanics display: one frame of the demo jab with the kernel's elbow and
 * shoulder angles, the wrist's speed from two frames, and the reach. `d` is {frame, next, dt,
 * bones, angles, speed, reach, view}.
 */
export function hudSvg(d, L) {
  const W = 1200;
  const H = 520;
  const out = canvas(W, H, L.label);
  out.push('<pattern id="scan" width="4" height="4" patternUnits="userSpaceOnUse">'
    + `<path d="M0 0H4" stroke="${CYAN}" stroke-opacity="0.07"/></pattern>`);
  const box = { x: 60, y: 60, w: 640, h: 400 };
  out.push(card(box.x - 20, box.y - 20, box.w + 40, box.h + 40, { fill: '#05070a' }));
  out.push(`<rect x="${box.x - 20}" y="${box.y - 20}" width="${box.w + 40}" `
    + `height="${box.h + 40}" rx="14" fill="url(#scan)"/>`);
  const fit = fitter([d.frame, d.next], d.bones, box);
  // Corner brackets around the frame.
  const [x0, y0, x1, y1] = [box.x, box.y, box.x + box.w, box.y + box.h];
  const c = 26;
  out.push(`<path d="M${x0} ${y0 + c}V${y0}H${x0 + c}M${x1 - c} ${y0}H${x1}V${y0 + c}`
    + `M${x1} ${y1 - c}V${y1}H${x1 - c}M${x0 + c} ${y1}H${x0}V${y1 - c}" fill="none" `
    + `stroke="${CYAN}" stroke-width="2.5"/>`);
  out.push(figure([d.frame], d.bones, box, { colour: BRAND.lime }));
  // Angle callouts at the joints the kernel measures.
  for (const a of d.callouts) {
    const [x, y] = fit(d.frame.image[a.at]);
    out.push(`<circle cx="${r(x)}" cy="${r(y)}" r="16" fill="none" stroke="${CYAN}" `
      + 'stroke-width="2" stroke-dasharray="5 4"/>');
    out.push(`<path d="M${r(x + 16)} ${r(y - 6)}L${r(x + 46)} ${r(y - 30)}H${r(x + 60)}" `
      + `fill="none" stroke="${CYAN}" stroke-width="1.5"/>`);
    out.push(text(x + 64, y - 26, `${a.label} ${a.value}°`, { size: 14, mono: true,
      fill: CYAN }));
  }
  // The wrist's velocity, as an arrow from this frame towards the next.
  const [wx, wy] = fit(d.frame.image[d.wrist]);
  const [nx, ny] = fit(d.next.image[d.wrist]);
  const k = 60 / Math.max(1e-6, Math.hypot(nx - wx, ny - wy));
  out.push(`<path d="M${r(wx)} ${r(wy)}L${r(wx + (nx - wx) * k)} ${r(wy + (ny - wy) * k)}" `
    + `stroke="${ORANGE}" stroke-width="3" marker-end="url(#arrow)"/>`);
  out.push(text(wx + (nx - wx) * k, wy + (ny - wy) * k - 14, `${d.speed} m/s`, { size: 15,
    mono: true, weight: 700, fill: ORANGE, anchor: 'middle' }));
  // The readout panel.
  const px = 760;
  out.push(card(px, 40, 400, 440));
  out.push(text(px + 24, 76, L.title, { size: 18, weight: 700 }));
  out.push(text(px + 24, 100, L.subtitle, { size: 12, mono: true, fill: BRAND.muted }));
  d.rows.forEach(([name, value, unit, frac], i) => {
    const y = 140 + i * 56;
    out.push(text(px + 24, y, name, { size: 12, mono: true, fill: BRAND.muted, spacing: 1 }));
    out.push(text(px + 376, y, `${value}${unit}`, { size: 18, mono: true, weight: 700,
      anchor: 'end', fill: i === d.rows.length - 1 ? ORANGE : BRAND.ink }));
    out.push(`<rect x="${px + 24}" y="${y + 10}" width="352" height="6" rx="3" `
      + `fill="${BRAND.border}"/>`);
    out.push(`<rect x="${px + 24}" y="${y + 10}" width="${r(352 * Math.min(1, frac))}" `
      + `height="6" rx="3" fill="${i === d.rows.length - 1 ? ORANGE : CYAN}"/>`);
  });
  wrap(L.note, 52).forEach((l, i) => out.push(text(px + 24, 444 + i * 16, l, { size: 11,
    fill: BRAND.muted })));
  out.push('</svg>');
  return out.join('\n');
}

/**
 * The default routine as the engine builds it: one block per phase, its width its length (an
 * untimed phase drawn hatched at a fixed width), its colour the exercise, its height the kind.
 * `phases` is the program; `names` maps an exercise to its label.
 */
export function timelineSvg({ phases, names }, L) {
  const W = 1200;
  const H = 300;
  const out = canvas(W, H, L.label);
  out.push(text(24, 36, L.title, { size: 18, weight: 700 }));
  const UNTIMED = 30;
  const len = (p) => p.durationS ?? UNTIMED;
  const total = phases.reduce((s, p) => s + len(p), 0);
  const x0 = 24;
  const span = W - 48;
  const colour = Object.fromEntries(Object.keys(names).map((k, i) => [k, BRAND.series[i]]));
  const heights = { work: 90, rest: 44, ready: 30, countdown: 30 };
  let t = 0;
  const base = 190;
  const groups = [];
  for (const p of phases) {
    const x = x0 + (t / total) * span;
    const w = (len(p) / total) * span;
    const h = heights[p.kind] ?? 30;
    const fill = p.durationS === null ? 'url(#hatch)' : (colour[p.exercise] ?? BRAND.muted);
    const opacity = p.kind === 'work' ? 1 : 0.55;
    out.push(`<rect x="${r(x)}" y="${base - h}" width="${r(Math.max(1, w - 1.5))}" height="${h}" `
      + `rx="3" fill="${fill}" fill-opacity="${opacity}" stroke="${colour[p.exercise] ?? BRAND.muted}" `
      + `stroke-opacity="${p.durationS === null ? 0.9 : 0}"><title>${esc(`${names[p.exercise] ?? ''} · `
      + `${p.kind}${p.durationS === null ? '' : ` · ${p.durationS} s`}`)}</title></rect>`);
    const g = groups.at(-1);
    if (g && g.exercise === p.exercise) g.end = x + w;
    else groups.push({ exercise: p.exercise, start: x, end: x + w });
    t += len(p);
  }
  for (const g of groups.filter((x) => names[x.exercise])) {
    out.push(`<path d="M${r(g.start)} ${base + 14}H${r(g.end - 2)}" `
      + `stroke="${colour[g.exercise]}" stroke-width="3"/>`);
    out.push(text((g.start + g.end) / 2, base + 36, names[g.exercise], { size: 14, weight: 600,
      anchor: 'middle' }));
  }
  const legend = [[L.work, 1], [L.rest, 0.55], [L.wait, 'hatch']];
  legend.forEach(([name, kind], i) => {
    const x = 24 + i * 220;
    out.push(`<rect x="${x}" y="${H - 40}" width="22" height="14" rx="3" `
      + `fill="${kind === 'hatch' ? 'url(#hatch)' : BRAND.series[0]}" `
      + `fill-opacity="${kind === 'hatch' ? 1 : kind}"/>`);
    out.push(text(x + 30, H - 28, name, { size: 13, fill: BRAND.muted }));
  });
  out.push('</svg>');
  return out.join('\n');
}

/**
 * BoxER among its family: a node per sibling of src/landing/family.ts around BoxER, each link
 * labelled with what BoxER shares with that sibling.
 */
export function familySvg({ family, shared, lang }, L) {
  const W = 1200;
  const H = 480;
  const out = canvas(W, H, L.label);
  const centre = { x: 600, y: 240 };
  const spots = [[220, 80], [980, 80], [220, 400], [980, 400]];
  const nodes = family.map((f, i) => ({ ...f, x: spots[i % 4][0], y: spots[i % 4][1] }));
  for (const n of nodes) {
    const labels = shared.filter((s) => s.from === n.id).map((s) => s.title[lang]);
    out.push(`<path d="M${centre.x} ${centre.y}L${n.x} ${n.y}" stroke="${BRAND.limeDim}" `
      + 'stroke-width="2" stroke-dasharray="6 5"/>');
    const mx = (centre.x + n.x) / 2;
    const my = (centre.y + n.y) / 2;
    labels.forEach((l, k) => {
      const w = l.length * 7.4 + 18;
      out.push(card(mx - w / 2, my - 14 + (k - (labels.length - 1) / 2) * 30, w, 24,
        { rx: 12, fill: BRAND.bg, stroke: BRAND.limeDim }));
      out.push(text(mx, my + 3 + (k - (labels.length - 1) / 2) * 30, l, { size: 12, mono: true,
        anchor: 'middle', fill: BRAND.lime }));
    });
  }
  for (const n of nodes) {
    out.push(card(n.x - 170, n.y - 44, 340, 88));
    out.push(text(n.x, n.y - 8, n.name, { size: 20, weight: 700, anchor: 'middle' }));
    out.push(text(n.x, n.y + 20, n.role[lang], { size: 13, anchor: 'middle',
      fill: BRAND.muted }));
  }
  out.push(card(centre.x - 120, centre.y - 46, 240, 92, { stroke: BRAND.lime }));
  out.push(`<text x="${centre.x}" y="${centre.y + 8}" text-anchor="middle" `
    + `font-family="${BRAND.font}" font-size="30" font-weight="800" fill="${BRAND.ink}">Box<tspan `
    + `fill="${BRAND.lime}" font-style="italic">ER</tspan></text>`);
  out.push(text(centre.x, centre.y + 32, L.boxer, { size: 12, mono: true, anchor: 'middle',
    fill: BRAND.muted }));
  out.push('</svg>');
  return out.join('\n');
}

/** The minimum-jerk position profile, 10t³ − 15t⁴ + 6t⁵, for t in [0, 1]. */
export const minJerk = (t) => 10 * t ** 3 - 15 * t ** 4 + 6 * t ** 5;

/**
 * BoxER's mechanics next to the algoglyph plates that explain them: four small charts, each
 * computed from the demo athlete or the kernel. `d` is {hips, wrist, jab, kern, plates}.
 */
export function bridgeSvg(d, L) {
  const W = 1200;
  const H = 400;
  const out = canvas(W, H, L.label);
  const pw = 282;
  const gap = 12;
  d.plates.forEach((p, i) => {
    const x = 12 + i * (pw + gap);
    out.push(card(x, 12, pw, H - 24));
    out.push(text(x + 16, 40, 'algoglyph', { size: 11, mono: true, fill: BRAND.lime,
      spacing: 2 }));
    out.push(text(x + 16, 64, p.title, { size: 15, weight: 700 }));
    wrap(L.what[p.id], 34).forEach((l, k) => out.push(text(x + 16, 86 + k * 16, l, { size: 12,
      fill: BRAND.muted })));
    out.push(text(x + 16, H - 28, `#/p/${p.id}`, { size: 11, mono: true, fill: BRAND.muted }));
    const b = { x: x + 20, y: 140, w: pw - 40, h: 190 };
    if (p.id === 'driven-oscillator') {
      const s = scaler(d.hips, b);
      out.push(line(d.hips.map(s), BRAND.lime, 2.5));
    } else if (p.id === 'lissajous') {
      const reach = Math.max(...d.wrist.map(([u, v]) => Math.hypot(u, v)));
      const k = (Math.min(b.w, b.h) / 2 - 8) / reach;
      const cx = b.x + b.w / 2;
      const cy = b.y + b.h / 2;
      out.push(line(d.wrist.map(([u, v]) => [cx + u * k, cy + v * k]), BRAND.lime, 2.5,
        ' filter="url(#glow)"'));
      out.push(`<circle cx="${cx}" cy="${cy}" r="4" fill="${BRAND.ink}"/>`);
    } else if (p.id === 'human-pointing') {
      const s = scaler([[0, 0], [1, 1]], b);
      const mj = Array.from({ length: 41 }, (_, k) => {
        const t = k / 40;
        return [t, t < 0.5 ? minJerk(2 * t) : minJerk(2 - 2 * t)];
      });
      out.push(line(mj.map(s), CYAN, 2.5));
      out.push(line(d.jab.map(s), BRAND.lime, 2.5));
      out.push(text(b.x, b.y + b.h + 20, L.halfSine, { size: 11, mono: true, fill: BRAND.lime }));
      out.push(text(b.x + b.w, b.y + b.h + 20, L.minJerk, { size: 11, mono: true, fill: CYAN,
        anchor: 'end' }));
    } else {
      const s = scaler([...d.kern.raw, ...d.kern.smooth], b);
      out.push(line(d.kern.raw.map(s), ORANGE, 1.2, ' stroke-opacity="0.8"'));
      out.push(line(d.kern.smooth.map(s), BRAND.lime, 2.5));
      out.push(text(b.x, b.y + b.h + 20, L.raw, { size: 11, mono: true, fill: ORANGE }));
      out.push(text(b.x + b.w, b.y + b.h + 20, L.smooth, { size: 11, mono: true,
        fill: BRAND.lime, anchor: 'end' }));
    }
  });
  out.push('</svg>');
  return out.join('\n');
}

export { CYAN, GREEN, ORANGE };
