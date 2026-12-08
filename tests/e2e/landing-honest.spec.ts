import { PRESETS, presetsOf, REPLAY_NOISE_MAX } from '../../src/landing/controls';
import {
  glossarySamples, PLAN_COUNT, REAL, runReplay, STAGE_B, SYNTHETIC,
} from '../../src/landing/evidence';
import { appHref, termHref } from '../../src/landing/render';
import { expect, test } from './fixtures';

// Plan issues I014 and I025 in a real Chromium, desktop and phone: the page states its method and
// the sample behind every number, the visitor replays the labelled trace with their own camera
// noise, drives a virtual camera through the app's framing check, and reaches the plans, the
// glossary and the framing check on their own camera in the app.

/** What the page must count at a noise: the same replay, run here. */
const counted = (noise: number) =>
  String(runReplay(noise).rows.reduce((n, r) => n + r.counted, 0));

let foreign: string[] = [];
test.beforeEach(async ({ page }) => {
  foreign = [];
  page.on('request', (r) => {
    const url = new URL(r.url());
    if (!['127.0.0.1', 'localhost'].includes(url.hostname) && url.protocol.startsWith('http')) {
      foreign.push(r.url());
    }
  });
});
test.afterEach(() => {
  expect(foreign).toEqual([]);
});

test('the page states the method and the sample, and no accuracy figure', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByTestId('hero-method')).toContainText('MediaPipe Pose');
  await expect(page.getByTestId('hero-method'))
    .toContainText(`n = ${SYNTHETIC.events} označených opakování`);
  await page.locator('#metoda').scrollIntoViewIfNeeded();
  await expect(page.getByTestId('method')).toContainText('Žádný naučený klasifikátor');
  await expect(page.getByTestId('sample-synthetic')).toContainText(`n = ${SYNTHETIC.events}`);
  await expect(page.getByTestId('sample-real'))
    .toContainText(`Označených opakování: ${REAL.reps}`);
  await expect(page.getByTestId('sample-accuracy')).toContainText('Neuvádíme');
  await expect(page.getByTestId('sample-stage-b')).toContainText(`${STAGE_B.reps}`);
  // No accuracy word stands next to a percentage anywhere on the page.
  const text = await page.locator('main').innerText();
  expect(text).not.toMatch(/(přesnost|úspěšnost|accuracy)\D{0,20}\d+\s?%/i);
});

test('the replay runs in the page and follows the camera noise', async ({ page }) => {
  await page.goto('./');
  const replay = page.getByTestId('landing-replay');
  // The rows stand in the page before the replay ran, so its result moves nothing.
  await expect(replay.locator('li[data-counted="–"]')).toHaveCount(3);
  const height = () => replay.evaluate((e) => Math.round(e.getBoundingClientRect().height));
  await page.evaluate(() => document.fonts.ready);
  const before = await height();
  await replay.scrollIntoViewIfNeeded();
  await expect(replay).toHaveAttribute('data-state', 'done', { timeout: 20_000 });
  expect(await height()).toBe(before);
  await expect(replay).toHaveAttribute('data-noise', '0');
  await expect(replay).toHaveAttribute('data-counted', counted(0));
  await expect(replay.locator('li[data-exercise="pushups"]'))
    .toHaveAttribute('data-labelled', String(SYNTHETIC.byExercise.pushups));
  await expect(page.getByTestId('replay-false-starts')).toHaveAttribute('data-false-starts', '0');
  // Every row stays inside its card at every width the method row lays out, the narrow third
  // column at 1024 px included (a fixed-width row once pushed the page 125 px sideways there).
  for (const width of [320, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const spill = await page.getByTestId('replay-card').evaluate((card) => {
      const edge = card.getBoundingClientRect().right;
      return [...card.querySelectorAll('li[data-exercise] *')]
        .map((e) => Math.round(e.getBoundingClientRect().right - edge))
        .filter((d) => d > 0);
    });
    expect(spill, `${width} px`).toEqual([]);
  }
  await page.getByTestId('replay-noise').fill(String(REPLAY_NOISE_MAX));
  await expect(replay).toHaveAttribute('data-noise', String(REPLAY_NOISE_MAX),
    { timeout: 20_000 });
  expect(counted(REPLAY_NOISE_MAX)).not.toBe(counted(0));
  await expect(replay).toHaveAttribute('data-counted', counted(REPLAY_NOISE_MAX));
  await expect(page).toHaveURL(new RegExp(`rnoise=${REPLAY_NOISE_MAX}`));
  // A shared link replays with the same noise.
  await page.reload();
  await replay.scrollIntoViewIfNeeded();
  await expect(replay).toHaveAttribute('data-noise', String(REPLAY_NOISE_MAX),
    { timeout: 20_000 });
});

test('the plans, a glossary term and the replay numbers lead into the app', async ({ page }) => {
  await page.goto('./');
  const plans = page.getByTestId('landing-plans');
  await plans.scrollIntoViewIfNeeded();
  await expect(plans).toContainText(String(PLAN_COUNT));
  await expect(plans).toHaveAttribute('href', appHref('/', 'plans'));
  await expect(page.getByTestId('landing-glossary')).toHaveAttribute('href',
    appHref('/', 'glossary'));
  for (const e of glossarySamples()) {
    const term = page.getByTestId(`landing-term-${e.id}`);
    await expect(term).toHaveText(e.name);
    await expect(term).toHaveAttribute('href', termHref('/', e.id));
  }
  await expect(page.getByTestId('landing-replay').locator('li[data-exercise]')).toHaveCount(3);
  await expect(page.getByTestId('landing-framing-check'))
    .toHaveAttribute('href', appHref('/', 'framing'));
  await expect(page.getByTestId('framing-cta')).toHaveAttribute('href', appHref('/', 'framing'));
  test.skip(process.env.LANDING_ONLY === '1', 'the landing-only build has no app/');
  await page.getByTestId(`landing-term-${glossarySamples()[0].id}`).click();
  await expect(page.getByTestId('term-detail'))
    .toHaveAttribute('data-term', glossarySamples()[0].id);
  for (const [card, route] of [['landing-plans', 'plany'], ['landing-glossary', 'slovnik']]) {
    await page.goto('./');
    await page.getByTestId(card).click();
    await expect(page).toHaveURL(new RegExp(`app/#/${route}`));
    await expect(page.locator('main h1, main h2').first()).toBeVisible();
  }
});

test('a technique card opens its exercise\'s page, its button still drives the simulator', async ({
  page, flushCoverage,
}) => {
  await page.goto('./');
  await page.getByTestId('technique-try-pushups').click();
  await expect(page).toHaveURL(/pushups/);
  test.skip(process.env.LANDING_ONLY === '1', 'the landing-only build has no app/');
  await flushCoverage();
  // Anywhere on the card, not only on its name.
  await page.getByTestId('technique-circles').click({ position: { x: 20, y: 20 } });
  await expect(page.getByTestId('entity-page')).toHaveAttribute('data-kind', 'exercise');
  await expect(page).toHaveURL(/#\/k\/exercise\/armCircles/);
});

test('ECharts stays unloaded until its charts come near the screen', async ({ page }) => {
  await page.goto('./', { waitUntil: 'networkidle' });
  const drawn = page.locator('#vitalni-funkce canvas');
  await expect(drawn).toHaveCount(0);
  await page.locator('#vitalni-funkce').scrollIntoViewIfNeeded();
  await expect(drawn.first()).toBeAttached({ timeout: 15_000 });
});

test('the virtual camera drives the framing check, and its state is in the address', async ({
  page,
}) => {
  await page.goto('./');
  const vf = page.getByTestId('viewfinder');
  await vf.scrollIntoViewIfNeeded();
  const advice = vf.getByTestId('framing-advice');
  await expect(advice).toHaveAttribute('data-advice', 'ok', { timeout: 10_000 });
  await expect(vf.locator('[data-vf-bones] line').first()).toBeAttached();
  for (const p of presetsOf('circles')) {
    await page.getByTestId(`vf-preset-${p.id}`).click();
    await expect(advice).toHaveAttribute('data-advice', p.expect);
  }
  await expect(page).toHaveURL(/vf=circles&vz=0\.7&vx=0\.3/);
  await page.getByTestId('vf-motion-shadowbox').click();
  await expect(page.getByTestId('vf-motion-shadowbox')).toHaveAttribute('aria-pressed', 'true');
  await expect(vf).toHaveAttribute('data-params', 'shadowbox,0.7,0.3');
  await page.getByTestId('vf-shift').fill('0');
  await page.getByTestId('vf-zoom').fill('0.8');
  await expect(vf).toHaveAttribute('data-params', 'shadowbox,0.8,0');
  await expect(advice).toHaveAttribute('data-advice', 'ok');
  // The athlete keeps moving while the section is on screen.
  const bones = () => vf.locator('[data-vf-bones]').innerHTML();
  // The sliders sit below the frame on a phone; the loop runs only while the frame is seen.
  await vf.scrollIntoViewIfNeeded();
  const before = await bones();
  await expect.poll(bones, { timeout: 5_000 }).not.toBe(before);
  // The advice is one status node, kept while the picture repaints, so it is announced once.
  await advice.evaluate((e) => { (e as HTMLElement).dataset.kept = '1'; });
  await page.waitForTimeout(500);
  await expect(advice).toHaveAttribute('data-kept', '1');
  // The visitor can stop the motion, and start it again.
  const pause = page.getByTestId('vf-pause');
  await pause.click();
  await page.waitForTimeout(100);
  const held = await bones();
  await page.waitForTimeout(400);
  expect(await bones()).toBe(held);
  await pause.click();
  await vf.scrollIntoViewIfNeeded();
  await expect.poll(bones, { timeout: 5_000 }).not.toBe(held);
  // Push-ups bring their own situations; those judged only standing are gone.
  await page.getByTestId('vf-motion-pushups').click();
  for (const p of PRESETS) {
    const button = page.getByTestId(`vf-preset-${p.id}`);
    if (!p.motions.includes('pushups')) {
      await expect(button).toBeHidden();
      continue;
    }
    await button.click();
    await expect(advice).toHaveAttribute('data-advice', p.expect);
  }
  await page.getByTestId('vf-motion-shadowbox').click();
  await expect(page).toHaveURL(/vf=shadowbox/);
  // A shared link opens the same camera.
  await page.reload();
  await expect(page.getByTestId('vf-motion-shadowbox')).toHaveAttribute('aria-pressed', 'true');
});

test('on the narrowest phone the advice leaves the picture visible', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto('./');
  const vf = page.getByTestId('viewfinder');
  await vf.scrollIntoViewIfNeeded();
  await expect(vf.getByTestId('framing-advice')).toBeVisible({ timeout: 10_000 });
  // The joints are listed below the picture, not over it.
  await expect(vf.getByTestId('framing-joints')).toHaveCount(0);
  await expect(page.getByTestId('vf-details').getByTestId('framing-joints')).toBeVisible();
  for (const p of presetsOf('circles')) {
    await page.getByTestId(`vf-preset-${p.id}`).click();
    await expect(vf.getByTestId('framing-advice')).toHaveAttribute('data-advice', p.expect);
    const share = await vf.evaluate((e) => {
      const advice = e.querySelector('[data-testid="framing-advice"]')!.getBoundingClientRect();
      return (advice.bottom - e.getBoundingClientRect().top) / e.getBoundingClientRect().height;
    });
    expect(share, p.id).toBeLessThan(0.35);
  }
});

test('the virtual camera maximises, deep-links, and Escape restores it', async ({ page }) => {
  await page.goto('./');
  const box = page.getByTestId('viewfinder-box');
  await box.scrollIntoViewIfNeeded();
  await page.getByTestId('vf-fullscreen').click();
  await expect(box).toHaveClass(/sim-max/);
  await expect(page).toHaveURL(/max=zaber/);
  // Full screen keeps what drives the camera.
  for (const id of ['vf-preset-close', 'vf-motion-shadowbox', 'vf-zoom', 'vf-shift', 'vf-pause']) {
    await expect(box.getByTestId(id), id).toBeVisible();
  }
  await box.getByTestId('vf-preset-close').click();
  await expect(box.getByTestId('framing-advice')).toHaveAttribute('data-advice', 'back');
  await page.keyboard.press('Escape');
  await expect(box).not.toHaveClass(/sim-max/);
  await expect(page).not.toHaveURL(/max=zaber/);
  await expect(page.getByTestId('vf-fullscreen')).toBeFocused();
  await page.goto('./?max=zaber');
  await expect(box).toHaveClass(/sim-max/);
  await expect(page.locator('body')).toHaveCSS('overflow', 'hidden');
  await expect(box.getByTestId('framing-advice')).toBeVisible({ timeout: 10_000 });
});

test('under reduced motion the virtual camera holds one judged frame', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('./?vf=pushups');
  const vf = page.getByTestId('viewfinder');
  await vf.scrollIntoViewIfNeeded();
  await expect(vf.getByTestId('framing-advice')).toHaveAttribute('data-advice', 'ok',
    { timeout: 10_000 });
  const still = await vf.locator('[data-vf-bones]').innerHTML();
  await page.waitForTimeout(600);
  expect(await vf.locator('[data-vf-bones]').innerHTML()).toBe(still);
  // Still by default, moving once the visitor asks for it.
  await page.getByTestId('vf-pause').click();
  await vf.scrollIntoViewIfNeeded();
  await expect.poll(() => vf.locator('[data-vf-bones]').innerHTML()).not.toBe(still);
});
