import { prePaintScript, themeCss } from './themes';

/** The marker each page's head carries where the theme goes. */
export const THEME_MARK = '<!--theme:head-->';

/** A page's head with the themes written in: the colour overrides and the pre-paint script. */
export function withThemes(html: string): string {
  if (!html.includes(THEME_MARK)) throw new Error(`a page has no ${THEME_MARK} in its head`);
  return html.replace(THEME_MARK, `<style data-theme-tokens>${themeCss()}</style>`
    + `<script data-theme-pre-paint>${prePaintScript()}</script>`);
}

/** The Vite plugin: every page, in development and in the build, takes its head from the
 *  registry. */
export function themeHtml() {
  return {
    name: 'boxer-themes',
    transformIndexHtml: { order: 'pre' as const, handler: withThemes },
  };
}
