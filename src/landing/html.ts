// Vite plugin: renders the landing page into index.html at build (and dev) time, so the page,
// its title and its social cards exist before any script runs, and every word still comes from
// src/landing/story.ts. Wire it in vite.config.ts: `plugins: [landingHtml(), ...]`.
import { esc, renderPage } from './render';
import { SITE_URL, STORY } from './story';

export const HEAD_MARK = '<!--landing:head-->';
export const BODY_MARK = '<!--landing:body-->';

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
  return html.replace(HEAD_MARK, renderHead()).replace(BODY_MARK, renderPage(base));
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
