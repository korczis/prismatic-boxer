// Vite plugin: renders the landing page into index.html at build (and dev) time, so the page,
// its title and its social cards exist before any script runs, and every word still comes from
// src/landing/story.ts. Wire it in vite.config.ts: `plugins: [landingHtml(), ...]`.
import {
  esc, FOOTER_CLOSE, FOOTER_OPEN, footer, inner, NAV_CLOSE, NAV_OPEN, navbar, renderMain,
  renderPage,
} from './render';
import { SITE_URL, STORY } from './story';

export const HEAD_MARK = '<!--landing:head-->';
export const BODY_MARK = '<!--landing:body-->';
export const NAV_MARK = '<!--landing:nav-->';
export const FOOTER_MARK = '<!--landing:footer-->';

/** Title, description and Open Graph / Twitter cards. Absolute URLs: crawlers need them. */
export function renderHead(): string {
  const m = STORY.meta;
  const og = `${SITE_URL}og/og.png`;
  return `<title>${esc(m.title)}</title>`
    + `<meta name="description" content="${esc(m.description)}">`
    + `<link rel="canonical" href="${SITE_URL}">`
    + '<meta property="og:type" content="website">'
    + `<meta property="og:url" content="${SITE_URL}">`
    + `<meta property="og:title" content="${esc(m.title)}">`
    + `<meta property="og:description" content="${esc(m.description)}">`
    + `<meta property="og:image" content="${og}">`
    + '<meta property="og:image:width" content="1200">'
    + '<meta property="og:image:height" content="630">'
    + '<meta property="og:locale" content="cs_CZ">'
    + '<meta name="twitter:card" content="summary_large_image">'
    + `<meta name="twitter:image" content="${og}">`;
}

/** Fills the two marks of an HTML document; other documents pass through untouched. */
export function fillLanding(html: string, base: string): string {
  if (!html.includes(BODY_MARK)) return html;
  const head = html.replace(HEAD_MARK, renderHead());
  // A page that carries the shell (index.html) gets its parts; a bare one the whole page.
  if (!head.includes(NAV_MARK)) return head.replace(BODY_MARK, renderPage(base));
  return head
    .replace(NAV_MARK, inner(navbar(base), NAV_OPEN, NAV_CLOSE))
    .replace(BODY_MARK, renderMain(base))
    .replace(FOOTER_MARK, inner(footer(base), FOOTER_OPEN, FOOTER_CLOSE));
}

export function landingHtml() {
  let base = '/';
  return {
    name: 'prismatic-boxer-landing',
    configResolved(config: { base: string }) {
      base = config.base;
    },
    transformIndexHtml: {
      order: 'pre' as const,
      handler: (html: string) => fillLanding(html, base),
    },
  };
}
