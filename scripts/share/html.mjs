// The HTML of a share page: a head a link crawler reads whole (src/ui/share.ts shareHead) and a
// body a person sees for a moment, or for good without JavaScript: the page's name, its sentence
// and a link into the app at its route. The script sends a browser on at once; crawlers run no
// script, so they stay and read the tags. There is deliberately no <meta http-equiv="refresh">:
// some crawlers follow it and would read the app's generic head instead.
import { esc } from '../readme/svg.mjs';

/** The theme colour of the app's head (app/index.html), so the address bar does not flash. */
export const THEME = '#111312';

/** Paths of the site's icons and manifest, relative to a page `depth` directories down. */
const up = (depth) => '../'.repeat(depth);

/** The document of `page` (scripts/share/pages.mjs). `appLocale` is the language of the app it
 *  opens: English until the English app is built, Czech. */
export function sharePageHtml(page, share, { siteName, appLocale = page.locale }) {
  const depth = share.shareDepth(page.route, page.locale);
  const app = share.appAddress(page.route, page.locale, appLocale);
  const head = share.shareHead({
    url: page.url, locale: page.locale, alternates: page.alternates, title: page.headTitle,
    description: page.description, image: page.image, imageAlt: page.alt, type: page.type,
    siteName, jsonLd: page.jsonLd,
  });
  return [
    '<!doctype html>',
    `<html lang="${page.locale}" class="dark">`,
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<meta name="theme-color" content="${THEME}">`,
    `<link rel="icon" type="image/svg+xml" href="${up(depth)}icons/icon.svg">`,
    `<link rel="apple-touch-icon" href="${up(depth)}icons/apple-touch-icon.png">`,
    `<link rel="manifest" href="${up(depth)}site.webmanifest">`,
    head,
    '</head>',
    `<body style="margin:0;background:#0b0d0a;color:#f4f6ef;font:18px/1.5 system-ui,sans-serif">`,
    '<main style="max-width:40rem;margin:0 auto;padding:2rem 1rem">',
    `<p style="color:#d9f63f;letter-spacing:.1em;text-transform:uppercase">${esc(page.kicker)}</p>`,
    `<h1 data-testid="share-title">${esc(page.title)}</h1>`,
    `<p>${esc(page.summary)}</p>`,
    `<p><a href="${esc(app)}" data-testid="share-open" style="color:#d9f63f">`
      + `${esc(share.shareWord('open', page.locale))}</a></p>`,
    '</main>',
    '<script>location.replace(document.querySelector(\'[data-testid="share-open"]\').href)'
      + '</script>',
    '</body>',
    '</html>',
    '',
  ].join('\n');
}
