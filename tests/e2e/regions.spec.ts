import type { Page } from '@playwright/test';
import { VIEW_MOTIONS } from '../../src/landing/controls';
import {
  ALGOGLYPH_URL, FAMILY, PLATES, plateTitle, plateUrl, SHARED,
} from '../../src/landing/family';
import { LAB_CHARTS } from '../../src/landing/lab';
import { MOTIONS } from '../../src/landing/motions';
import { PROJECT_SECTIONS, projectData } from '../../src/landing/project';
import { BUILD_DOMAIN, programmeFamilies } from '../../src/landing/render';
import { featureGroups } from '../../src/landing/showcase';
import { REPO_URL, sourceUrl, STORY } from '../../src/landing/story';
import { tileGroups, tiles } from '../../src/landing/tiles';
import { EXERCISES } from '../../src/vision/types';
import { expect, test } from './fixtures';

// The regions of the built site that no other spec reached (audit item #8; the section registry
// gate, scripts/gates/sections.mjs, refuses a region no spec names). Each is asserted for what
// it does: its controls work, its links lead where they say, its numbers are its data's. Every
// list here is read from the registry the page is rendered from, never typed. A test marked
// fixme asserts the truth the page does not yet tell, and names its audit item.

test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'these tests set their own widths');
  test.skip(process.env.LANDING_ONLY === '1', 'the landing-only build has no app/');
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

/** Clicks a link and proves it arrived: an in-page anchor scrolls to its element, any other
 *  address draws its page's heading. */
async function follows(page: Page, testid: string): Promise<void> {
  const link = page.getByTestId(testid);
  const raw = (await link.getAttribute('href'))!;
  await link.scrollIntoViewIfNeeded();
  await link.click();
  if (raw.startsWith('#')) {
    await expect(page).toHaveURL(new RegExp(`${raw}$`));
    await expect(page.locator(raw)).toBeInViewport({ ratio: 0.01 });
  } else {
    await expect(page).toHaveURL((u) => u.href === new URL(raw, page.url()).href
      || u.href.startsWith(new URL(raw, page.url()).href));
    await expect(page.locator('h1').first()).toBeVisible();
  }
}

test('the navbar opens the app, and on a phone its menu switches the background', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('./');
  await follows(page, 'nav-open');
  await expect(page).toHaveURL(/\/app\/#\/$/);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('./');
  await expect(page.getByTestId('nav-open')).toBeHidden();
  await expect(page.getByTestId('ambient-toggle-menu')).toBeHidden();
  await page.getByTestId('nav-menu-toggle').click();
  const toggle = page.getByTestId('ambient-toggle-menu');
  await expect(toggle).toBeVisible();
  const before = await page.evaluate(() => localStorage.getItem('boxer.ambient'));
  await toggle.click();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('boxer.ambient')))
    .not.toBe(before);
  await expect(page.getByTestId('ambient')).toBeHidden();
});

test('what BoxER can do: the count, the group pills and every card are the feature records', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const groups = featureGroups();
  const shown = groups.filter((g) => g.id !== BUILD_DOMAIN);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('./');
  const total = shown.reduce((n, g) => n + g.features.length, 0);
  await expect(page.getByTestId('features-count')).toHaveAttribute('data-count', String(total));
  await expect(page.getByTestId('features-count')).toContainText(String(total));
  for (const g of shown) {
    const pill = page.getByTestId(`features-group-${g.id}`);
    await expect(pill).toContainText(String(g.features.length));
    await pill.click();
    await expect(page).toHaveURL(new RegExp(`#funkce-${g.id}$`));
    const group = page.locator(`#funkce-${g.id}`);
    await expect(group).toBeInViewport({ ratio: 0.01 });
    for (const f of g.features) {
      await expect(group.getByTestId(`feature-card-${f.id}`)).toHaveCount(1);
    }
  }
  // The build domain's records stand under "how it is built", not among the features.
  const own = groups.find((g) => g.id === BUILD_DOMAIN)?.features ?? [];
  expect(own.length).toBeGreaterThan(0);
  for (const f of own) {
    await expect(page.locator('#jak-je-postaveny').getByTestId(`feature-card-${f.id}`))
      .toHaveCount(1);
  }
  // A card opens the place its record names.
  const first = shown[0].features[0];
  await page.getByTestId(`feature-card-${first.id}`).click();
  await expect(page).toHaveURL(new RegExp(`${first.opens.replace(/[?#]/g, '\\$&')}$`));
  await expect(page.locator('h1').first()).toBeVisible();
});

test('the programmes are the plan catalogue by family, each pill opening its plan', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.goto('./');
  const box = page.getByTestId('programmes');
  const families = programmeFamilies();
  await expect(box.locator('[data-family]')).toHaveCount(families.length);
  for (const f of families) {
    const pills = box.locator(`[data-family="${f.id}"] a[data-plan]`);
    await expect(pills).toHaveCount(f.plans.length);
    await expect(pills).toHaveText(f.plans.map((p) => p.name));
  }
  const plan = families[0].plans[0];
  await box.locator(`a[data-plan="${plan.id}"]`).click();
  await expect(page).toHaveURL(new RegExp(`#/plany\\?plan=${plan.id}$`));
  await expect(page.locator('main')).toContainText(plan.name);
});

test('the framing check, the method and the cards explain themselves behind one tap', async ({
  page,
}) => {
  await page.goto('./');
  // The navbar reaches the framing check.
  await page.locator('#nav-menu a[href="#zaber"]').first().evaluate((a) => (a as HTMLElement)
    .click());
  await expect(page).toHaveURL(/#zaber$/);
  await expect(page.locator('#zaber')).toBeInViewport({ ratio: 0.01 });
  for (const id of ['framing-how', 'framing-advice-guide', 'framing-limits', 'method-how',
    'method-limits', 'cards-help']) {
    const more = page.getByTestId(id);
    await expect(more, id).not.toHaveAttribute('open', '');
    await more.locator('summary').click();
    await expect(more, id).toHaveAttribute('open', '');
    const body = more.locator('summary + div');
    await expect(body, id).toBeVisible();
    await expect(body, id).not.toBeEmpty();
  }
  // The sample states its three figures and the stage the recognition has reached.
  const sample = page.getByTestId('sample');
  await expect(sample.locator('dd')).toHaveCount(3);
  for (const dd of await sample.locator('dd').all()) await expect(dd).not.toBeEmpty();
});

test('the virtual camera takes every motion it offers', async ({ page }) => {
  await page.goto('./');
  const vf = page.getByTestId('viewfinder');
  await vf.scrollIntoViewIfNeeded();
  const controls = page.getByTestId('vf-controls');
  await expect(controls).toBeVisible();
  for (const m of VIEW_MOTIONS) {
    await page.getByTestId(`vf-motion-${m.id}`).click();
    await expect(page.getByTestId(`vf-motion-${m.id}`)).toHaveAttribute('aria-pressed', 'true');
    await expect(vf).toHaveAttribute('data-params', new RegExp(`^${m.id},`));
    await expect(page).toHaveURL(new RegExp(`vf=${m.id}`));
  }
});

test('the hero and the laboratory take every motion of the picker', async ({ page }) => {
  await page.goto('./');
  for (const m of MOTIONS) {
    await page.getByTestId(`motion-${m.id}`).click();
    await expect(page.getByTestId(`motion-${m.id}`)).toHaveAttribute('aria-pressed', 'true');
    await expect(page).toHaveURL(new RegExp(`motion=${m.id}`));
  }
  await page.locator('#laborator').scrollIntoViewIfNeeded();
  await expect(page.getByTestId('lab-charts').locator('[data-lab-chart]'))
    .toHaveCount(LAB_CHARTS.length);
  for (const m of MOTIONS) {
    await page.getByTestId(`lab-motion-${m.id}`).click();
    await expect(page.getByTestId(`lab-motion-${m.id}`)).toHaveAttribute('aria-pressed', 'true');
    await expect(page).toHaveURL(new RegExp(`lab=${m.id}`));
  }
});

test('every live card opens its page, and its settings unfold in the address', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const all = tiles();
  await page.goto('./');
  await page.locator('#cviky').scrollIntoViewIfNeeded();
  await expect(page.locator('#cviky')).toHaveAttribute('data-ready', 'true');
  for (const g of tileGroups(all)) {
    await page.getByTestId(`cards-group-${g.id}`).click();
    for (const t of all.filter((x) => x.group === g.id)) {
      // Every card is the page of its own row.
      await expect(page.getByTestId(`card-${t.id}`)).toHaveAttribute('href',
        new RegExp(`app/#/k/[a-z-]+/${t.id.replace(/[-]/g, '\\-')}$`));
      const set = page.getByTestId(`card-set-${t.id}`);
      await set.click();
      await expect(set).toHaveAttribute('aria-expanded', 'true');
      await expect(page.locator(`#panel-${t.id}`)).toBeVisible();
      await expect(page).toHaveURL(new RegExp(`card=${t.id}`));
    }
  }
  // A card opens its page in the app.
  const first = all[0];
  await page.getByTestId(`cards-group-${first.group}`).click();
  await page.getByTestId(`card-${first.id}`).click();
  await expect(page).toHaveURL(new RegExp(`#/k/[a-z-]+/${first.id}$`));
  await expect(page.locator('main h1').first()).toBeVisible();
});

test('every call to action of a section leads where it says', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto('./');
  const ids = await page.locator('main a[data-testid^="cta-"]').evaluateAll((as) =>
    as.map((a) => (a as HTMLElement).dataset.testid!.replace(/^cta-/, '')));
  // Every section with a next step has one: more than the hero's and the closing one.
  expect(ids.length).toBeGreaterThan(15);
  for (const id of ids) {
    await page.goto('./');
    await follows(page, `cta-${id}`);
  }
});

test('the six stations of the chart are the story\'s, each with its sources', async ({
  page,
}) => {
  await page.goto('./');
  await expect(page.locator('[data-testid^="station-"]')).toHaveCount(STORY.chart.length);
  for (const c of STORY.chart) {
    const station = page.getByTestId(`station-${c.id}`);
    await expect(station.locator('h3')).toHaveText(c.title);
    await expect(station.locator('ul > li')).toHaveCount(c.points.length);
    const sources = station.locator('a[data-source]');
    await expect(sources).toHaveCount(c.links.length);
    for (const [i, l] of c.links.entries()) {
      await expect(sources.nth(i)).toHaveAttribute('href', sourceUrl(l.path));
    }
  }
});

test.fixme('every station of the chart leads to the place in the app it describes', async ({
  page,
}) => {
  // Audit item #7: each station links only to GitHub, never to the camera, the exercise or
  // fault pages, the routine, the history or the settings it describes.
  await page.goto('./');
  for (const c of STORY.chart) {
    await expect(page.getByTestId(`station-${c.id}`).locator('a[href*="app/#/"]'), c.id)
      .not.toHaveCount(0);
  }
});

test('the pipeline draws the story\'s steps at every width, and the explainer is its prose', async ({
  page,
}) => {
  const steps = STORY.pipeline.steps;
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('./');
  await page.locator('#technika').scrollIntoViewIfNeeded();
  const wide = page.getByTestId('pipeline-h');
  const narrow = page.getByTestId('pipeline-v');
  await expect(wide).toBeVisible();
  await expect(narrow).toBeHidden();
  for (const p of [wide, narrow]) {
    await expect(p.locator('[data-step]')).toHaveCount(steps.length);
    await expect(p.locator('svg')).toHaveAttribute('aria-label', STORY.pipeline.label);
    for (const s of steps.filter((x) => x.path)) {
      await expect(p.locator(`a:has([data-step="${s.id}"])`)).toHaveAttribute('href',
        sourceUrl(s.path!));
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(narrow).toBeVisible();
  await expect(wide).toBeHidden();
  const explainer = page.getByTestId('explainer');
  await expect(explainer.locator('p')).toHaveCount(STORY.pipeline.prose.length);
  for (const [i, para] of STORY.pipeline.prose.entries()) {
    const links = para.filter((r) => typeof r !== 'string');
    await expect(explainer.locator('p').nth(i).locator('a')).toHaveCount(links.length);
  }
});

test.fixme('the pipeline says as many stations as it draws, and names each of them', async ({
  page,
}) => {
  // Audit item #5: the lead says "Pět stanic" while six are drawn, and the figure's label
  // names five of them, leaving out the kernel.
  await page.goto('./');
  const label = await page.getByTestId('pipeline-h').locator('svg').getAttribute('aria-label');
  for (const s of STORY.pipeline.steps) {
    expect(label!.toLowerCase(), s.id).toContain(s.name.toLowerCase());
  }
});

test('the showcase section holds the carousel', async ({ page }) => {
  await page.goto('./#ukazky');
  await expect(page.locator('#ukazky h2')).toBeVisible();
  await expect(page.locator('#ukazky').getByTestId('carousel')).toBeVisible();
});

test('how BoxER is built: its pillars, the commit it was counted at, its repository', async ({
  page, request,
}) => {
  await page.goto('./');
  const ids = await page.locator('#jak-je-postaveny article[data-testid^="pillar-"]')
    .evaluateAll((as) => as.map((a) => (a as HTMLElement).dataset.testid!.slice(7)));
  expect(ids.length).toBeGreaterThan(0);
  for (const id of ids) {
    const pillar = page.getByTestId(`pillar-${id}`);
    await expect(pillar.locator('h3')).not.toBeEmpty();
    // Every pillar names the files and rules that hold it up.
    await expect(pillar.locator('a').first()).toHaveAttribute('href', /^https:\/\//);
  }
  await expect(page.getByTestId('build-majordomus')).toHaveAttribute('href',
    'https://majordomus.dev/');
  await expect(page.getByTestId('build-repo')).toHaveAttribute('href', REPO_URL);
  // The numbers were counted at the commit this build serves.
  const sha = (await (await request.get('revision.txt')).text()).trim();
  const commit = page.getByTestId('build-counted').locator('a');
  if (/^[0-9a-f]{40}$/.test(sha)) {
    await expect(commit).toHaveAttribute('href', `${REPO_URL}/commit/${sha}`);
    await expect(commit).toHaveText(sha.slice(0, 7));
  } else await expect(commit).toHaveCount(0);
});

test('the family, what BoxER shares with it, and the algoglyph plates', async ({ page }) => {
  await page.goto('./');
  const names = Object.fromEntries(FAMILY.map((x) => [x.id, x.name]));
  for (const x of FAMILY) {
    const card = page.getByTestId(`family-${x.id}`);
    await expect(card.locator('h3')).toHaveText(x.name);
    await expect(card.getByTestId(`family-site-${x.id}`)).toHaveAttribute('href', x.url);
    await expect(card.locator(`a[href="${x.source}"]`)).toHaveCount(1);
    await expect(page.getByTestId(`footer-family-${x.id}`)).toHaveAttribute('href', x.url);
  }
  await expect(page.locator('[data-testid^="shared-"]')).toHaveCount(SHARED.length);
  for (const x of SHARED) {
    const item = page.getByTestId(`shared-${x.id}`);
    await expect(item).toContainText(names[x.from]);
    await expect(item.locator('a[data-source]')).toHaveAttribute('href', sourceUrl(x.path));
  }
  await expect(page.getByTestId('algoglyph-visit')).toHaveAttribute('href', ALGOGLYPH_URL);
  for (const p of PLATES) {
    const plate = page.getByTestId(`plate-${p.id}`);
    await expect(plate.locator('h3')).toHaveText(plateTitle(p.id));
    await expect(plate.getByTestId(`plate-link-${p.id}`)).toHaveAttribute('href', plateUrl(p.id));
  }
});

test('the questions on admission are the story\'s, and the footer leads on', async ({ page }) => {
  await page.goto('./');
  const faq = page.locator('#faq');
  await expect(faq.locator('h3')).toHaveText(STORY.faq.map((f) => f.q));
  await expect(faq.locator('a[data-source]'))
    .toHaveCount(STORY.faq.filter((f) => 'link' in f && f.link).length);
  await expect(page.getByTestId('footer-github')).toHaveAttribute('href', REPO_URL);
  await follows(page, 'footer-project');
  await expect(page).toHaveURL(/\/projekt\/$/);
});

test('the project page: the sidebar counts and reaches each section, each record its card', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const d = projectData();
  const id = (r: { meta: Record<string, string | string[]> }) => String(r.meta.id);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('./projekt/');
  for (const f of d.features) await expect(page.getByTestId(`feature-${id(f)}`)).toHaveCount(1);
  for (const a of d.adrs) await expect(page.getByTestId(`adr-${id(a)}`)).toHaveCount(1);
  const own = d.rules.filter((r) => d.source(r.path) === 'project');
  for (const r of own) await expect(page.getByTestId(`rule-${id(r)}`)).toHaveCount(1);
  for (const k of d.knowledge) {
    await expect(page.getByTestId(`knowledge-${id(k)}`)).toHaveCount(1);
  }
  const counts: Record<string, number> = {
    funkce: d.features.length, rozhodnuti: d.adrs.length, pravidla: d.rules.length,
    znalosti: d.knowledge.length,
  };
  for (const [section] of PROJECT_SECTIONS) {
    const link = page.getByTestId(`sidebar-${section}`);
    if (counts[section] !== undefined) await expect(link).toContainText(String(counts[section]));
    await follows(page, `sidebar-${section}`);
  }
});

test.fixme('each feature of the project page leads to the place it opens in the app', async ({
  page,
}) => {
  // Audit item #12: the cards link GitHub, the ADRs and the rules, never the app place the
  // landing's card of the same record opens.
  await page.goto('./projekt/');
  for (const f of featureGroups().flatMap((g) => g.features)) {
    if (!f.opens.startsWith('app/')) continue;
    await expect(page.getByTestId(`feature-${f.id}`).locator('a[href*="app/#/"]'), f.id)
      .toHaveCount(1);
  }
});

test.fixme('the navbar reaches every section of the landing', async ({ page }) => {
  // Audit item #17: seven hand-typed anchors; the vital signs, the news, Po porodu, how it is
  // built, the family and algoglyph cannot be reached from the navbar.
  await page.goto('./');
  const sections = await page.locator('main section[id]').evaluateAll((s) => s.map((x) => x.id));
  const linked = await page.locator('#nav-menu a[href^="#"]').evaluateAll((as) =>
    as.map((a) => a.getAttribute('href')!.slice(1)));
  expect(sections.filter((s) => !linked.includes(s))).toEqual([]);
});

test.fixme('the hero can show every exercise the coach recognises', async ({ page }) => {
  // Audit item #3: the picker offers four hand-typed motions; squats, lunges, jumping jacks and
  // the plank are recognised but can be shown neither in the hero nor in the laboratory.
  await page.goto('./');
  const offered = await page.locator('[data-testid^="motion-"]').evaluateAll((b) =>
    b.map((x) => (x as HTMLElement).dataset.testid!.slice(7)));
  for (const e of EXERCISES) expect(offered, e).toContain(e);
});

test.fixme('every algoglyph plate leads to the app rows it explains', async ({ page }) => {
  // Audit item #10: a plate's `about` lists the rows it explains, but the landing renders no
  // link from a plate into the app.
  await page.goto('./');
  for (const p of PLATES) {
    await expect(page.getByTestId(`plate-${p.id}`).locator('a[href*="app/#/k/"]'), p.id)
      .not.toHaveCount(0);
  }
});

test.fixme('every number of the teaser leads to where it was counted', async ({ page }) => {
  // Audit item #11: the teaser's numbers are plain text, with no link into the app.
  await page.goto('./');
  const stats = page.getByTestId('teaser').locator('dd, [data-stat]');
  expect(await stats.count()).toBeGreaterThan(0);
  for (const s of await stats.all()) await expect(s.locator('xpath=ancestor-or-self::a')).toHaveCount(1);
});

test.fixme('every style of Po porodu opens the programme filtered by it', async ({ page }) => {
  // Audit item #18: the style pills are plain list items that lead nowhere.
  await page.goto('./');
  const pills = page.getByTestId('landing-postpartum').locator('ul > li');
  expect(await pills.count()).toBeGreaterThan(0);
  for (const p of await pills.all()) await expect(p.locator('a[href*="po-porodu"]')).toHaveCount(1);
});

test('the app shell: the camera button, the search and the install offer', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('./app/');
  await page.getByTestId('nav-camera').click();
  await expect(page).toHaveURL(/#\/trenink\?mode=auto&src=camera$/);
  await expect(page.locator('main h1').first()).toBeVisible();
  await page.goto('./app/');
  await page.getByTestId('search-open').click();
  await expect(page.getByTestId('search')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('search')).toBeHidden();
  const offer = page.getByTestId('install-offer');
  await expect(offer).toBeHidden();
  await page.evaluate(() => window.dispatchEvent(Object.assign(new Event('beforeinstallprompt'),
    { prompt: async () => undefined })));
  await expect(offer).toBeVisible();
});

test('the embed page names its technique for a reader and draws it', async ({ page }) => {
  await page.goto('./embed/?technique=hook');
  await expect(page.getByTestId('embed')).toHaveAttribute('data-ready', 'true');
  // The reader hears the technique the page title names.
  const technique = (await page.title()).split(' · ')[0];
  await expect(page.getByTestId('embed-title')).toContainText(technique);
  await expect(page.getByTestId('embed-stage').locator('*').first()).toBeAttached();
});
