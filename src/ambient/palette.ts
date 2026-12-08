// The ambient background's colours: theme tokens resolved to sRGB, and the opacity the layer may
// have so that every text token the pages set on a bare surface keeps WCAG AA contrast over it.
// Pure: the browser side (src/ambient/tokens.ts) resolves the tokens, this file does the maths.

export type Rgb = readonly [number, number, number];
export type Theme = 'dark' | 'light';

/** WCAG 2 AA for body text. */
export const AA = 4.5;
/** Headroom on top of AA, so rounding in the browser's compositing never lands below it. */
export const AA_MARGIN = 0.05;
/**
 * In the light theme a hue is drawn as a pastel: this share of it at most, the rest the surface.
 * The share is chosen (in steps of TINT_STEP) for the most visible colour the contrast allows.
 */
export const LIGHT_TINT = 0.6;
export const TINT_STEP = 0.05;
/** The layer is never more opaque than this, however much contrast room a theme has. */
export const MAX_OPACITY = 0.85;

/**
 * Text tokens that the pages set directly on a surface the background shows through, the
 * weakest of each kind: body text, secondary text, links. A token is a Tailwind colour name.
 */
export const TEXT_TOKENS: Record<Theme, readonly string[]> = {
  light: ['gray-900', 'gray-500', 'primary-700'],
  dark: ['white', 'gray-400', 'primary-400'],
};

/** Surfaces the background shows through, besides the body's own background. */
export const SURFACE_TOKENS: Record<Theme, readonly string[]> = {
  light: ['white', 'gray-50'],
  dark: ['gray-900', 'gray-950'],
};

/** Parses #rgb, #rrggbb and rgb()/rgba() into 0..255 channels; null for anything else. */
export function parseRgb(css: string): Rgb | null {
  const s = css.trim().toLowerCase();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(s);
  if (hex) {
    const h = hex[1].length === 3 ? [...hex[1]].map((c) => c + c).join('') : hex[1];
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as unknown as Rgb;
  }
  const fn = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/.exec(s);
  return fn ? [Number(fn[1]), Number(fn[2]), Number(fn[3])] : null;
}

const linear = (c: number) => {
  const v = c / 255;
  return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};

/** WCAG relative luminance. */
export const luminance = ([r, g, b]: Rgb): number =>
  0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);

/** WCAG contrast ratio, 1..21. */
export function contrast(a: Rgb, b: Rgb): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** `top` at opacity `alpha` over `base`, as the compositor blends them (in sRGB). */
export const over = (top: Rgb, base: Rgb, alpha: number): Rgb =>
  [0, 1, 2].map((i) => base[i] + (top[i] - base[i]) * alpha) as unknown as Rgb;

export const toCss = ([r, g, b]: Rgb, alpha = 1): string =>
  `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${alpha})`;

/**
 * The colours the layer draws with mix freely, so every mix of two of them (in tenths) stands
 * for what a pixel can hold. Luminance is not linear in sRGB, which is why the mixes are tried
 * and not only the colours themselves.
 */
export function mixes(colours: readonly Rgb[]): Rgb[] {
  const out: Rgb[] = [...colours];
  for (let i = 0; i < colours.length; i++) {
    for (let j = i + 1; j < colours.length; j++) {
      for (let k = 1; k < 10; k++) out.push(over(colours[i], colours[j], k / 10));
    }
  }
  return out;
}

/** Whether every text colour reads at AA (plus the margin) over `surface` with the layer on it. */
export function readable(colours: readonly Rgb[], surface: Rgb, texts: readonly Rgb[],
  opacity: number): boolean {
  return mixes(colours).every((c) => {
    const bg = over(c, surface, opacity);
    return texts.every((t) => contrast(t, bg) >= AA + AA_MARGIN);
  });
}

/**
 * The highest opacity (to 1/100, at most MAX_OPACITY) at which the layer, drawn in `colours`,
 * keeps every text readable over every surface. 0 when a text is not readable even without it.
 */
export function budget(colours: readonly Rgb[], surfaces: readonly Rgb[],
  texts: readonly Rgb[]): number {
  const ok = (o: number) => surfaces.every((s) => readable(colours, s, texts, o));
  if (!ok(0)) return 0;
  let lo = 0;
  let hi = MAX_OPACITY;
  if (ok(hi)) return hi;
  while (hi - lo > 0.005) {
    const mid = (lo + hi) / 2;
    if (ok(mid)) lo = mid;
    else hi = mid;
  }
  return Math.floor(lo * 100) / 100;
}

/**
 * The darkest and the lightest a pixel of the layer may get, channel by channel: the sketch
 * clamps its canvas to them after every frame, because hundreds of translucent strokes rounded
 * to 8 bits drift past the colours they were drawn in. The budget counts these two.
 */
export const bounds = (colours: readonly Rgb[]): [lo: Rgb, hi: Rgb] =>
  [[Math.min, Math.floor], [Math.max, Math.ceil]].map(([pick, whole]) => [0, 1, 2].map((i) =>
    whole(pick(...colours.map((c) => c[i]))))) as unknown as [Rgb, Rgb];

/** What the layer draws with: the field of particles, and the athlete's streaks and pulses. */
export interface Palette {
  theme: Theme;
  field: Rgb;
  accent: Rgb;
  surface: Rgb;
  /** bounds() of the three. */
  lo: Rgb;
  hi: Rgb;
  /** The share of the hue in its pastel (1 in the dark theme). */
  tint: number;
  opacity: number;
}

/**
 * The palette of a hue on a theme. In the dark the token itself glows. In the light a dark hue
 * would only grey the text out, so it is a pastel of the surface: of the tints up to LIGHT_TINT,
 * the one whose share times the opacity it allows shows the most colour.
 */
export function palette(theme: Theme, hue: Rgb, accent: Rgb, surface: Rgb,
  surfaces: readonly Rgb[], texts: readonly Rgb[]): Palette {
  const at = (tint: number): Palette => {
    const field = over(hue, surface, tint);
    const glow = over(accent, surface, tint);
    const [lo, hi] = bounds([field, glow, surface]);
    return { theme, field, accent: glow, surface, lo, hi, tint,
      opacity: budget([lo, hi], [surface, ...surfaces], texts) };
  };
  if (theme === 'dark') return at(1);
  let best = at(TINT_STEP);
  for (let k = 2; k * TINT_STEP <= LIGHT_TINT + 1e-9; k++) {
    const p = at(k * TINT_STEP);
    if (p.tint * p.opacity > best.tint * best.opacity) best = p;
  }
  return best;
}

/**
 * The still the page shows instead of the animation when it may not download it (save-data):
 * two soft glows in the palette, as a CSS background.
 */
export function stillGradient(p: Palette): string {
  return `radial-gradient(60% 50% at 70% 35%, ${toCss(p.field, 0.9)}, transparent), `
    + `radial-gradient(45% 40% at 25% 75%, ${toCss(p.accent, 0.7)}, transparent)`;
}
