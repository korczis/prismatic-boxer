import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { VIEW_MOTIONS } from '../../src/landing/controls';
import { plannedTotals } from '../../src/landing/control';
import {
  ALGOGLYPH_TAKEN, ALGOGLYPH_URL, FAMILY, PLATES, plateTitle, plateUrl, SHARED,
} from '../../src/landing/family';
import { LAB_CHARTS } from '../../src/landing/lab';
import { MOTIONS } from '../../src/landing/motions';
import { pipelineLabel } from '../../src/landing/pipeline';
import { PROJECT_SECTIONS, projectData } from '../../src/landing/project';
import {
  BUILD_DOMAIN, landingSections, NAV_PRIMARY, programmeFamilies,
} from '../../src/landing/render';
import { featureGroups, landingBlock, uploadCalls } from '../../src/landing/showcase';
import { num, REPO_URL, SCRIPTED, sourceUrl, STORY } from '../../src/landing/story';
import { tileGroups, tiles } from '../../src/landing/tiles';
import { circleVitals, elbowVitals } from '../../src/landing/vitals';
import { PROGRAMME } from '../../src/postpartum/programme';
import { countWord, EXERCISE_NAME } from '../../src/ui/labels';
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
  test.setTimeout(180_000);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('./');
  for (const m of MOTIONS) {
    await page.getByTestId(`motion-${m.id}`).click();
    await expect(page.getByTestId(`motion-${m.id}`)).toHaveAttribute('aria-pressed', 'true');
    await expect(page).toHaveURL(new RegExp(`motion=${m.id}`));
    // The app's own coach recognises what the athlete does and counts it.
    if (m.id === 'faults') continue;
    await expect(page.getByTestId('sim-detected'), m.id).toHaveText(m.label, { timeout: 15_000 });
    await expect.poll(() => page.getByTestId('hero-count').getAttribute('data-count')
      .then(Number), { message: m.id, timeout: 20_000 }).toBeGreaterThan(0);
  }
  await page.locator('#laborator').scrollIntoViewIfNeeded();
  await expect(page.getByTestId('lab-charts').locator('[data-lab-chart]'))
    .toHaveCount(LAB_CHARTS.length);
  for (const m of MOTIONS) {
    await page.getByTestId(`lab-motion-${m.id}`).click();
    await expect(page.getByTestId(`lab-motion-${m.id}`)).toHaveAttribute('aria-pressed', 'true');
    await expect(page).toHaveURL(new RegExp(`lab=${m.id}`));
    // The laboratory runs the real coach over it: what it counted is in the actions chart.
    const actions = page.getByTestId('lab-actions');
    await expect(actions).toHaveAttribute('data-params', new RegExp(`^${m.id},`));
    await expect.poll(() => actions.getAttribute('data-count').then(Number), { message: m.id })
      .toBeGreaterThan(0);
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
  await expect(page.locator('li[data-testid^="station-"]')).toHaveCount(STORY.chart.length);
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

test('every station of the chart leads to the place in the app it describes', async ({
  page,
}) => {
  // Audit item #7 (plan I071).
  test.setTimeout(120_000);
  await page.goto('./');
  for (const c of STORY.chart) {
    await expect(page.getByTestId(`station-${c.id}`).locator('a[href*="app/#/"]'), c.id)
      .not.toHaveCount(0);
  }
  for (const c of STORY.chart) {
    await page.goto('./');
    await expect(page.getByTestId(`station-open-${c.id}`)).toHaveAttribute('href',
      new RegExp(`app/${c.app.replace(/[?#&]/g, '\\$&')}$`));
    await follows(page, `station-open-${c.id}`);
  }
});

test('the stations quote the numbers of the default routine and every exercise', async ({
  page,
}) => {
  // Audit items #3 and #7 (plans I068, I071): no number or exercise list is typed.
  await page.goto('./');
  const t = plannedTotals();
  const report = page.getByTestId('station-propousteci-zprava');
  for (const part of [`${num(t.workS)} s`, `${num(t.restS)} s`, t.reps, `${t.sets} `]) {
    await expect(report).toContainText(part);
  }
  await expect(page.getByTestId('station-osetreni'))
    .toContainText(t.order.map((e) => EXERCISE_NAME[e]).join(' → '));
  const triage = (await page.getByTestId('station-triaz').innerText()).toLowerCase();
  const description = (await page.locator('meta[name="description"]').getAttribute('content'))!
    .toLowerCase();
  for (const e of EXERCISES) {
    expect(triage, e).toContain(EXERCISE_NAME[e].toLowerCase());
    expect(description, e).toContain(EXERCISE_NAME[e].toLowerCase());
  }
  // The diagnosis names the scripted analysers, and where the phone stands is the guides'.
  const diagnosis = (await page.getByTestId('station-diagnoza').innerText()).toLowerCase();
  for (const e of SCRIPTED) expect(diagnosis, e).toContain(EXERCISE_NAME[e].toLowerCase());
  const phone = STORY.faq.find((f) => 'link' in f && f.link?.path === 'src/guides/catalogue.ts')!;
  await expect(page.locator('#faq')).toContainText(phone.a);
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
    await expect(p.locator('svg')).toHaveAttribute('aria-label', pipelineLabel());
    for (const s of steps) {
      await expect(p.locator(`a:has([data-step="${s.id}"])`)).toHaveAttribute('href',
        new RegExp(`app/${s.app.replace(/[?#&]/g, '\\$&')}$`));
    }
  }
  // The code of each station stands under the figure.
  const sources = page.getByTestId('pipeline-sources').locator('a[data-source]');
  await expect(sources).toHaveCount(steps.length);
  for (const [i, s] of steps.entries()) {
    await expect(sources.nth(i)).toHaveAttribute('href', sourceUrl(s.path));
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

test('the pipeline says as many stations as it draws, and names each of them', async ({
  page,
}) => {
  // Audit item #5 (plan I070).
  await page.goto('./');
  const steps = STORY.pipeline.steps;
  await expect(page.getByTestId('pipeline-lead')).toContainText(String(steps.length));
  for (const id of ['pipeline-h', 'pipeline-v']) {
    const label = await page.getByTestId(id).locator('svg').getAttribute('aria-label');
    for (const s of steps) expect(label!.toLowerCase(), s.id).toContain(s.name.toLowerCase());
  }
});

test('every station of the pipeline opens its place in the app, at both widths', async ({
  page,
}) => {
  // Plan I070: a box leads into the product, never only to GitHub.
  test.setTimeout(120_000);
  for (const [width, id] of [[1280, 'pipeline-h'], [390, 'pipeline-v']] as const) {
    await page.setViewportSize({ width, height: 900 });
    for (const s of STORY.pipeline.steps) {
      await page.goto('./#technika');
      const node = page.getByTestId(id).locator(`a[data-step-link="${s.id}"]`);
      await node.scrollIntoViewIfNeeded();
      await node.click();
      await expect(page, s.id).toHaveURL(/\/app\/#\//);
      await expect(page.locator('h1').first(), s.id).toBeVisible();
    }
  }
});

test('the tech list names the Rhai scripts and the version each part stands on', async ({
  page,
}) => {
  // Audit item #6 (plan I070): the analysers are scripts now, and every graph is not a picture.
  const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as {
    devDependencies: Record<string, string>;
  };
  await page.goto('./');
  const tech = page.getByTestId('tech');
  await expect(tech.locator('[data-tech="content/exercises"] a[data-source]'))
    .toHaveAttribute('href', sourceUrl('content/exercises'));
  await expect(tech.locator('[data-tech="content/exercises"]'))
    .toContainText(String(SCRIPTED.length));
  for (const x of STORY.tech.items.filter((i) => i.pkg)) {
    await expect(tech.locator(`[data-pkg="${x.pkg}"]`))
      .toHaveText(`${x.pkg} ${pkg.devDependencies[x.pkg!]}`);
  }
  await expect(page.getByTestId('explainer').locator('a[data-source="content/exercises"]'))
    .toHaveCount(1);
});

test('the vital signs say the counts their charts draw', async ({ page }) => {
  // Audit item #15 (plan I073).
  await page.goto('./');
  const reps = elbowVitals().reps.length;
  await expect(page.getByTestId('chart-elbow')).toHaveAttribute('aria-label',
    new RegExp(countWord('pushups', reps)));
  const turns = circleVitals().circles;
  const label = (await page.getByTestId('chart-circles').getAttribute('aria-label'))!;
  expect(label).toContain(`${turns.filter((c) => c.direction === 'forward').length} `);
  expect(label).toContain(`${turns.filter((c) => c.direction === 'backward').length} `);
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
  // The figure and the FAQ name the family from its registry, each name in the FAQ a link.
  const alt = (await page.locator('#prismatic img[alt]').first().getAttribute('alt'))!;
  for (const x of FAMILY) {
    expect(alt, x.id).toContain(x.name);
    await expect(page.getByTestId(`faq-family-${x.id}`)).toHaveAttribute('href', x.url);
    await expect(page.getByTestId(`faq-family-${x.id}`)).toHaveText(x.name);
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

test('each feature of the project page leads to the place it opens in the app', async ({
  page,
}) => {
  // Audit item #12 (plan I072).
  await page.goto('./projekt/');
  const opening = featureGroups().flatMap((g) => g.features).filter((f) => f.opens
    .startsWith('app/'));
  expect(opening.length).toBeGreaterThan(0);
  for (const f of opening) {
    await expect(page.getByTestId(`feature-${f.id}`).locator('a[href*="app/#/"]'), f.id)
      .toHaveCount(1);
    await expect(page.getByTestId(`feature-open-${f.id}`)).toHaveAttribute('href',
      new RegExp(`${f.opens.replace(/[?#&]/g, '\\$&')}$`));
  }
  // A feature used on the project page itself has no app link.
  for (const r of projectData().features) {
    if (!(landingBlock(r.body).Opens ?? '').startsWith('app/')) {
      await expect(page.getByTestId(`feature-open-${String(r.meta.id)}`)).toHaveCount(0);
    }
  }
  await follows(page, `feature-open-${opening[0].id}`);
});

test('the navbar reaches every section of the landing', async ({ page }) => {
  // Audit item #17 (plan I073): the links are the page's sections, read from it.
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('./');
  const sections = await page.locator('main section[id]').evaluateAll((s) => s.map((x) => x.id));
  expect(sections).toEqual(landingSections());
  const linked = await page.locator('#nav-menu a[href^="#"]').evaluateAll((as) =>
    as.map((a) => a.getAttribute('href')!.slice(1)));
  expect(sections.filter((s) => !linked.includes(s))).toEqual([]);
  for (const id of sections) {
    await page.goto('./');
    const primary = (NAV_PRIMARY as readonly string[]).includes(id);
    if (!primary) await page.getByTestId('nav-more').click();
    const link = page.locator(`#nav-menu a[data-section="${id}"]`);
    await expect(link, id).toBeVisible();
    await link.click();
    await expect(page).toHaveURL(new RegExp(`#${id}$`));
    await expect(page.locator(`#${id}`), id).toBeInViewport({ ratio: 0.01 });
  }
});

test('the hero can show every exercise the coach recognises', async ({ page }) => {
  // Audit item #3 (plan I068).
  await page.goto('./');
  const offered = await page.locator('[data-testid^="motion-"]').evaluateAll((b) =>
    b.map((x) => (x as HTMLElement).dataset.testid!.slice(7)));
  for (const e of EXERCISES) expect(offered, e).toContain(e);
});

test('every algoglyph plate leads to the app rows it explains', async ({ page }) => {
  // Audit item #10 (plan I072): its `about` rows, each an entity page; a plate that explains no
  // row, the place where its subject is used. The count says the day its snapshot was taken.
  await page.goto('./');
  for (const p of PLATES) {
    const about = page.getByTestId(`plate-about-${p.id}`).locator('a');
    await expect(about, p.id).toHaveCount(p.about.length + (p.app ? 1 : 0));
    for (const r of p.about) {
      await expect(about.and(page.locator(`[data-about="${r.kind}/${r.id}"]`)), p.id)
        .toHaveAttribute('href', new RegExp(`app/#/k/${r.kind}/${r.id}$`));
    }
  }
  await expect(page.getByTestId('algoglyph-live')).toContainText(ALGOGLYPH_TAKEN);
  const first = PLATES.find((p) => p.about.length)!;
  await page.getByTestId(`plate-about-${first.id}`).locator('a').first().click();
  await expect(page).toHaveURL(/\/app\/#\/k\//);
  await expect(page.locator('main h1').first()).toBeVisible();
});

test('every number of the teaser leads to where it was counted', async ({ page }) => {
  // Audit item #11 (plan I072): each number a link into the app; the uploads counted by the build.
  await page.goto('./');
  const stats = page.getByTestId('teaser').locator('dd, [data-stat]');
  expect(await stats.count()).toBe(STORY.teaser.stats.length);
  for (const s of await stats.all()) await expect(s.locator('xpath=ancestor-or-self::a')).toHaveCount(1);
  await expect(page.getByTestId('teaser-uploads')).toHaveAttribute('data-value',
    String(uploadCalls()));
  for (const x of STORY.teaser.stats) {
    await page.goto('./');
    await follows(page, `teaser-${x.id}`);
  }
});

test('every style of Po porodu opens the programme filtered by it', async ({ page }) => {
  // Audit item #18 (plan I072).
  test.setTimeout(120_000);
  await page.goto('./');
  const pills = page.getByTestId('landing-postpartum').locator('ul > li');
  const styles = [...new Set(Object.values(PROGRAMME.moves).map((m) => m.style))];
  await expect(pills).toHaveCount(styles.length);
  for (const p of await pills.all()) await expect(p.locator('a[href*="po-porodu"]')).toHaveCount(1);
  for (const s of styles) {
    await page.goto('./');
    await page.getByTestId(`postpartum-style-${s}`).click();
    await expect(page).toHaveURL(new RegExp(`#/po-porodu\\?style=${s}$`));
    await expect(page.getByTestId('postpartum-style')).toHaveAttribute('data-style', s);
    const days = PROGRAMME.days.filter((d) => d.blocks.some((b) => PROGRAMME.moves[b.move].style
      === s));
    await expect(page.getByTestId('postpartum-day')).toHaveCount(days.length);
  }
  await page.getByTestId('postpartum-style-clear').click();
  await expect(page.getByTestId('postpartum-style')).toHaveCount(0);
  await expect(page.getByTestId('postpartum-day')).toHaveCount(PROGRAMME.days.length);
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
