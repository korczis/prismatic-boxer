// SVG helpers for the README figures. Every number written into a figure goes through r(), so the
// same data gives byte-identical files on macOS arm64 and Linux x86 (a float that differs in its
// 15th digit between platforms must not change a committed file).

/** Rounds to `d` decimals and drops a trailing zero fraction: 1.50 -> 1.5, 2.0 -> 2. */
export function r(n, d = 1) {
  const k = 10 ** d;
  const v = Math.round(n * k) / k;
  return Object.is(v, -0) ? 0 : v;
}

/** Escapes text for SVG/XML. */
export function esc(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Rounds every decimal number inside an SVG string to `d` places. ECharts writes coordinates
 * with full float precision; this makes its output as stable as ours.
 */
export function roundSvg(svg, d = 2) {
  return svg.replace(/-?\d+\.\d+e-?\d+|-?\d+\.\d{3,}/g, (m) => String(r(Number(m), d)));
}

/** A polyline path through points [[x, y], ...]. */
export function pathOf(points) {
  return points.map(([x, y], i) => `${i ? 'L' : 'M'}${r(x)} ${r(y)}`).join('');
}

/** The brand palette shared by every figure (dark surface, lime accent). */
export const BRAND = {
  bg: '#0b0d0a',
  surface: '#14170f',
  border: '#2a2f22',
  ink: '#f4f6ef',
  muted: '#9aa38c',
  lime: '#d9f63f',
  limeDim: '#8fa32a',
  // The validated dark 8-slot palette of the viz layer, for categorical series.
  series: ['#3987e5', '#d95926', '#199e70', '#c98500', '#d55181', '#008300', '#9085e9', '#e66767'],
  // Inter and JetBrains Mono as the brand fonts, system fallbacks where they are not installed.
  font: 'Inter, system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial, sans-serif',
  mono: 'JetBrains Mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
};
