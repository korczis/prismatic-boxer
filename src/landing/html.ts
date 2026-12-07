// Vite plugin: renders the landing page into index.html at build (and dev) time, so the page,
// its title and its social cards exist before any script runs, and every word still comes from
// src/landing/story.ts. Wire it in vite.config.ts: `plugins: [landingHtml(), ...]`.
import { renderProject, renderSidebar } from './project';
import {
  esc, FOOTER_CLOSE, FOOTER_OPEN, footer, inner, NAV_CLOSE, NAV_OPEN, navbar, renderMain,
  renderPage,
} from './render';
import { SITE_URL, STORY } from './story';

/** The social card's size: the one Open Graph and Twitter's large card expect. */
export const OG_SIZE = { width: 1200, height: 630 } as const;
/** Who wrote it, as package.json says (a unit test keeps the two equal). */
export const AUTHOR = 'Tomas Korcak';

export const HEAD_MARK = '<!--landing:head-->';
export const BODY_MARK = '<!--landing:body-->';
export const NAV_MARK = '<!--landing:nav-->';
export const FOOTER_MARK = '<!--landing:footer-->';
export const PROJECT_MARK = '<!--project:body-->';
export const PROJECT_HEAD_MARK = '<!--project:head-->';
export const SIDEBAR_MARK = '<!--project:sidebar-->';
export const TOGGLE_MARK = '<!--project:toggle-->';

/**
 * Title, description, canonical address, Open Graph and Twitter cards. Absolute URLs: crawlers
 * need them. The static half of the head (charset, viewport, theme colour, icons, manifest) is
 * in index.html; scripts/gates/head.mjs checks both halves together.
 */
export function renderHead(): string {
  const m = STORY.meta;
  const og = `${SITE_URL}og/og.png`;
  return `<title>${esc(m.title)}</title>`
    + `<meta name="description" content="${esc(m.description)}">`
    + `<meta name="author" content="${esc(AUTHOR)}">`
    + `<link rel="canonical" href="${SITE_URL}">`
    + '<meta property="og:type" content="website">'
    + `<meta property="og:site_name" content="${esc(m.siteName)}">`
    + `<meta property="og:url" content="${SITE_URL}">`
    + `<meta property="og:title" content="${esc(m.title)}">`
    + `<meta property="og:description" content="${esc(m.description)}">`
    + `<meta property="og:image" content="${og}">`
    + '<meta property="og:image:type" content="image/png">'
    + `<meta property="og:image:width" content="${OG_SIZE.width}">`
    + `<meta property="og:image:height" content="${OG_SIZE.height}">`
    + `<meta property="og:image:alt" content="${esc(m.imageAlt)}">`
    + '<meta property="og:locale" content="cs_CZ">'
    + '<meta name="twitter:card" content="summary_large_image">'
    + `<meta name="twitter:title" content="${esc(m.title)}">`
    + `<meta name="twitter:description" content="${esc(m.description)}">`
    + `<meta name="twitter:image" content="${og}">`
    + `<meta name="twitter:image:alt" content="${esc(m.imageAlt)}">`;
}

/** The head of the "under the hood" page: its own title, address and the site's card. */
export function renderProjectHead(): string {
  const m = STORY.project.meta;
  const url = `${SITE_URL}projekt/`;
  return renderHead()
    .replace(`<title>${esc(STORY.meta.title)}</title>`, `<title>${esc(m.title)}</title>`)
    .replaceAll(`content="${esc(STORY.meta.description)}"`, `content="${esc(m.description)}"`)
    .replaceAll(`content="${esc(STORY.meta.title)}"`, `content="${esc(m.title)}"`)
    .replace(`<link rel="canonical" href="${SITE_URL}">`, `<link rel="canonical" href="${url}">`)
    .replace(`<meta property="og:url" content="${SITE_URL}">`,
      `<meta property="og:url" content="${url}">`);
}

/** Fills the marks of an HTML document; other documents pass through untouched. */
export function fillLanding(html: string, base: string): string {
  if (html.includes(PROJECT_MARK)) {
    return html.replace(PROJECT_HEAD_MARK, renderProjectHead())
      .replace(NAV_MARK, inner(navbar(base, base), NAV_OPEN, NAV_CLOSE))
      .replace(SIDEBAR_MARK, renderSidebar())
      .replace(TOGGLE_MARK, esc(STORY.project.contents))
      .replace(PROJECT_MARK, renderProject(base))
      .replace(FOOTER_MARK, inner(footer(base), FOOTER_OPEN, FOOTER_CLOSE));
  }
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
