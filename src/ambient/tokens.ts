import {
  palette, SURFACE_TOKENS, TEXT_TOKENS, type Palette, type Rgb, type Theme,
} from './palette';

// Theme tokens resolved in the browser. A token may be written in any CSS colour syntax (the
// app's stylesheet gives lab() where the browser supports it), so a 1x1 canvas paints it and
// reads the sRGB pixel back.

let probe: CanvasRenderingContext2D | null = null;

/** The sRGB of any CSS colour; null when it is not one, or is fully transparent. */
export function cssRgb(value: string): Rgb | null {
  probe ??= Object.assign(document.createElement('canvas'), { width: 1, height: 1 })
    .getContext('2d', { willReadFrequently: true })!;
  probe.globalCompositeOperation = 'copy';
  probe.fillStyle = 'rgba(0, 0, 0, 0)';
  probe.fillStyle = value;
  probe.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = probe.getImageData(0, 0, 1, 1).data;
  return a === 0 ? null : [r, g, b];
}

/** A Tailwind colour token (`red-400`, `white`) as the page's stylesheet defines it. */
export function token(name: string): Rgb | null {
  const v = getComputedStyle(document.documentElement).getPropertyValue(`--color-${name}`).trim();
  return cssRgb(v || name);
}

export const themeOf = (): Theme =>
  (document.documentElement.classList.contains('dark') ? 'dark' : 'light');

/**
 * The palette of a colour family on the current theme, over the body's own background. A family
 * this page's stylesheet does not carry falls back to the brand's primary.
 */
export function resolvePalette(family: string): Palette {
  const theme = themeOf();
  const accent = token('primary-400')!;
  const surface = cssRgb(getComputedStyle(document.body).backgroundColor)
    ?? token(SURFACE_TOKENS[theme][0])!;
  const known = (names: readonly string[]) => names.map(token).filter((c): c is Rgb => !!c);
  return palette(theme, token(`${family}-400`) ?? accent, accent, surface,
    known(SURFACE_TOKENS[theme]), known(TEXT_TOKENS[theme]));
}
