import { onItsDevice } from './a11y';
import { expect, test } from './fixtures';

// The share pages (src/ui/share.ts, scripts/share.mjs): a crawler reads their tags and their own
// 1200 x 630 image, a browser lands in the app at their route. At a phone's 375 px and at
// 1280 px, in Czech and English.

const PAGES = [
  { path: 's/k/exercise/squats/', route: '/k/exercise/squats', title: /^Dřepy · /,
    locale: 'cs_CZ' },
  { path: 's/plany/', route: '/plany', title: /^Plány · /, locale: 'cs_CZ' },
  { path: 'en/s/k/technique/jab/', route: '/k/technique/jab', title: /^(?:Direkt přední rukou|jab)\b.* · /i,
    locale: 'en_GB' },
];

/** The content of a tag of `html`, by its attribute and key. */
const tag = (html: string, attr: string, key: string) =>
  new RegExp(`<meta ${attr}="${key}" content="([^"]+)"`).exec(html)?.[1];

for (const width of [375, 1280]) {
  test.describe(`at ${width} px`, () => {
    test.use({ viewport: { width, height: 800 } });

    for (const p of PAGES) {
      test(`${p.path} carries its own preview and opens the app at ${p.route}`,
        async ({ page, request, isMobile }) => {
          onItsDevice(isMobile, width);
          const res = await request.get(p.path);
          expect(res.ok()).toBe(true);
          const html = await res.text();
          const url = tag(html, 'property', 'og:url')!;
          expect(url).toMatch(new RegExp(`^https://.+/${p.path.replace(/\//g, '\\/')}$`));
          expect(html).toContain(`<link rel="canonical" href="${url}">`);
          expect(tag(html, 'property', 'og:locale')).toBe(p.locale);
          expect(tag(html, 'name', 'twitter:card')).toBe('summary_large_image');
          expect(tag(html, 'property', 'og:image:alt')).toBeTruthy();
          for (const lang of ['cs', 'en', 'x-default']) {
            expect(html).toContain(`hreflang="${lang}"`);
          }
          expect(tag(html, 'property', 'og:image')).toBe(`${url}og.png`);
          const image = await request.get(`${p.path}og.png`);
          expect(image.headers()['content-type']).toBe('image/png');
          const png = Buffer.from(await image.body());
          expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);

          await page.goto(p.path);
          await expect(page).toHaveURL(new RegExp(`(?:en/)?app/#${p.route}$`));
          await expect(page).toHaveTitle(p.title);
          await expect(page.locator('#app h1').first()).toBeVisible();
        });
    }
  });
}

test('the app\'s own head carries a link preview', async ({ request }) => {
  const html = await (await request.get('app/')).text();
  expect(tag(html, 'property', 'og:url')).toMatch(/^https:\/\/.+\/app\/$/);
  expect(tag(html, 'property', 'og:image')).toMatch(/\/og\/og\.png$/);
  expect(tag(html, 'name', 'twitter:card')).toBe('summary_large_image');
});
