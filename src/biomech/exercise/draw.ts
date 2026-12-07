import type { Mark, Tone } from './marks';

/** The tones in the HUD's palette: lime for done right, orange for a warning, red for a fault. */
export const TONE_COLOR: Record<Tone, string> = {
  ok: '#a3e635',
  warn: '#f97316',
  bad: '#ef4444',
  info: '#22d3ee',
  muted: 'rgba(249, 250, 251, 0.55)',
};
/** The same tones as Tailwind classes, for the help's legend (lime-400, orange-500, …). */
export const TONE_CLASS: Record<Tone, string> = {
  ok: 'bg-lime-400',
  warn: 'bg-orange-500',
  bad: 'bg-red-500',
  info: 'bg-cyan-400',
  muted: 'bg-gray-300',
};
const INK = '#f9fafb';
const PANEL = 'rgba(3, 7, 18, 0.62)';
/** The gauge sits on top of everything: nearly opaque, so lines behind it do not cross it. */
const GAUGE_PANEL = 'rgba(3, 7, 18, 0.86)';
/** The framing badge („Záběr sedí“) in the top-left corner: its width and height, CSS px. */
export const BADGE = { w: 135, h: 46 };
const FONT = 'ui-monospace, SFMono-Regular, Menlo, monospace';

/**
 * Where the gauge sits: the top band, centred, never wider than the picture allows. When the
 * framing badge is shown and the gauge would reach under it, the gauge moves below it.
 */
export function gaugeBox(width: number, s: number, badge = false): { x: number; y: number;
  w: number; h: number } {
  const w = Math.min(width - 20 * s, 300 * s);
  const x = (width - w) / 2;
  const under = badge && x < BADGE.w * s;
  return { x, y: under ? (BADGE.h + 10) * s : 10 * s, w, h: 46 * s };
}

/** Position of a value on the gauge's bar, clamped to its ends. */
export const gaugeX = (v: number, min: number, max: number, x: number, w: number): number =>
  x + (Math.max(min, Math.min(max, v)) - min) / (max - min) * w;

function arrowHead(ctx: CanvasRenderingContext2D, x: number, y: number, a: number, size: number) {
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x - size * Math.cos(a - 0.5), y - size * Math.sin(a - 0.5));
  ctx.lineTo(x - size * Math.cos(a + 0.5), y - size * Math.sin(a + 0.5));
  ctx.closePath();
  ctx.fill();
}

/** Draws the marks of one exercise; `width` is the canvas width, `s` the HUD's scale. */
export function drawMarks(ctx: CanvasRenderingContext2D, marks: readonly Mark[], width: number,
  s: number, badge = false): void {
  ctx.save();
  ctx.lineCap = 'round';
  for (const m of marks) {
    const color = TONE_COLOR[m.tone];
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 3 * s;
    ctx.setLineDash('dash' in m && m.dash ? [6 * s, 5 * s] : []);
    if (m.kind === 'arc') {
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, m.from, m.to);
      ctx.stroke();
      if (m.arrow) {
        const ex = m.x + m.r * Math.cos(m.to);
        const ey = m.y + m.r * Math.sin(m.to);
        arrowHead(ctx, ex, ey, m.to + Math.PI / 2, 9 * s);
      }
    } else if (m.kind === 'line') {
      ctx.beginPath();
      ctx.moveTo(m.x1, m.y1);
      ctx.lineTo(m.x2, m.y2);
      ctx.stroke();
    } else if (m.kind === 'circle') {
      ctx.lineWidth = 2 * s;
      ctx.beginPath();
      ctx.arc(m.x, m.y, Math.max(1, m.r), 0, 2 * Math.PI);
      ctx.stroke();
    } else if (m.kind === 'dot') {
      ctx.beginPath();
      ctx.arc(m.x, m.y, 5 * s, 0, 2 * Math.PI);
      ctx.fill();
    } else if (m.kind === 'label') {
      ctx.setLineDash([]);
      ctx.font = `700 ${Math.round(12 * s)}px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 3 * s;
      ctx.strokeStyle = PANEL;
      ctx.strokeText(m.text, m.x, m.y);
      ctx.fillText(m.text, m.x, m.y);
    } else {
      drawGauge(ctx, m, width, s, badge);
    }
  }
  ctx.restore();
}

function drawGauge(ctx: CanvasRenderingContext2D, m: Extract<Mark, { kind: 'gauge' }>,
  width: number, s: number, badge: boolean): void {
  const b = gaugeBox(width, s, badge);
  const pad = 8 * s;
  ctx.setLineDash([]);
  ctx.fillStyle = GAUGE_PANEL;
  ctx.fillRect(b.x, b.y, b.w, b.h);
  ctx.font = `600 ${Math.round(11 * s)}px ${FONT}`;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillStyle = INK;
  const value = m.value === null ? '–' : `${Math.round(m.value)} ${m.unit}`;
  ctx.fillText(`${m.title} ${value}`, b.x + pad, b.y + 5 * s);
  ctx.textAlign = 'right';
  ctx.fillStyle = TONE_COLOR[m.tone];
  ctx.fillText(m.status, b.x + b.w - pad, b.y + 5 * s);
  // The bar: the scale in grey, the analyser's zones in their tones, a tick at each threshold.
  const bx = b.x + pad;
  const bw = b.w - 2 * pad;
  const by = b.y + 24 * s;
  const bh = 8 * s;
  ctx.fillStyle = 'rgba(249, 250, 251, 0.18)';
  ctx.fillRect(bx, by, bw, bh);
  for (const z of m.zones) {
    const x0 = gaugeX(z.from, m.min, m.max, bx, bw);
    ctx.fillStyle = TONE_COLOR[z.tone];
    ctx.globalAlpha = 0.45;
    ctx.fillRect(x0, by, gaugeX(z.to, m.min, m.max, bx, bw) - x0, bh);
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = INK;
  ctx.font = `500 ${Math.round(9 * s)}px ${FONT}`;
  ctx.textAlign = 'center';
  for (const t of m.ticks) {
    const tx = gaugeX(t.at, m.min, m.max, bx, bw);
    ctx.fillRect(tx - 0.5 * s, by - 2 * s, 1 * s, bh + 4 * s);
    ctx.fillText(String(Math.round(t.at)), tx, by + bh + 2 * s);
  }
  if (m.value !== null) {
    const vx = gaugeX(m.value, m.min, m.max, bx, bw);
    ctx.fillStyle = TONE_COLOR[m.tone];
    ctx.fillRect(vx - 2 * s, by - 4 * s, 4 * s, bh + 8 * s);
  }
}
