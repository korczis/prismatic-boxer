import type { Locator, Page } from '@playwright/test';
import { EXERCISES } from '../../src/vision/types';
import { GAUGE_STILL_MS, INSIGHT } from '../../src/landing/insight';
import { STORY } from '../../src/landing/story';
import { tileGroups, tiles } from '../../src/landing/tiles';
import { expect, test } from './fixtures';

// Plan issue I040: the landing's live cards in a real browser (WebGL in software on CI), on the
// desktop and the phone project. Each card plays its motion through the shared 3D skeleton, has
// its own settings and address, and leads into the app. The card contract is cards.spec.ts.

const all = tiles();
const tile = (page: Page, id: string) => page.getByTestId(`tile-${id}`);
const skeleton = (card: Locator) => card.getByTestId('skeleton');
const time = (card: Locator) => skeleton(card).getAttribute('data-t').then(Number);
/** What a card's mounted view says of itself. */
const view = (card: Locator) => card.locator('boxer-skeleton').evaluate((e) => {
  const v = (e as unknown as { view: { info(): { speed: number; camera: { yaw: number;
    pitch: number } }; stage: { root: { scale: { x: number } } } } }).view;
  const i = v.info();
  return { speed: i.speed, yaw: Math.round(i.camera.yaw), pitch: Math.round(i.camera.pitch),
    mirrored: v.stage.root.scale.x < 0 };
});
const live = (card: Locator) => expect(card).toHaveAttribute('data-state', 'live', {
  timeout: 20_000 });
/** Every script the page loaded so far, in bytes of its body. */
const scripts = (page: Page) => page.evaluate(() => (performance.getEntriesByType('resource') as
  PerformanceResourceTiming[]).filter((r) => r.name.includes('/assets/') && /\.js$/.test(r.name))
  .map((r) => ({ name: r.name.replace(/^.*\//, ''), bytes: r.decodedBodySize,
    sent: r.encodedBodySize })));
const isRenderer = (s: { name: string }) => s.name.startsWith('view-');

test('three.js loads with the first card on screen, and only cards on screen are mounted', async ({
  page,
}, info) => {
  await page.goto('./', { waitUntil: 'networkidle' });
  const before = await scripts(page);
  expect(before.some(isRenderer)).toBe(false);
  await expect(page.locator('#cviky boxer-skeleton')).toHaveCount(0);
  const card = tile(page, all[0].id);
  await card.locator('[data-stage]').scrollIntoViewIfNeeded();
  await live(card);
  const after = await scripts(page);
  expect(after.some(isRenderer)).toBe(true);
  const sum = (l: typeof before, k: 'bytes' | 'sent') => Math.round(l.reduce((n, s) => n + s[k], 0)
    / 1024);
  console.log(`landing JS on ${info.project.name}: ${sum(before, 'bytes')} KiB (${
    sum(before, 'sent')} KiB sent) before the first 3D card, ${sum(after, 'bytes')} KiB (${
    sum(after, 'sent')} KiB sent) after it; first ${before.map((s) => s.name).join(' ')}; then ${
    after.slice(before.length).map((s) => s.name).join(' ')}`);
  const first = await time(card);
  await expect.poll(() => time(card), { timeout: 10_000 }).not.toBe(first);
  // A card that leaves the screen is dropped, its still remains.
  expect(await page.locator('#cviky boxer-skeleton').count()).toBeLessThan(EXERCISES.length);
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(card).toHaveAttribute('data-state', 'still');
  await expect(page.locator('#cviky boxer-skeleton')).toHaveCount(0);
  await expect(card.locator('[data-stage] > svg')).toBeAttached();
});

for (const width of [375, 1280]) {
  test(`several cards on a ${width} px screen draw through one WebGL context`, async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'desktop', 'this test sets its own widths');
    await page.setViewportSize({ width, height: 900 });
    // Counts what the browser hands out: every canvas, on the page or off it, with a context.
    await page.addInitScript(() => {
      const made = new Set<unknown>();
      (window as unknown as { webgl: Set<unknown> }).webgl = made;
      for (const C of [HTMLCanvasElement, OffscreenCanvas]) {
        const get = C.prototype.getContext as (...a: unknown[]) => unknown;
        C.prototype.getContext = function count(this: unknown, ...a: unknown[]) {
          const ctx = get.apply(this, a);
          if (ctx && String(a[0]).includes('webgl')) made.add(ctx);
          return ctx;
        } as never;
      }
    });
    const contexts = () => page.evaluate(() =>
      (window as unknown as { webgl: Set<unknown> }).webgl.size);
    await page.goto('./', { waitUntil: 'networkidle' });
    expect(await contexts()).toBe(0);
    for (const group of ['exercise', 'punch']) {
      await page.locator('#cviky').scrollIntoViewIfNeeded();
      await expect(page.locator('#cviky')).toHaveAttribute('data-ready', 'true');
      await page.getByTestId(`cards-group-${group}`).click();
      const shown = page.locator('#cviky [data-tile]:visible');
      // The second card's top at mid screen: the first one's picture is above it.
      await shown.nth(width < 640 ? 1 : 0).evaluate((e) => window.scrollTo({ behavior: 'instant',
        top: e.getBoundingClientRect().top + scrollY - innerHeight / 2 }));
      const several = width < 640 ? 2 : 3;
      for (let i = 0; i < several; i++) {
        const card = shown.nth(i);
        await expect(card.locator('[data-stage]')).toBeInViewport();
        await live(card);
        await expect(skeleton(card)).toHaveAttribute('data-renderer', 'webgl');
        await expect(skeleton(card)).toHaveAttribute('data-state', 'playing');
      }
      expect(await contexts()).toBe(1);
      // Kept in CI's evidence artefact, for a person to look at.
      await page.screenshot({ path: info.outputPath(`cviky-${group}-${width}.png`) });
    }
  });
}

test('a card takes its speed, view, side and stance, keeps them in the address, and leads into '
  + 'the app', async ({ page, flushCoverage }) => {
  await page.goto('./');
  await page.locator('#cviky').scrollIntoViewIfNeeded();
  await expect(page.locator('#cviky')).toHaveAttribute('data-ready', 'true');
  await page.getByTestId('cards-group-punch').click();
  await expect(page).toHaveURL(/\?cg=punch/);
  await expect(page.locator('#cviky [data-tile]:visible'))
    .toHaveCount(tileGroups(all).find((g) => g.id === 'punch')!.count);
  const card = tile(page, 'jab');
  await card.locator('[data-stage]').scrollIntoViewIfNeeded();
  await live(card);
  expect(await view(card)).toEqual({ speed: 0.5, yaw: 35, pitch: 10, mirrored: false });

  await page.getByTestId('card-set-jab').click();
  await expect(page.getByTestId('card-set-jab')).toHaveAttribute('aria-expanded', 'true');
  await expect(page).toHaveURL(/\?card=jab/);
  await page.getByTestId('card-speed').selectOption('0.25');
  await page.getByTestId('card-view').selectOption('side');
  await page.getByTestId('card-side').click();
  await expect(page.getByTestId('card-side')).toBeFocused();
  await page.getByTestId('card-stance').click();
  await expect(page).toHaveURL(/\?card=jab&cs=0\.25&cv=side&cd=right&ct=southpaw/);
  expect(await view(card)).toEqual({ speed: 0.25, yaw: 270, pitch: 5, mirrored: true });
  // Both switch back.
  await page.getByTestId('card-side').click();
  await page.getByTestId('card-stance').click();
  expect(await view(card)).toEqual({ speed: 0.25, yaw: 90, pitch: 5, mirrored: false });
  await page.getByTestId('card-play').click();
  await expect(skeleton(card)).toHaveAttribute('data-state', 'paused');
  await page.getByTestId('card-play').click();
  await expect(skeleton(card)).toHaveAttribute('data-state', 'playing');
  // A press between the controls changes nothing.
  await card.locator('[data-panel] p').click();
  await expect(page).toHaveURL(/\?card=jab&cs=0\.25&cv=side(#|$)/);

  // Closed, the card keeps its settings; its address opens it again as it was.
  const shared = page.url();
  await page.getByTestId('card-set-jab').click();
  await expect(card.locator('[data-panel]')).toBeHidden();
  await expect(page).not.toHaveURL(/card=/);
  await page.goto('about:blank');
  await page.goto(shared);
  await expect(card).toBeInViewport({ timeout: 10_000 });
  await live(card);
  await expect(page.getByTestId('card-view')).toHaveValue('side');
  expect(await view(card)).toMatchObject({ speed: 0.25, yaw: 90 });

  test.skip(process.env.LANDING_ONLY === '1', 'the landing-only build has no app/');
  await flushCoverage();
  await page.getByTestId('card-jab').click();
  await expect(page).toHaveURL(/app\/#\/k\/technique\/jab/);
  await expect(page.getByTestId('entity-page')).toHaveAttribute('data-kind', 'technique');
  await page.goBack();
  await flushCoverage();
  await page.getByTestId('card-guide').click();
  await expect(page.getByTestId('technique-guide')).toHaveAttribute('data-id', 'jab');
});

test('an exercise card has no stance, maximises, and Escape restores it', async ({ page }) => {
  await page.goto('./?card=squats&ct=southpaw&max=karta');
  const card = tile(page, 'squats');
  await expect(card).toHaveClass(/sim-max/, { timeout: 10_000 });
  await live(card);
  expect((await view(card)).mirrored).toBe(false);
  await expect(page.getByTestId('card-stance')).toHaveCount(0);
  // Only the maximised card is drawn, and its controls fit with it.
  await expect(page.locator('#cviky boxer-skeleton')).toHaveCount(1);
  await expect(page.getByTestId('card-max')).toBeInViewport();
  expect(await page.evaluate(() => document.body.style.overflow)).toBe('hidden');
  await page.keyboard.press('Escape');
  await expect(card).not.toHaveClass(/sim-max/);
  await expect(page.getByTestId('card-max')).toBeFocused();
  await expect(page).toHaveURL(/\?card=squats(#|$)/);
  expect(await page.evaluate(() => document.body.style.overflow)).toBe('');
  await page.getByTestId('card-max').click();
  await expect(page).toHaveURL(/max=karta/);
  // Closing the card leaves the full screen with it.
  await page.getByTestId('card-set-squats').click();
  await expect(card).not.toHaveClass(/sim-max/);
  expect(await page.evaluate(() => document.body.style.overflow)).toBe('');
});

test('one button stops every card and the gauge, and the address remembers it', async ({ page }) => {
  await page.goto('./?cg=defence#cviky');
  // Until the section is set up, the first visible card is an exercise.
  await expect(page.locator('#cviky')).toHaveAttribute('data-ready', 'true');
  const shown = page.locator('#cviky [data-tile]:visible');
  const card = shown.first();
  await card.locator('[data-stage]').scrollIntoViewIfNeeded();
  await live(card);
  await page.getByTestId('cards-motion').click();
  await expect(page.getByTestId('cards-motion')).toHaveText('Přehrát pohyb');
  await expect(page).toHaveURL(/cp=0/);
  await card.locator('[data-stage]').scrollIntoViewIfNeeded();
  await expect(skeleton(card)).toHaveAttribute('data-state', 'paused');
  const gauge = page.locator('[data-gauge]');
  await gauge.scrollIntoViewIfNeeded();
  const t = await gauge.getAttribute('data-t');
  await page.waitForTimeout(500);
  expect(await gauge.getAttribute('data-t')).toBe(t);
  await page.goto('about:blank');
  await page.goto('./?cg=defence&cp=0');
  await expect(page.locator('#cviky')).toHaveAttribute('data-ready', 'true');
  await expect(page.getByTestId('cards-motion')).toHaveText('Přehrát pohyb');
  await card.locator('[data-stage]').scrollIntoViewIfNeeded();
  await live(card);
  await expect(skeleton(card)).toHaveAttribute('data-state', 'paused');
  await page.getByTestId('cards-motion').click();
  await expect(page).not.toHaveURL(/cp=0/);
  await card.locator('[data-stage]').scrollIntoViewIfNeeded();
  await expect(skeleton(card)).toHaveAttribute('data-state', 'playing');
});

test('under reduced motion a card is a still without three.js until the person opens it', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('./');
  const card = tile(page, 'pushups');
  await card.locator('[data-stage]').scrollIntoViewIfNeeded();
  await expect(page.locator('#cviky')).toHaveAttribute('data-ready', 'true');
  await page.waitForTimeout(500);
  await expect(card).toHaveAttribute('data-state', 'still');
  expect((await scripts(page)).some(isRenderer)).toBe(false);
  await expect(card.locator('[data-stage] > svg')).toBeVisible();
  await page.getByTestId('card-set-pushups').click();
  await card.locator('[data-stage]').scrollIntoViewIfNeeded();
  await live(card);
  await expect(skeleton(card)).toHaveAttribute('data-state', 'paused');
  await page.getByTestId('card-play').click();
  await expect(skeleton(card)).toHaveAttribute('data-state', 'playing');
});

test('when the 3D code does not load, the stills stay and the page says why', async ({ page }) => {
  await page.route(/\/assets\/view-/, (route) => route.abort());
  await page.goto('./');
  const card = tile(page, all[0].id);
  await card.locator('[data-stage]').scrollIntoViewIfNeeded();
  await expect(card).toHaveAttribute('data-state', 'failed', { timeout: 20_000 });
  await expect(page.getByTestId('cards-note')).toHaveText(STORY.techniques.failed);
  await expect(card.getByTestId('skeleton-failed')).toBeHidden();
  await expect(card.locator('[data-stage] > svg')).toBeVisible();
});

test('the threshold gauge replays the chosen exercise and leads to its analyser', async ({
  page, flushCoverage,
}) => {
  await page.goto('./');
  const card = page.getByTestId('landing-gauge');
  await page.locator('#cviky').scrollIntoViewIfNeeded();
  await expect(page.locator('#cviky')).toHaveAttribute('data-ready', 'true');
  await card.scrollIntoViewIfNeeded();
  await expect(card).toContainText(INSIGHT.replay);
  await page.getByTestId('gauge-pushups').click();
  await expect(page).toHaveURL(/gauge=pushups/);
  await expect(page.getByTestId('gauge-pushups')).toHaveAttribute('aria-pressed', 'true');
  await expect(card).toContainText('Měřítko prahů: Kliky');
  await expect(card).toContainText('PUSHUP_DOWN');
  const gauge = page.locator('[data-gauge]');
  await expect.poll(() => gauge.getAttribute('data-t').then(Number), { timeout: 15_000 })
    .toBeGreaterThan(GAUGE_STILL_MS + 1500);
  await expect(page.getByTestId('gauge-status')).toHaveText(/^[1-9]/);
  await page.reload();
  await page.locator('#cviky').scrollIntoViewIfNeeded();
  await expect(gauge).toHaveAttribute('data-exercise', 'pushups');
  test.skip(process.env.LANDING_ONLY === '1', 'the landing-only build has no app/');
  await flushCoverage();
  await card.click();
  await expect(page).toHaveURL(/app\/#\/analyzator\?ex=pushups/);
});

test('the analyses card shows demo data, or the visitor\'s own journal', async ({
  page, flushCoverage,
}) => {
  const card = page.getByTestId('landing-analyses');
  const ready = async () => {
    await page.goto('./?cp=0');
    await expect(page.locator('#cviky')).toHaveAttribute('data-ready', 'true');
  };
  await ready();
  await expect(card).toContainText(INSIGHT.demo);
  await expect(card).toHaveAttribute('href', /#\/analyza\?demo=1$/);
  await page.evaluate(() => {
    const now = new Date();
    const p = (n: number) => String(n).padStart(2, '0');
    localStorage.setItem('boxer.journal.v1', JSON.stringify({
      version: 1, goal: { daysPerWeek: 1 }, routines: [],
      sessions: [{
        id: 'own', startedAt: now.toISOString(), source: 'camera', hash: 'own',
        day: `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`,
        blocks: [{ exercise: 'pushups', sets: 2, workMs: 60000, restMs: 30000, reps: 20 }],
        totals: { workMs: 60000, restMs: 30000, reps: 20, sets: 2, workIncomplete: false },
      }],
    }));
  });
  await ready();
  await expect(card).toHaveAttribute('data-source', 'own');
  await expect(card).toContainText(INSIGHT.own);
  await expect(card).toContainText('1 trénink za 8 týdnů; týdenní cíl (1× týdně, čárkovaně) '
    + 'splněný 1×.');
  test.skip(process.env.LANDING_ONLY === '1', 'the landing-only build has no app/');
  await flushCoverage();
  await card.click();
  await expect(page).toHaveURL(/app\/#\/analyza$/);
  await expect(page.getByTestId('analyses-body')).toBeVisible();
});

test('the hero\'s link to the method stands under its text and takes a thumb', async ({ page }) => {
  await page.goto('./');
  const text = (await page.getByTestId('hero-method').boundingBox())!;
  const link = (await page.getByTestId('hero-method-link').boundingBox())!;
  expect(link.y).toBeGreaterThanOrEqual(text.y + text.height - 1);
  expect(link.height).toBeGreaterThanOrEqual(48);
  // Even lines: the paragraph is a whole number of them high.
  const line = await page.getByTestId('hero-method').evaluate((e) =>
    parseFloat(getComputedStyle(e).lineHeight));
  expect(Math.abs(text.height / line - Math.round(text.height / line))).toBeLessThan(0.05);
});
