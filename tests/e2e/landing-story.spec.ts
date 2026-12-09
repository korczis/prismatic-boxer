import { BUILD_DOMAIN } from '../../src/landing/render';
import { featureGroups } from '../../src/landing/showcase';
import { routeOf } from '../../src/ui/routes';
import { axeOn } from './axe';
import { cardFindings } from './cards';
import { expect, test } from './fixtures';
import { THEMES } from './mobile-first';

// The landing's feature grid (#funkce) and engineering section (#jak-je-postaveny), both derived
// from the repository at build time, judged in a real Chromium at a phone's and a desktop's width
// in both themes: accessible, no sideways scroll, every card one working link into the app, and
// every section's call to action thumb-sized and leading where it says.

const SECTIONS = ['#funkce', '#jak-je-postaveny'] as const;
const WIDTHS = [360, 1280] as const;
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const groups = featureGroups();
const cardsIn = {
  '#funkce': groups.filter((g) => g.id !== BUILD_DOMAIN).flatMap((g) => g.features).length,
  '#jak-je-postaveny': groups.find((g) => g.id === BUILD_DOMAIN)?.features.length ?? 0,
};

test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'these tests set their own widths');
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

for (const theme of THEMES) {
  for (const width of WIDTHS) {
    test(`the feature grid and how BoxER is built, at ${width} px, ${theme}`, async ({ page }) => {
      test.setTimeout(180_000);
      test.skip(process.env.LANDING_ONLY === '1', 'the landing-only build has no app/');
      await page.addInitScript((t) => localStorage.setItem('color-theme', t), theme);
      await page.setViewportSize({ width, height: 900 });
      await page.goto('./');
      await expect(page.locator('html')).toHaveClass(theme === 'dark' ? /dark/ : /^(?!.*dark)/);
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      for (const root of SECTIONS) {
        await page.locator(root).scrollIntoViewIfNeeded();
        const r = await cardFindings(page, root);
        expect(r.findings, root).toEqual([]);
        expect(r.cards, root).toBe(cardsIn[root]);
      }
      const scroll = await page.evaluate(() => [document.documentElement.scrollWidth,
        document.documentElement.clientWidth]);
      expect(scroll[0]).toBeLessThanOrEqual(scroll[1]);
      const axe = await (await axeOn(page)).include(SECTIONS[0]).include(SECTIONS[1])
        .withTags(TAGS).analyze();
      expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`))
        .toEqual([]);
      // Every call to action takes a thumb; on a phone a section's takes the whole width.
      const ctas = await page.locator('main [data-cta]').evaluateAll((as) => as.map((a) => {
        const r = a.getBoundingClientRect();
        const box = a.parentElement!.getBoundingClientRect();
        return { id: (a as HTMLElement).dataset.cta!, w: r.width, h: r.height, row: box.width };
      }));
      expect(ctas.length).toBeGreaterThan(15);
      for (const c of ctas) {
        expect(c.h, c.id).toBeGreaterThanOrEqual(48);
        expect(c.w, c.id).toBeGreaterThanOrEqual(48);
      }
      if (width < 640) {
        const own = ctas.filter((x) => !['hero', 'teaser', 'algoglyph', 'final'].includes(x.id));
        for (const c of own) {
          expect(c.w, `${c.id} fills its row`).toBeGreaterThanOrEqual(c.row - 1);
        }
      }
    });
  }
}

test('every call to action leads where it says', async ({ page, request, flushCoverage }) => {
  test.setTimeout(120_000);
  test.skip(process.env.LANDING_ONLY === '1', 'the landing-only build has no app/');
  await page.goto('./');
  const links = await page.locator('main [data-cta]').evaluateAll((as) => as.map((a) => ({
    id: (a as HTMLElement).dataset.cta!, raw: a.getAttribute('href')!,
    href: (a as HTMLAnchorElement).href })));
  const here = new URL(page.url());
  const dead: string[] = [];
  for (const l of links) {
    const url = new URL(l.href);
    if (url.origin !== here.origin) continue;
    if (l.raw.startsWith('#')) {
      if (await page.locator(l.raw).count() !== 1) dead.push(`${l.id}: ${l.raw}`);
    } else if (url.pathname.endsWith('/app/') && url.hash) {
      if (!routeOf(url.hash)) dead.push(`${l.id}: ${url.hash}`);
    } else if (!(await request.get(l.href)).ok()) dead.push(`${l.id}: ${l.href}`);
  }
  expect(dead).toEqual([]);
  // The primary one starts a training with the camera, a card opens its place in the app.
  await flushCoverage();
  await page.getByTestId('cta-features').click();
  await expect(page).toHaveURL(/\/app\/#\/trenink\?mode=auto&src=camera$/);
  await page.goto('./');
  await flushCoverage();
  await page.getByTestId('feature-card-exercise-guides').click();
  await expect(page).toHaveURL(/\/app\/#\/navody$/);
  await expect(page.locator('main h1').first()).toBeVisible();
  // A section's call to action inside the page lands on its section.
  await page.goto('./');
  await page.getByTestId('cta-pipeline').click();
  await expect(page).toHaveURL(/#jak-je-postaveny$/);
  await expect(page.locator('#jak-je-postaveny-title')).toBeInViewport();
});

test('the numbers state where they were counted, and the records are one tap away', async ({
  page, flushCoverage,
}) => {
  await page.goto('./');
  const stats = page.locator('[data-testid="build-stats"] [data-stat]');
  await expect(stats).toHaveCount(8);
  for (const s of await stats.all()) {
    await expect(s.locator('[data-source]')).toHaveCount(1);
    expect(Number(await s.getAttribute('data-value'))).toBeGreaterThan(0);
  }
  await flushCoverage();
  await page.getByTestId('cta-build').click();
  await expect(page).toHaveURL(/\/projekt\/$/);
  await expect(page.locator('#f-wasm-kernel')).toBeAttached();
});
