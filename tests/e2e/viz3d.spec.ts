import type { Locator, Page } from '@playwright/test';
import { TECHNIQUES } from '../../src/analysis/techniques';
import { expectWideFigure } from './a11y';
import { axeOn } from './axe';
import { expect, test } from './fixtures';

// The 3D skeleton in a real browser (WebGL in software on CI): the gallery, the laboratory, the
// custom element, the embed page; pixels drawn, state in the address, one shared renderer.

const APP = 'app/';

/** The share of a skeleton's canvas drawn over the background (#0b1120); a canvas nothing was
 *  drawn into yet is transparent and counts nothing. */
const ink = (canvas: Locator) => canvas.evaluate((c: HTMLCanvasElement) => {
  const { data } = c.getContext('2d')!.getImageData(0, 0, c.width, c.height);
  let on = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 255 && Math.abs(data[i] - 11) + Math.abs(data[i + 1] - 17)
      + Math.abs(data[i + 2] - 32) > 40) on++;
  }
  return on / (data.length / 4);
});

const skeleton = (page: Page, root = page.locator('body')) =>
  root.getByTestId('skeleton').first();

type Handle = { view: { push(f: unknown, t: number): boolean; onChange(cb: () => void): void;
  stage: { update(): void } } } & HTMLElement;
const viewCount = (page: Page) => page.evaluate(() => (window as unknown as { boxerSkeleton: {
  shared: { views: Set<unknown> } } }).boxerSkeleton.shared.views.size);
const context = (page: Page, what: 'loseContext' | 'restoreContext') => page.evaluate((w) =>
  (window as unknown as { boxerSkeleton: Record<string, () => void> }).boxerSkeleton[w](), what);
/** Adds a <boxer-skeleton> on top of the page; resolves with the first event it sends. */
const addElement = (page: Page, id: string, html: string) => page.evaluate(([i, h]) => {
  const box = document.createElement('div');
  box.innerHTML = h;
  const el = box.firstElementChild as HTMLElement;
  el.id = i;
  // The events bubble: a parent hears them.
  const said = new Promise<string>((done) => {
    for (const type of ['skeleton-ready', 'skeleton-error']) {
      box.addEventListener(type, (e) => done(type === 'skeleton-error'
        ? `${type}: ${(e as CustomEvent<string>).detail}` : type), { once: true });
    }
  });
  document.getElementById('app')!.prepend(box);
  return said;
}, [id, html]);
/** The app reloads once when a chunk is lost (src/pwa/register.ts): as if it just had. */
const reloadedOnce = (page: Page) => page.addInitScript(() =>
  sessionStorage.setItem('boxer.reloaded', String(Date.now())));
/** Holds the renderer's chunk back, so a test can act while a skeleton still loads. */
const slowRenderer = (page: Page, ms = 2500) => page.route(/\/assets\/view-/, async (route) => {
  await new Promise((done) => setTimeout(done, ms));
  await route.continue();
});

/** A view draws only on screen: it is brought there first. */
async function drawn(_page: Page, s: Locator): Promise<number> {
  await expect(s).toHaveAttribute('data-state', /playing|paused|live/, { timeout: 20_000 });
  await s.scrollIntoViewIfNeeded();
  let share = 0;
  await expect.poll(async () => (share = await ink(s.getByTestId('skeleton-canvas'))), {
    timeout: 15_000,
  }).toBeGreaterThan(0.004);
  return share;
}

test('the gallery shows every technique as a 3D skeleton, one renderer for all', async ({ page }) => {
  await page.goto(`${APP}#/galerie`);
  const cards = page.getByTestId('gallery-card');
  await expect(cards).toHaveCount(TECHNIQUES.length);
  const first = skeleton(page, cards.first());
  await drawn(page, first);
  await expect(first).toHaveAttribute('data-renderer', 'webgl');
  await expect(first).toHaveAttribute('data-hits', '1');
  // Every card is a view of the one loop; the page holds one WebGL context.
  await expect.poll(() => page.evaluate(() => (window as unknown as { boxerSkeleton: {
    shared: { views: Set<unknown> } } }).boxerSkeleton.shared.views.size))
    .toBe(TECHNIQUES.length);
  await page.getByTestId('gallery-group-defence').click();
  await expect(page).toHaveURL(/galerie\?group=defence/);
  await expect(cards).toHaveCount(TECHNIQUES.filter((t) => t.group === 'defence').length);
  await page.getByTestId('gallery-group-all').click();
  await page.getByTestId('gallery-embed').locator('summary').click();
  await expect(page.getByTestId('snippet-iframe')).toContainText('embed/?technique=cross');
  await page.locator('[data-testid="gallery-card"][data-technique="hook"]').click();
  await expect(page).toHaveURL(/#\/laborator\?technique=hook/);
  // The address changes before the page does: until then the first skeleton is a gallery card.
  await drawn(page, skeleton(page, page.getByTestId('lab-stage')));
});

test('every group of the table has its cards, footwork and pivots too', async ({ page }) => {
  await page.goto(`${APP}#/galerie?group=footwork&motion=0`);
  for (const group of new Set(TECHNIQUES.map((t) => t.group))) {
    await page.getByTestId(`gallery-group-${group}`).click();
    const ids = TECHNIQUES.filter((t) => t.group === group).map((t) => t.id);
    await expect.poll(() => page.getByTestId('gallery-card').evaluateAll((l) =>
      l.map((e) => (e as HTMLElement).dataset.technique))).toEqual(ids);
  }
  await page.getByTestId('gallery-group-footwork').click();
  await expect(page).toHaveURL(/group=footwork/);
  await drawn(page, skeleton(page, page.locator('[data-technique="stepLeft"]')));
});

for (const [name, url] of [['gallery', `${APP}#/galerie`], ['laboratory', `${APP}#/laborator`]]) {
  test(`scrolling the ${name} replaces nothing on it`, async ({ page }) => {
    await page.goto(url);
    const count = name === 'gallery' ? TECHNIQUES.length : 1;
    await expect(page.getByTestId('skeleton')).toHaveCount(count, { timeout: 20_000 });
    await drawn(page, skeleton(page));
    const removed = await page.evaluate(async () => {
      const gone: string[] = [];
      const seen = new MutationObserver((l) => {
        for (const m of l) for (const n of m.removedNodes) {
          if (n instanceof Element && (n.matches('[data-testid="skeleton"], boxer-skeleton, section')
            || n.querySelector('[data-testid="skeleton"]'))) gone.push(n.outerHTML.slice(0, 80));
        }
      });
      seen.observe(document.getElementById('app')!, { childList: true, subtree: true });
      for (let y = 0; y <= document.documentElement.scrollHeight; y += 400) {
        window.scrollTo(0, y);
        await new Promise((r) => setTimeout(r, 50));
      }
      window.scrollTo(0, 0);
      await new Promise((r) => setTimeout(r, 300));
      seen.disconnect();
      return gone;
    });
    expect(removed).toEqual([]);
    await expect(page.getByTestId('skeleton')).toHaveCount(count);
  });
}

/** Every page that explains a movement: its address, the figure's frame, and the address
 *  parameters of its moment and its full screen. */
const FIGURES = [
  ['technique guide', '#/navody?t=leadPivot', 'tg-figure', 'at', 'max=figure'],
  ['exercise guide', '#/navody?ex=pushups', 'guide-form-figure', 'at', 'max=form'],
  ['fault of a guide', '#/navody?ex=squats', 'fault-figure-shallowSquat', 'at-shallowSquat',
    'max=shallowSquat'],
  ['technique page', '#/k/technique/leadPivot', 'entity-figure', 't', 'max=figure'],
  ['exercise page', '#/k/exercise/lunges', 'entity-figure', 't', 'max=figure'],
  ['glossary entry', '#/slovnik?term=roll', 'figure-wrap', 't', 'max=1'],
] as const;

for (const [name, url, id, at, max] of FIGURES) {
  test(`the ${name} moves in 3D: pause, slider, full screen and address`, async ({
    page,
  }, info) => {
    const loaded: string[] = [];
    page.on('request', (r) => {
      if (/\/assets\/view-/.test(r.url())) loaded.push(r.url());
    });
    await page.goto(`${APP}${url}`);
    const figure = page.getByTestId(id);
    await expect(figure).toBeAttached();
    // Far below the first screen, nothing of three.js is loaded.
    if (info.project.name === 'mobile' && id === 'tg-figure') {
      await expect(figure.locator('svg[data-at]')).toHaveCount(1);
      await page.waitForTimeout(500);
      expect(loaded).toEqual([]);
    }
    await figure.scrollIntoViewIfNeeded();
    const s = skeleton(page, figure);
    await drawn(page, s);
    expect(loaded.length).toBeGreaterThan(0);
    // The skeleton took the drawing's place, and one set of buttons drives it.
    await expect(figure).toHaveAttribute('data-renderer', 'webgl');
    await expect(figure.locator('svg[data-at]')).toHaveCount(0);
    await expect(figure.locator('input[type=range]')).toHaveCount(1);
    const play = figure.getByTestId('figure-play');
    const slider = figure.getByTestId('figure-at');
    await expect(play).toHaveAccessibleName('Pozastavit pohyb');
    await expect(s).toHaveAttribute('data-state', 'playing');
    const was = await slider.inputValue();
    await expect(slider).not.toHaveValue(was);
    await play.click();
    await expect(s).toHaveAttribute('data-state', 'paused');
    await expect(page).toHaveURL(new RegExp(`[?&]${at}=[01]\\.\\d\\d`));
    await slider.fill('30');
    await expect(page).toHaveURL(new RegExp(`[?&]${at}=0\\.30`));
    await expect(slider).toHaveValue('30');
    const t = await s.getAttribute('data-t');
    await figure.getByTestId('figure-max').click();
    await expect(figure).toHaveAttribute('data-max', 'true');
    await expect(page).toHaveURL(new RegExp(`[?&]${max}`));
    await expectWideFigure(page, figure);
    expect((await (await axeOn(page)).include(`[data-testid="${id}"]`).analyze()).violations)
      .toEqual([]);
    // The address opens the same moment, still, over the whole screen.
    await page.reload();
    await expect(figure).toHaveAttribute('data-max', 'true');
    await drawn(page, s);
    await expect(s).toHaveAttribute('data-state', 'paused');
    await expect(s).toHaveAttribute('data-t', t!);
    await page.keyboard.press('Escape');
    await expect(figure).toHaveAttribute('data-max', 'false');
    await expect(page).not.toHaveURL(/max=/);
    await expect(figure.getByTestId('figure-max')).toBeFocused();
    // Playing takes the moment out of the address; the space bar over the skeleton stops it.
    await play.click();
    await expect(page).not.toHaveURL(new RegExp(`[?&]${at}=`));
    await expect(s).toHaveAttribute('data-state', 'playing');
    await s.focus();
    await page.keyboard.press('Space');
    await expect(s).toHaveAttribute('data-state', 'paused');
    await expect(play).toHaveAttribute('aria-pressed', 'false');
  });
}

/** Counts the WebGL contexts of the page, or gives it none. */
const watchWebgl = (page: Page, allow: boolean) => page.addInitScript((ok) => {
  const seen = new Set<unknown>();
  Object.assign(window, { webgl: seen });
  for (const C of [HTMLCanvasElement, OffscreenCanvas]) {
    const get = C.prototype.getContext as (...a: unknown[]) => unknown;
    C.prototype.getContext = function getContext(this: unknown, kind: string, ...rest: unknown[]) {
      if (!kind.startsWith('webgl')) return get.call(this, kind, ...rest);
      const gl = ok ? get.call(this, kind, ...rest) : null;
      if (gl) seen.add(gl);
      return gl;
    } as never;
  }
}, allow);

test('every figure of a guide shares one WebGL context, and leaving the page frees them', async ({
  page,
}) => {
  await watchWebgl(page, true);
  await page.goto(`${APP}#/navody?ex=pushups`);
  const figures = page.locator('[data-testid="guide"] figure[data-renderer]');
  await expect(figures.first()).toBeAttached();
  const n = await figures.count();
  expect(n).toBeGreaterThan(2);
  for (let i = 0; i < n; i++) {
    await figures.nth(i).scrollIntoViewIfNeeded();
    await drawn(page, skeleton(page, figures.nth(i)));
  }
  expect(await viewCount(page)).toBe(n);
  expect(await page.evaluate(() => (window as unknown as { webgl: Set<unknown> }).webgl.size))
    .toBe(1);
  await page.getByTestId('guide-tab-all').click();
  await expect(page.getByTestId('guide-list')).toBeVisible();
  await expect.poll(() => viewCount(page)).toBe(0);
});

test('without WebGL the 2D figure stays, and the same buttons drive it', async ({ page }) => {
  await watchWebgl(page, false);
  await page.goto(`${APP}#/navody?t=jab`);
  const figure = page.getByTestId('tg-figure');
  await figure.scrollIntoViewIfNeeded();
  const svg = figure.locator('svg[data-at]');
  const slider = figure.getByTestId('figure-at');
  const was = await slider.inputValue();
  await expect(slider).not.toHaveValue(was);
  await page.waitForTimeout(1000);
  await expect(figure).toHaveAttribute('data-renderer', 'svg');
  await expect(figure.getByTestId('skeleton')).toHaveCount(0);
  // Off screen it stands still, and it goes on when it comes back.
  await figure.evaluate((e) => {
    e.style.marginTop = '4000px';
    window.scrollTo(0, 0);
  });
  await expect(figure).not.toBeInViewport();
  await page.waitForTimeout(200);
  const off = await slider.inputValue();
  await page.waitForTimeout(400);
  await expect(slider).toHaveValue(off);
  await figure.evaluate((e) => {
    e.style.marginTop = '';
  });
  await figure.scrollIntoViewIfNeeded();
  await expect(slider).not.toHaveValue(off);
  await figure.getByTestId('figure-play').click();
  await slider.fill('50');
  await expect(svg).toHaveAttribute('data-at', '0.5');
  await expect(page).toHaveURL(/at=0\.50/);
  await figure.getByTestId('figure-max').click();
  await expectWideFigure(page, figure);
  await page.keyboard.press('Escape');
  await expect(figure).toHaveAttribute('data-max', 'false');
});

test('a guide for less motion opens still, at its usual moment', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`${APP}#/navody?t=jab`);
  const figure = page.getByTestId('tg-figure');
  await figure.scrollIntoViewIfNeeded();
  await drawn(page, skeleton(page, figure));
  await expect(figure.getByTestId('figure-play')).toHaveAccessibleName('Přehrát pohyb');
  await expect(skeleton(page, figure)).toHaveAttribute('data-state', 'paused');
  await expect(figure.getByTestId('figure-at')).toHaveValue('55');
  await figure.getByTestId('figure-lab').click();
  await expect(page).toHaveURL(/laborator\?technique=jab/);
  await drawn(page, skeleton(page, page.getByTestId('lab-stage')));
});

test('a guide left while its skeleton loads leaves nothing behind', async ({ page }) => {
  await slowRenderer(page, 1500);
  const asked = page.waitForRequest(/\/assets\/view-/);
  await page.goto(`${APP}#/navody?t=jab`);
  await page.getByTestId('tg-figure').scrollIntoViewIfNeeded();
  await asked;
  const came = page.waitForResponse(/\/assets\/view-/);
  await page.getByTestId('guide-tab-all').click();
  await came;
  await page.waitForTimeout(300);
  await expect(page.getByTestId('skeleton')).toHaveCount(0);
  await expect(page.getByTestId('guide-list')).toBeVisible();
});

test('offline, a guide says why its skeleton is missing and keeps the 2D figure', async ({
  page, context,
}) => {
  await page.goto(`${APP}#/navody`);
  await expect(page.getByTestId('technique-guides')).toBeVisible();
  // No worker here, so a reload would lose the page: the app must not try one.
  await context.setOffline(true);
  await page.evaluate(() => {
    location.hash = '#/navody?t=jab';
  });
  const figure = page.getByTestId('tg-figure');
  await figure.scrollIntoViewIfNeeded();
  await expect(figure.getByTestId('skeleton-failed')).toContainText('Jsi bez připojení');
  await page.waitForTimeout(500);
  await expect(figure.locator('svg[data-at]')).toBeVisible();
  await expect(page.getByTestId('tg-steps')).toBeVisible();
});

test('the training shows the body live in 3D, only when asked', async ({ page }) => {
  const loaded: string[] = [];
  page.on('request', (r) => {
    if (/\/assets\/view-/.test(r.url())) loaded.push(r.url());
  });
  await page.goto(`${APP}#/trenink?mode=auto&src=demo&demo=shadowbox`);
  await expect(page.getByTestId('model-status')).toHaveAttribute('data-state', 'ready');
  const panel = page.getByTestId('live-3d');
  const toggle = page.getByTestId('live-3d-toggle');
  await expect(panel).toBeHidden();
  await page.waitForTimeout(500);
  expect(loaded).toEqual([]);
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(page).toHaveURL(/[?&]3d=1/);
  await drawn(page, skeleton(page, panel));
  await expect(skeleton(page, panel)).toHaveAttribute('data-state', 'live');
  await expect(panel).toContainText('jsou odhad, ne měření: Hypotetické: model, předpokládaná '
    + 'hmotnost');
  expect((await (await axeOn(page)).include('[data-testid="live-3d"]').analyze()).violations)
    .toEqual([]);
  // It fills the screen like every chart of the training, and Escape brings it back.
  const small = (await skeleton(page, panel).boundingBox())!.height;
  await page.getByTestId('max-live-3d').click();
  await expect.poll(async () => (await skeleton(page, panel).boundingBox())!.height)
    .toBeGreaterThan(small + 40);
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await skeleton(page, panel).boundingBox())!.height).toBe(small);
  // The address opens it again; switched off it is gone, and so is its view.
  await page.reload();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await drawn(page, skeleton(page, panel));
  await toggle.click();
  await expect(panel).toBeHidden();
  await expect(page).not.toHaveURL(/3d=1/);
  expect(await viewCount(page)).toBe(0);
});

test('a live skeleton that does not load says so; the training goes on', async ({ page }) => {
  await reloadedOnce(page);
  await page.route(/\/assets\/view-/, (route) => route.abort());
  await page.goto(`${APP}#/trenink?mode=auto&src=demo&demo=shadowbox&3d=1`);
  await expect(page.getByTestId('live-3d').getByTestId('skeleton-failed'))
    .toContainText('3D kostru se nepodařilo načíst');
  await expect(page.getByTestId('detected-exercise')).toHaveAttribute('data-exercise',
    'shadowbox', { timeout: 15_000 });
});

test('reduced motion: the cards hold the moment of the hit, still', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`${APP}#/galerie?group=punch`);
  const first = skeleton(page);
  await drawn(page, first);
  await expect(first).toHaveAttribute('data-state', 'paused');
  const t = await first.getAttribute('data-t');
  await page.waitForTimeout(400);
  await expect(first).toHaveAttribute('data-t', t!);
});

test('the laboratory: layers, colour, speed, camera, time and the chart, in the address', async ({
  page,
}, info) => {
  const all = 'body,skeleton,ghosts,trails,hits,angles,segments,com,balance,force,chain,labels';
  await page.goto(`${APP}#/laborator?technique=cross&layers=${all}&t=300`);
  const s = skeleton(page);
  await drawn(page, s);
  await expect(s).toHaveAttribute('data-layers', all.replaceAll(',', ' '));
  await expect(s).toHaveAttribute('data-state', 'paused');
  await expect(page.getByTestId('lab-readouts').locator('tbody tr').first()).toBeVisible();
  const before = await ink(s.getByTestId('skeleton-canvas'));
  await page.getByTestId('lab-layer-body').uncheck();
  await expect(page).toHaveURL(/layers=skeleton%2C/);
  await expect(s).not.toHaveAttribute('data-layers', /body/);
  // A view scrolled away draws nothing: look at it again to see the change.
  await s.scrollIntoViewIfNeeded();
  await expect.poll(() => ink(s.getByTestId('skeleton-canvas'))).toBeLessThan(before);
  await page.getByTestId('lab-layer-labels').uncheck();
  await page.getByTestId('lab-layer-labels').check();
  await page.getByTestId('lab-colour').selectOption('speed');
  await expect(page).toHaveURL(/color-by=speed/);
  await page.getByTestId('lab-colour').selectOption({ index: 2 });
  await expect(page).toHaveURL(/color-by=\w+/);
  await page.getByTestId('lab-colour').selectOption('');
  await page.getByTestId('skeleton-speed').selectOption('0.25');
  await expect(page).toHaveURL(/speed=0.25/);
  await page.getByTestId('skeleton-camera').selectOption('side');
  await expect(page).toHaveURL(/camera=side/);
  await page.getByTestId('skeleton-camera').selectOption('follow');
  await page.getByTestId('skeleton-play').click();
  await expect(s).toHaveAttribute('data-state', 'playing');
  await page.waitForTimeout(500);
  await page.getByTestId('skeleton-play').click();
  await expect(s).toHaveAttribute('data-state', 'paused');
  await page.getByTestId('skeleton-scrub').fill('200');
  await expect(s).toHaveAttribute('data-t', '200');
  await expect(page).toHaveURL(/t=200/);
  // A click in the chart moves the skeleton to that moment.
  const chart = page.getByTestId('lab-chart');
  await chart.scrollIntoViewIfNeeded();
  const box = (await chart.boundingBox())!;
  await chart.click({ position: { x: box.width * 0.8, y: box.height / 2 } });
  await expect.poll(async () => Number(await s.getAttribute('data-t'))).toBeGreaterThan(300);
  // The device may draw at a smaller pixel ratio: the views follow the shared scale.
  await page.evaluate(() => {
    (window as unknown as { boxerSkeleton: { shared: { scale: number } } })
      .boxerSkeleton.shared.scale = 0.8;
  });
  await page.getByTestId('skeleton-play').click();
  await expect.poll(async () => Number(await s.getAttribute('data-dpr'))).toBeLessThan(
    info.project.name === 'mobile' ? 2.4 : 1.6);
  // Measured while it plays on screen, past the first frames that compile the shaders.
  await s.scrollIntoViewIfNeeded();
  await page.waitForTimeout(2000);
  const frameMs = Number(await s.getAttribute('data-frame-ms'));
  const fps = Number(await s.getAttribute('data-fps'));
  test.info().annotations.push({ type: 'frame-ms p95', description: `${frameMs}` },
    { type: 'fps', description: `${fps}` });
  console.log(`viz3d ${info.project.name}: frame p95 ${frameMs} ms, ${fps} fps`);
  // Software WebGL on CI: a bound that catches a stalled loop, not a phone's budget.
  expect(frameMs).toBeLessThan(1000);
});

test('the laboratory turns with the mouse and the keyboard, and maximises', async ({ page }, info) => {
  test.skip(info.project.name === 'mobile', 'mouse and keyboard: the desktop project');
  await page.goto(`${APP}#/laborator?technique=hook&speed=0.5`);
  const s = skeleton(page);
  await drawn(page, s);
  const canvas = s.getByTestId('skeleton-canvas');
  const box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 120, box.y + box.height / 2 + 30, { steps: 5 });
  await page.mouse.up();
  await expect(page).toHaveURL(/camera=\d+%2C/);
  await s.focus();
  const yaw = () => Number(/camera=(\d+)/.exec(page.url())![1]);
  const y0 = yaw();
  for (const k of ['ArrowLeft', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'x']) {
    await page.keyboard.press(k);
  }
  await page.keyboard.type('+=-');
  await expect.poll(yaw).not.toBe(y0);
  await page.keyboard.press('Space');
  await expect(s).toHaveAttribute('data-state', 'paused');
  await page.keyboard.press('Home');
  await expect(s).toHaveAttribute('data-t', '0');
  await page.keyboard.press('Space');
  await expect(s).toHaveAttribute('data-state', 'playing');
  await page.getByTestId('lab-max').click();
  await expect(page).toHaveURL(/max=1/);
  const frame = page.getByTestId('lab-frame');
  await expect(frame).toHaveAttribute('data-max', 'true');
  expect((await frame.boundingBox())!.width).toBeGreaterThan(1200);
  // The keyboard is inside the frame: what it covers cannot be reached.
  await expect(page.getByTestId('lab-close')).toBeFocused();
  expect(await page.getByTestId('lab-layers').evaluate((e) => !!e.closest('[inert]'))).toBe(true);
  // What plays can be changed without leaving the full screen.
  await page.getByTestId('lab-technique').selectOption('cross');
  await expect(page).toHaveURL(/technique=cross/);
  await drawn(page, skeleton(page));
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('lab-max')).toBeFocused();
  expect(await page.locator('[inert]').count()).toBe(0);
  await expect(frame).toHaveAttribute('data-max', 'false');
  await expect(page).not.toHaveURL(/max=1/);
  await page.getByTestId('lab-technique').selectOption('uppercut');
  await expect(page).toHaveURL(/technique=uppercut/);
  await drawn(page, skeleton(page));
});

test('the values at the joints never cover each other, at any angle and width', async ({ page }) => {
  // Just after the jab lands: speed, force, energy and the elbow all have a value at one arm.
  await page.goto(`${APP}#/laborator?technique=jab&t=450`);
  const s = skeleton(page);
  await drawn(page, s);
  const labels = s.getByTestId('skeleton-label').filter({ visible: true });
  for (const width of [320, 375, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    for (const camera of ['three-quarter', 'front', 'side', 'top']) {
      await page.getByTestId('skeleton-camera').selectOption(camera);
      await s.scrollIntoViewIfNeeded();
      const at = `${width} px, ${camera}`;
      await expect(labels.first(), at).toBeVisible();
      // Read in one go, once the new picture is drawn.
      const { over, out } = await s.evaluate(async (root) => {
        for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(r));
        const pic = root.querySelector('canvas')!.getBoundingClientRect();
        const r = [...root.querySelectorAll<HTMLElement>('[data-testid="skeleton-label"]')]
          .filter((e) => !e.hidden).map((e) => e.getBoundingClientRect());
        return {
          over: r.flatMap((a, i) => r.slice(i + 1).filter((b) => a.left < b.right
            && b.left < a.right && a.top < b.bottom && b.top < a.bottom)).length,
          out: r.filter((a) => a.left < pic.left - 1 || a.right > pic.right + 1
            || a.top < pic.top - 1 || a.bottom > pic.bottom + 1).length,
        };
      });
      expect(over, at).toBe(0);
      expect(out, at).toBe(0);
    }
  }
  // A force in newtons says whose it is: the model's, for an assumed mass.
  await expect(labels.filter({ hasText: /síla ≈\d+ N/ }).first())
    .toContainText('Hypotetické: model, předpokládaná hmotnost 75 kg, syntetický pohyb');
  await expect(page.getByTestId('lab-estimate')).toContainText('odhad, ne měření');
  expect((await (await axeOn(page)).include('#app').analyze()).violations).toEqual([]);
});

test('a phone shows the skeleton first, the text after it', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  const bottom = async (l: Locator) => {
    const b = (await l.boundingBox())!;
    return b.y + b.height;
  };
  await page.goto(`${APP}#/laborator?technique=jab`);
  await drawn(page, skeleton(page));
  await page.evaluate(() => scrollTo(0, 0));
  expect(await bottom(skeleton(page).getByTestId('skeleton-canvas'))).toBeLessThan(667);
  expect((await page.getByTestId('lab-howto').boundingBox())!.y).toBeGreaterThan(667);
  await page.goto(`${APP}#/galerie`);
  const first = page.getByTestId('gallery-card').first().getByTestId('skeleton-canvas');
  await expect(first).toBeVisible({ timeout: 20_000 });
  expect(await bottom(first)).toBeLessThan(667);
  // The text is one tap away.
  await expect(page.getByTestId('gallery-steps')).not.toBeInViewport();
  await page.getByTestId('gallery-help').click();
  await expect(page.getByTestId('gallery-intro')).toBeFocused();
  await expect(page.getByTestId('gallery-steps')).toBeInViewport();
});

test('a recording plays in the laboratory; a file that is no recording says why', async ({
  page,
}) => {
  await page.goto(`${APP}#/laborator?technique=jab&loop=0&speed=2`);
  const s = skeleton(page);
  await drawn(page, s);
  // Without a loop, the clip stops at its end.
  await expect(s).toHaveAttribute('data-state', 'paused', { timeout: 10_000 });
  await page.getByTestId('lab-trace').setInputFiles('tests/fixtures/traces/demo.trace.json');
  await expect.poll(async () => Number(await skeleton(page).getAttribute('data-frames')), {
    timeout: 20_000 }).toBeGreaterThan(300);
  for (const text of ['not json', 'null', '[]']) {
    await page.getByTestId('lab-errors').evaluate((e) => (e.textContent = ''));
    await page.getByTestId('lab-trace').setInputFiles({ name: 'x.json',
      mimeType: 'application/json', buffer: Buffer.from(text) });
    await expect(page.getByTestId('lab-errors')).toContainText('Záznam se nepodařilo přečíst');
  }
});

test('a missing recording says why; leaving while one loads leaves nothing behind', async ({
  page,
}) => {
  await page.goto(`${APP}#/laborator?trace=missing.json`);
  await expect(skeleton(page)).toHaveAttribute('data-state', 'error', { timeout: 20_000 });
  await expect(page.getByTestId('skeleton-notice')).toContainText('Data se nepodařilo načíst');
  await page.getByTestId('skeleton-play').click();
  await expect(skeleton(page)).toHaveAttribute('data-state', 'error');
  // The recording is still on its way when the person goes elsewhere: the late view is freed.
  await page.evaluate(async () => {
    const shown = new Promise((r) => addEventListener('hashchange', r, { once: true }));
    location.hash = '#/laborator?trace=also-missing.json';
    await shown;
    location.hash = '#/';
  });
  await expect(page.getByTestId('skeleton')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => (window as unknown as { boxerSkeleton: {
    shared: { views: Set<unknown> } } }).boxerSkeleton.shared.views.size)).toBe(0);
});

test('the demo athlete live in 3D, mirrored; a lost context comes back', async ({ page }) => {
  await page.goto(`${APP}#/laborator?src=demo&demo=shadowbox&mirror=1`);
  const s = skeleton(page);
  await expect(s).toHaveAttribute('data-state', 'live', { timeout: 20_000 });
  await drawn(page, s);
  await expect(s.getByTestId('skeleton-scrub')).toBeHidden();
  await expect.poll(async () => Number(await s.getAttribute('data-frames'))).toBeGreaterThan(30);
  await expect.poll(async () => Number(await s.getAttribute('data-hits')), { timeout: 30_000 })
    .toBeGreaterThan(0);
  await page.evaluate(() => (window as unknown as { boxerSkeleton: { loseContext(): void } })
    .boxerSkeleton.loseContext());
  await expect(s).toHaveAttribute('data-state', 'lost');
  await expect(s.getByTestId('skeleton-notice')).toBeVisible();
  await page.evaluate(() => (window as unknown as { boxerSkeleton: { restoreContext(): void } })
    .boxerSkeleton.restoreContext());
  await expect(s).toHaveAttribute('data-state', 'live');
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    Object.defineProperty(document, 'hidden', { value: false, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  // Leaving the page stops the source and frees the view.
  await page.goto(`${APP}#/`);
  await expect(page.getByTestId('skeleton')).toHaveCount(0);
});

test('<boxer-skeleton>: attributes, a JSON spec, the 2D drawing, removal', async ({ page }) => {
  await page.goto(`${APP}#/galerie?group=stance`);
  await drawn(page, skeleton(page));
  const views = () => page.evaluate(() => (window as unknown as { boxerSkeleton: {
    shared: { views: Set<unknown> } } }).boxerSkeleton.shared.views.size);
  await expect.poll(views).toBe(TECHNIQUES.filter((t) => t.group === 'stance').length);
  const n = await views();
  await page.evaluate(() => {
    const el = document.createElement('boxer-skeleton');
    el.id = 'probe';
    el.setAttribute('ghosts', '2');
    el.innerHTML = '<script type="application/json">{"technique":"uppercut","nope":1,'
      + '"events":[{"t":300,"force":200}]}</script>';
    document.getElementById('app')!.prepend(el);
  });
  const probe = page.locator('#probe');
  // While a new view loads the old one still shows: the newest is the last.
  const view = probe.getByTestId('skeleton').last();
  await expect(probe).toHaveAttribute('data-errors', /unknown field nope/);
  await drawn(page, view);
  await expect(view).toHaveAttribute('data-layers', /ghosts/);
  await expect(view).toHaveAttribute('data-hits', '1');
  await expect.poll(views).toBe(n + 1);
  // Two changes in a row: the later one wins, the earlier view is thrown away.
  await page.evaluate(async () => {
    const el = document.getElementById('probe')!;
    el.setAttribute('technique', 'cross');
    await new Promise((r) => setTimeout(r, 0));
    el.setAttribute('renderer', '2d');
    el.setAttribute('ghosts', '0');
  });
  await expect(probe.getByTestId('skeleton')).toHaveCount(1);
  await expect(view).toHaveAttribute('data-renderer', '2d');
  await expect(view).not.toHaveAttribute('data-layers', /ghosts/);
  await drawn(page, view);
  // On screen through a whole loop of the clip, so the 2D drawing marks its hit.
  await page.waitForTimeout(1500);
  await expect.poll(views).toBe(n + 1);
  // The view's own API turns the camera.
  await page.evaluate(() => (document.getElementById('probe') as HTMLElement & {
    view: { setCamera(c: string): void } }).view.setCamera('side'));
  const technique = await page.evaluate(() => {
    const el = document.getElementById('probe') as HTMLElement & { spec: { technique?: string } };
    el.removeAttribute('technique');
    el.spec = { technique: 'slip', camera: 'top' } as never;
    return el.spec.technique;
  });
  expect(technique).toBe('slip');
  await expect(probe).not.toHaveAttribute('data-errors', /./);
  await page.evaluate(() => {
    const bad = document.createElement('boxer-skeleton');
    bad.id = 'bad';
    bad.innerHTML = '<script type="application/json">{oops</script>';
    document.getElementById('app')!.append(bad);
    const gone = document.createElement('boxer-skeleton');
    document.getElementById('app')!.append(gone);
    gone.remove();
  });
  await expect(page.locator('#bad')).toHaveAttribute('data-errors', /spec JSON/);
  await drawn(page, page.locator('#bad').getByTestId('skeleton'));
  await page.evaluate(() => document.getElementById('probe')!.remove());
  await expect.poll(views).toBe(n + 1);
});

test('the embed page: one skeleton filling the frame, its state in the address', async ({
  page,
}, info) => {
  await page.goto('embed/?technique=hook&camera=top&speed=0.25&ghosts=9&color-by=speed');
  await expect(page.getByTestId('embed')).toHaveAttribute('data-ready', 'true');
  await expect(page).toHaveTitle(/Hák/);
  const s = skeleton(page);
  await drawn(page, s);
  await expect(page.getByTestId('embed-techniques').locator('a')).toHaveCount(TECHNIQUES.length);
  await expect(page.getByTestId('embed-technique-hook')).toHaveAttribute('aria-current', 'page');
  await expect(page.getByTestId('embed-open')).toHaveAttribute('href', /laborator\?technique=hook/);
  await expect(page.getByTestId('embed-open')).toHaveAttribute('target', '_blank');
  await page.goto('embed/?sequence=jab,cross&camera=nowhere');
  await expect(page.getByTestId('embed')).toHaveAttribute('data-errors', /camera/);
  await expect(page.getByTestId('embed-name')).toHaveText('3D kostra');
  await expect(skeleton(page)).toHaveAttribute('data-hits', '2');
  if (info.project.name === 'mobile') {
    await page.getByTestId('embed-menu').click();
  }
  await page.getByTestId('embed-technique-cross').click();
  await expect(page).toHaveURL(/technique=cross/);
  await drawn(page, skeleton(page));
});

test('the maximised laboratory opens and closes by tap', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', 'touch: the mobile project');
  await page.goto(`${APP}#/laborator?technique=jab&max=1`);
  const frame = page.getByTestId('lab-frame');
  const close = page.getByTestId('lab-close');
  await drawn(page, skeleton(page));
  await expect(frame).toHaveAttribute('data-max', 'true');
  expect((await close.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await close.tap();
  await expect(frame).toHaveAttribute('data-max', 'false');
  await expect(close).toBeHidden();
  await expect(page).not.toHaveURL(/max=1/);
  await page.getByTestId('lab-max').tap();
  await expect(frame).toHaveAttribute('data-max', 'true');
  await expect(page).toHaveURL(/max=1/);
  await close.tap();
  await expect(frame).toHaveAttribute('data-max', 'false');
});

test('the address is written once after a run of changes, never while nothing changes', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const w = window as unknown as { writes: number };
    w.writes = 0;
    const real = history.replaceState.bind(history);
    history.replaceState = (...a: Parameters<typeof real>) => {
      w.writes++;
      real(...a);
    };
  });
  const writes = () => page.evaluate(() => (window as unknown as { writes: number }).writes);
  await page.goto(`${APP}#/laborator?technique=cross`);
  const s = skeleton(page);
  await drawn(page, s);
  await expect(page).toHaveURL(/camera=three-quarter/);
  const playing = await writes();
  await page.waitForTimeout(1500);
  expect(await writes()).toBe(playing);
  // Safari refuses the 101st address change in 10 s: 300 moves of the slider are one or a few.
  await s.getByTestId('skeleton-scrub').evaluate(async (el: HTMLInputElement) => {
    for (let i = 1; i <= 300; i++) {
      el.value = String(i);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      if (i % 10 === 0) await new Promise((r) => setTimeout(r, 10));
    }
  });
  await expect(page).toHaveURL(/[?&]t=300(&|$)/);
  expect(await writes() - playing).toBeLessThan(10);
  const paused = await writes();
  await page.waitForTimeout(1000);
  expect(await writes()).toBe(paused);
});

test('two choices while the first skeleton still loads leave one skeleton', async ({ page }) => {
  await slowRenderer(page);
  await page.goto(`${APP}#/laborator?technique=jab`);
  await expect(page.getByTestId('lab-loading')).toBeVisible();
  await page.getByTestId('lab-technique').selectOption('hook');
  await page.getByTestId('lab-technique').selectOption('uppercut');
  await drawn(page, skeleton(page));
  await expect(page.getByTestId('skeleton')).toHaveCount(1);
  await expect(page.getByTestId('lab-loading')).toHaveCount(0);
  await expect.poll(() => viewCount(page)).toBe(1);
  const name = TECHNIQUES.find((t) => t.id === 'uppercut')!.name;
  await expect(page.getByTestId('skeleton-canvas')).toHaveAttribute('aria-label',
    new RegExp(`: ${name}\\.`));
  await page.evaluate(() => {
    location.hash = '#/';
  });
  await expect.poll(() => viewCount(page)).toBe(0);
});

test('a technique chosen after the live athlete plays, and the address says so', async ({ page }) => {
  // A name every object has is no programme: the default one boxes.
  await page.goto(`${APP}#/laborator?src=demo&demo=constructor`);
  const s = skeleton(page);
  await expect(s).toHaveAttribute('data-state', 'live', { timeout: 20_000 });
  await expect.poll(async () => Number(await s.getAttribute('data-frames'))).toBeGreaterThan(5);
  await page.getByTestId('lab-technique').selectOption('hook');
  await expect(s).toHaveAttribute('data-state', 'playing');
  await expect(s.getByTestId('skeleton-scrub')).toBeVisible();
  await expect(page).toHaveURL(/technique=hook/);
  await expect(page).not.toHaveURL(/src=|demo=/);
  await expect(page.getByTestId('lab-glossary')).toHaveAttribute('href', /term=hook/);
});

test('a technique replaces the sequence, and starts at its start', async ({ page }) => {
  await page.goto(`${APP}#/laborator?sequence=jab,cross&t=900`);
  const s = skeleton(page);
  await expect(s).toHaveAttribute('data-hits', '2', { timeout: 20_000 });
  await expect(s).toHaveAttribute('data-t', '900');
  await page.getByTestId('lab-technique').selectOption('uppercut');
  await expect(s).toHaveAttribute('data-hits', '1');
  await expect(s).toHaveAttribute('data-state', 'playing');
  await expect(page).toHaveURL(/technique=uppercut/);
  await expect(page).not.toHaveURL(/sequence=|[?&]t=/);
});

test('the laboratory counts with the body mass of the settings', async ({ page }) => {
  // The picture's name says the strongest hit; the arm's force grows with the body's mass.
  const force = async () => {
    const canvas = page.getByTestId('lab-stage').getByTestId('skeleton-canvas');
    await expect(canvas).toHaveAttribute('aria-label', /odhadem \d+ N/, { timeout: 20_000 });
    return Number(/odhadem (\d+) N/.exec((await canvas.getAttribute('aria-label'))!)![1]);
  };
  await page.goto(`${APP}#/laborator?technique=hook`);
  const usual = await force();
  await page.goto(`${APP}#/nastaveni`);
  await page.getByTestId('f-bodyMass').fill('150');
  await page.getByTestId('save-settings').click();
  await expect(page.getByTestId('toast')).toContainText('Nastavení uloženo');
  await page.goto(`${APP}#/laborator?technique=hook`);
  // Twice the usual 75 kg; both numbers are rounded to whole newtons.
  expect(Math.abs(await force() - 2 * usual)).toBeLessThanOrEqual(2);
});

test('time out of sight is not playback', async ({ page }) => {
  const list = 'jab,cross,hook,uppercut,jab,cross,hook,uppercut';
  await page.goto(`${APP}#/laborator?sequence=${list}&loop=0`);
  const s = skeleton(page);
  await drawn(page, s);
  const time = async () => Number(await s.getAttribute('data-t'));
  const before = await time();
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(s).not.toBeInViewport();
  await page.waitForTimeout(4000);
  await s.scrollIntoViewIfNeeded();
  await expect.poll(time).toBeGreaterThan(before);
  expect(await time() - before).toBeLessThan(3000);
  await expect(s).toHaveAttribute('data-state', 'playing');
});

test('the page scrolls over the skeleton; the wheel zooms with Ctrl or after a click', async ({
  page,
}, info) => {
  await page.goto(`${APP}#/laborator?technique=jab`);
  const s = skeleton(page);
  await drawn(page, s);
  const canvas = s.getByTestId('skeleton-canvas');
  await expect(canvas).toHaveCSS('touch-action', 'pan-y');
  // The controls stand under the picture, not over the feet.
  const pic = (await canvas.boundingBox())!;
  expect((await s.getByTestId('skeleton-play').boundingBox())!.y)
    .toBeGreaterThanOrEqual(pic.y + pic.height - 1);
  if (info.project.name === 'mobile') return;
  const scrolled = () => page.evaluate(() => window.scrollY);
  const over = async () => {
    const b = (await canvas.boundingBox())!;
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  };
  await expect(page).toHaveURL(/camera=three-quarter/);
  const y0 = await scrolled();
  await over();
  await page.mouse.wheel(0, 60);
  await expect.poll(scrolled).toBeGreaterThan(y0);
  await page.waitForTimeout(500);
  await expect(page).toHaveURL(/camera=three-quarter/);
  const dist = () => Number(/camera=[\d.-]+%2C[\d.-]+%2C([\d.]+)/.exec(page.url())?.[1] ?? 0);
  await over();
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -60);
  await page.keyboard.up('Control');
  await expect.poll(dist).toBeGreaterThan(0);
  const near = dist();
  const y1 = await scrolled();
  await over();
  await page.mouse.down();
  await page.mouse.up();
  await expect(s).toBeFocused();
  await page.mouse.wheel(0, 200);
  await expect.poll(dist).toBeGreaterThan(near);
  expect(await scrolled()).toBe(y1);
});

test('a fault in one skeleton or one listener stops no other', async ({ page }) => {
  await page.goto(`${APP}#/galerie?group=punch`);
  const cards = page.getByTestId('gallery-card');
  const one = skeleton(page, cards.nth(0));
  const two = skeleton(page, cards.nth(1));
  await drawn(page, two);
  await drawn(page, one);
  const heard = await page.evaluate(async () => {
    const el = document.querySelector('boxer-skeleton') as unknown as Handle;
    const error = new Promise<string>((done) => {
      addEventListener('error', (e) => done(e.message), { once: true });
    });
    el.view.onChange(() => {
      throw new Error('listener broke');
    });
    return error;
  });
  expect(heard).toContain('listener broke');
  await expect(one).toHaveAttribute('data-state', 'playing');
  await page.evaluate(() => {
    (document.querySelector('boxer-skeleton') as unknown as Handle).view.stage.update = () => {
      throw new Error('drawing broke');
    };
  });
  await expect(one).toHaveAttribute('data-state', 'error');
  await expect(one.getByTestId('skeleton-notice')).toContainText('Kreslení selhalo: drawing broke');
  await two.scrollIntoViewIfNeeded();
  const t = await two.getAttribute('data-t');
  await expect(two).not.toHaveAttribute('data-t', t!);
});

test('a lost context keeps an error said and a new skeleton playing', async ({ page }) => {
  await page.goto(`${APP}#/galerie?group=stance`);
  await drawn(page, skeleton(page, page.getByTestId('gallery-grid')));
  expect(await addElement(page, 'broken', '<boxer-skeleton trace="missing.json"></boxer-skeleton>'))
    .toContain('skeleton-error: Data se nepodařilo načíst');
  const broken = skeleton(page, page.locator('#broken'));
  await expect(broken).toHaveAttribute('data-state', 'error');
  await context(page, 'loseContext');
  await expect(skeleton(page, page.getByTestId('gallery-grid')))
    .toHaveAttribute('data-state', 'lost');
  // Mounted while the context is away: drawn in 2D meanwhile, playing when it returns.
  expect(await addElement(page, 'late', '<boxer-skeleton technique="hook"></boxer-skeleton>'))
    .toBe('skeleton-ready');
  const late = skeleton(page, page.locator('#late'));
  await expect(late).toHaveAttribute('data-state', 'lost');
  await context(page, 'restoreContext');
  await expect(late).toHaveAttribute('data-state', 'playing');
  await drawn(page, late);
  await expect(broken).toHaveAttribute('data-state', 'error');
  await expect(broken.getByTestId('skeleton-notice')).toContainText('Data se nepodařilo načíst');
});

test('an attribute replaces the JSON source; guessed depth and the 2D drawing are said', async ({
  page,
}) => {
  await page.goto(`${APP}#/galerie?group=stance`);
  await drawn(page, skeleton(page));
  await addElement(page, 'attr', '<boxer-skeleton technique="uppercut"><script '
    + 'type="application/json">{"sequence":["jab","cross"],"events":[{"t":1,"force":1},'
    + '{"t":2,"force":1},{"t":3,"force":1}]}</script></boxer-skeleton>');
  const s = skeleton(page, page.locator('#attr'));
  await expect(s).toHaveAttribute('data-hits', '1');
  await expect(s.getByTestId('skeleton-note')).toBeHidden();
  // A frame with image points and no world points: the depth is lifted, and said to be, also by
  // a skeleton that is scrolled away and not drawn.
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(s).not.toBeInViewport();
  await page.evaluate(() => {
    const image = Array.from({ length: 33 }, (_, j) => ({ x: 0.5 + (j % 2 ? 0.1 : -0.1),
      y: j / 33, z: 0, visibility: 1 }));
    (document.getElementById('attr') as Handle).view.push({ t: 1e6, world: [], image }, 1e6);
  });
  await expect(s.getByTestId('skeleton-note')).toContainText('hloubka je jen odhad');
  await addElement(page, 'flat', '<boxer-skeleton renderer="2d"></boxer-skeleton>');
  await expect(skeleton(page, page.locator('#flat')).getByTestId('skeleton-note'))
    .toContainText('Kreslí se bez WebGL');
});

test('one button stops and starts every card, and the address keeps it', async ({ page }) => {
  await page.goto(`${APP}#/galerie?group=stance`);
  const motion = page.getByTestId('gallery-motion');
  const states = () => page.getByTestId('skeleton').evaluateAll((l) =>
    [...new Set(l.map((e) => (e as HTMLElement).dataset.state))]);
  await drawn(page, skeleton(page));
  await expect(page.getByTestId('skeleton')).toHaveCount(
    TECHNIQUES.filter((t) => t.group === 'stance').length);
  await motion.click();
  await expect(motion).toHaveText('Přehrát pohyb');
  await expect.poll(states).toEqual(['paused']);
  await expect(page).toHaveURL(/motion=0/);
  await page.getByTestId('gallery-group-defence').click();
  await expect(page).toHaveURL(/group=defence/);
  await expect(page).toHaveURL(/motion=0/);
  await expect(page.getByTestId('skeleton')).toHaveCount(
    TECHNIQUES.filter((t) => t.group === 'defence').length);
  await expect.poll(states).toEqual(['paused']);
  await motion.click();
  await expect(motion).toHaveText('Pozastavit pohyb');
  await expect.poll(states).toEqual(['playing']);
  await expect(page).not.toHaveURL(/motion=0/);
});

test('motion stopped before the cards load: they come up still', async ({ page }) => {
  await slowRenderer(page);
  await page.goto(`${APP}#/galerie?group=stance`);
  await page.getByTestId('gallery-motion').click();
  await expect(skeleton(page)).toHaveAttribute('data-state', 'paused', { timeout: 20_000 });
});

test('reduced motion: the button still plays the cards', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`${APP}#/galerie?group=stance`);
  await expect(skeleton(page)).toHaveAttribute('data-state', 'paused', { timeout: 20_000 });
  await page.getByTestId('gallery-motion').click();
  await expect(skeleton(page)).toHaveAttribute('data-state', 'playing');
  await expect(page).not.toHaveURL(/motion/);
});

for (const [name, url, text] of [
  ['the gallery', `${APP}#/galerie?group=stance`, 'gallery-steps'],
  ['the laboratory', `${APP}#/laborator`, 'lab-layers'],
  ['the embed page', 'embed/?technique=hook', 'embed-name'],
] as const) {
  test(`${name} says when the renderer does not load`, async ({ page }) => {
    await reloadedOnce(page);
    await page.route(/\/assets\/view-/, (route) => route.abort());
    await page.goto(url);
    await expect(page.getByTestId('skeleton-failed').first()).toContainText(
      '3D kostru se nepodařilo načíst');
    await expect(page.getByTestId(text)).toBeVisible();
    await expect(page.getByTestId('skeleton')).toHaveCount(0);
  });
}

test('a page whose code does not load says so and loads again', async ({ page, flushCoverage }) => {
  await reloadedOnce(page);
  await page.route(/\/assets\/gallery-/, (route) => route.abort());
  await page.goto(`${APP}#/galerie`);
  await expect(page.getByTestId('view-lost')).toBeVisible();
  await page.unroute(/\/assets\/gallery-/);
  await flushCoverage();
  await page.getByTestId('view-lost-reload').click();
  await expect(page.getByTestId('gallery-grid')).toBeVisible();
});

test('the analyser and the 3D laboratory lead to the same exercise in each other', async ({
  page,
}) => {
  await page.goto(`${APP}#/analyzator?ex=squats`);
  await page.getByTestId('analyser-3d').click();
  await expect(page).toHaveURL(/#\/laborator\?src=demo&demo=squats/);
  const back = page.getByTestId('lab-analyser');
  await expect(back).toHaveAttribute('href', '#/analyzator?ex=squats');
  // The exercise plays, so no technique is chosen and the guide is the exercise's.
  const read = page.getByTestId('lab-glossary');
  await expect(page.getByTestId('lab-technique')).toHaveValue('');
  await expect(read).toHaveAttribute('href', '#/navody?ex=squats');
  await expect(read).toHaveText('návod: Dřepy');
  // A chosen technique is boxing, whatever played before it.
  await page.getByTestId('lab-technique').selectOption('hook');
  await expect(back).toHaveAttribute('href', '#/analyzator?ex=shadowbox');
  await expect(read).toHaveAttribute('href', '#/slovnik?term=hook');
  await expect(read).toHaveText('slovník: tato technika');
  // A recording has no technique of its own.
  await page.getByTestId('lab-trace').setInputFiles('tests/fixtures/traces/demo.trace.json');
  await expect(read).toHaveAttribute('href', '#/slovnik?group=technique');
  await expect(page.getByTestId('lab-technique')).toHaveValue('');
  await back.click();
  await expect(page.getByTestId('analyser-tab-shadowbox')).toHaveAttribute('aria-current', 'page');
});

// ---- VR and AR (src/viz3d/immersive.ts) in an emulated headset: Meta's IWER, the runtime its
// browser devtools use, in place of the browser's own WebXR, before the page's code runs.

type Headset = {
  controllers: Record<'left' | 'right', { updateButtonValue(id: string, v: number): void;
    updateAxes(id: string, x: number, y: number): void }>;
  activeSession?: { end(): Promise<void> };
};
const IMMERSIVE = /\/assets\/immersive-/;

async function headset(page: Page): Promise<void> {
  await page.addInitScript({ path: 'node_modules/iwer/build/iwer.min.js' });
  await page.addInitScript(() => {
    const I = (window as unknown as { IWER: { metaQuest3: unknown; XRDevice: new (c: unknown) =>
      { installRuntime(o: { forceInstall: boolean }): void } } }).IWER;
    const device = new I.XRDevice(I.metaQuest3);
    // Chromium has a navigator.xr of its own, with no headset behind it.
    device.installRuntime({ forceInstall: true });
    Object.assign(window, { headset: device });
  });
}

/** Holds a controller's button down for a few frames, then lets it go. */
async function press(page: Page, hand: 'left' | 'right', button: string): Promise<void> {
  for (const value of [1, 0]) {
    await page.evaluate((a) => (window as unknown as { headset: Headset }).headset
      .controllers[a.hand].updateButtonValue(a.button, a.value), { hand, button, value });
    await page.waitForTimeout(250);
  }
}

const stick = (page: Page, hand: 'left' | 'right', x: number) => page.evaluate((a) =>
  (window as unknown as { headset: Headset }).headset.controllers[a.hand]
    .updateAxes('thumbstick', a.x, 0), { hand, x });

const numberOf = async (s: Locator, name: string) => Number(await s.getAttribute(name));

test('without a headset there is no VR button, and nothing of VR is downloaded', async ({
  page,
}) => {
  const loaded: string[] = [];
  page.on('request', (r) => {
    if (IMMERSIVE.test(r.url())) loaded.push(r.url());
  });
  await page.goto(`${APP}#/laborator?technique=jab`);
  await drawn(page, skeleton(page, page.getByTestId('lab-stage')));
  // Chromium has WebXR, and says there is no immersive session to be had.
  expect(await page.evaluate(() => navigator.xr!.isSessionSupported('immersive-vr'))).toBe(false);
  await page.waitForTimeout(300);
  await expect(page.getByTestId('skeleton-xr')).toHaveCount(0);
  await page.goto('about:blank');
  await page.goto(`${APP}#/navody?t=jab&max=figure`);
  await drawn(page, skeleton(page, page.getByTestId('tg-figure')));
  await page.waitForTimeout(300);
  await expect(page.getByTestId('skeleton-xr')).toHaveCount(0);
  // A browser without WebXR at all: the same.
  await page.addInitScript(() => Object.defineProperty(navigator, 'xr', { value: undefined }));
  await page.goto('about:blank');
  await page.goto(`${APP}#/laborator`);
  await drawn(page, skeleton(page, page.getByTestId('lab-stage')));
  await page.waitForTimeout(300);
  await expect(page.getByTestId('skeleton-xr')).toHaveCount(0);
  expect(loaded).toEqual([]);
});

test('in a headset the laboratory goes into VR: the controllers play, scrub, slow it down, leave',
  async ({ page }) => {
    await watchWebgl(page, true);
    await headset(page);
    const loaded: string[] = [];
    page.on('request', (r) => {
      if (IMMERSIVE.test(r.url())) loaded.push(r.url());
    });
    await page.goto(`${APP}#/laborator?technique=cross&t=200`);
    const s = skeleton(page, page.getByTestId('lab-stage'));
    await drawn(page, s);
    const vr = page.getByTestId('skeleton-xr');
    await expect(vr).toBeVisible();
    expect(loaded).toEqual([]);
    // The sheet comes with the click, and with it the session's code.
    await vr.click();
    const sheet = page.getByTestId('xr-sheet');
    await expect(sheet).toBeVisible();
    expect(loaded).toHaveLength(1);
    await expect(sheet.getByTestId('xr-note'))
      .toContainText('Síly a energie jsou odhad, ne měření: Hypotetické: model, předpokládaná '
        + 'hmotnost 75 kg, syntetický pohyb');
    expect((await (await axeOn(page)).include('[data-testid="xr-sheet"]').analyze()).violations)
      .toEqual([]);
    await sheet.getByTestId('xr-cancel').click();
    await expect(sheet).toHaveCount(0);
    await expect(vr).toBeFocused();
    await vr.click();
    await page.getByTestId('xr-enter-vr').click();
    await expect(s).toHaveAttribute('data-xr', 'immersive-vr');
    await expect(page.getByTestId('xr-sheet')).toHaveCount(0);
    await expect.poll(() => numberOf(s, 'data-xr-frames')).toBeGreaterThan(10);
    // The values beside the joints are in the room.
    await expect(s).toHaveAttribute('data-xr-labels', /^[1-9]/);
    await expect(s).toHaveAttribute('data-state', 'paused');
    // The trigger plays, and again stops.
    await press(page, 'right', 'trigger');
    await expect(s).toHaveAttribute('data-state', 'playing');
    await press(page, 'right', 'trigger');
    await expect(s).toHaveAttribute('data-state', 'paused');
    // The stick moves time for as long as it is held over, back to the start and on again.
    await stick(page, 'left', -1);
    // The session reads the stick first, frames a real time apart; then time runs back.
    await expect(s).toHaveAttribute('data-xr-stick', '-1');
    expect(await numberOf(s, 'data-xr-dt')).toBeGreaterThan(0);
    await expect.poll(() => numberOf(s, 'data-t')).toBe(0);
    await stick(page, 'left', 1);
    await expect(s).toHaveAttribute('data-xr-stick', '1');
    await expect.poll(() => numberOf(s, 'data-t')).toBeGreaterThan(150);
    await stick(page, 'left', 0);
    await expect(s).toHaveAttribute('data-xr-stick', '0');
    await expect(s).toHaveAttribute('data-state', 'paused');
    // The grip slows it down.
    const speed = await numberOf(s, 'data-xr-speed');
    await press(page, 'right', 'squeeze');
    await expect.poll(() => numberOf(s, 'data-xr-speed')).toBe(speed > 0.5 ? 0.5 : 0.25);
    // One WebGL context, the page's, now in the session.
    expect(await page.evaluate(() => (window as unknown as { webgl: Set<unknown> }).webgl.size))
      .toBe(1);
    // B leaves; the page draws the skeleton again.
    await press(page, 'right', 'b-button');
    await expect(s).not.toHaveAttribute('data-xr');
    await expect(s).not.toHaveAttribute('data-xr-frames');
    await drawn(page, s);
  });

test('a headset is not offered a skeleton drawn in 2D', async ({ page }) => {
  await headset(page);
  await page.goto(`${APP}#/laborator?technique=jab&renderer=2d`);
  const s = skeleton(page, page.getByTestId('lab-stage'));
  await expect(s).toHaveAttribute('data-renderer', '2d');
  expect(await page.evaluate(() => navigator.xr!.isSessionSupported('immersive-vr'))).toBe(true);
  await page.waitForTimeout(300);
  await expect(page.getByTestId('skeleton-xr')).toHaveCount(0);
  // Left before the button could land, the laboratory puts nothing on the next page.
  await page.goto(`${APP}#/laborator?technique=jab`);
  await page.goto(`${APP}#/`);
  await page.waitForTimeout(300);
  await expect(page.getByTestId('skeleton-xr')).toHaveCount(0);
});

test('a figure offers VR in full screen; AR stands it in the room; a refusal is said', async ({
  page,
}) => {
  await headset(page);
  await page.goto(`${APP}#/navody?t=jab`);
  const figure = page.getByTestId('tg-figure');
  await figure.scrollIntoViewIfNeeded();
  const s = skeleton(page, figure);
  await drawn(page, s);
  const vr = figure.getByTestId('skeleton-xr');
  await expect(vr).toHaveCount(1);
  await expect(vr).toBeHidden();
  await figure.getByTestId('figure-max').click();
  await expect(vr).toBeVisible();
  // Escape closes the sheet, not the full screen under it.
  await vr.click();
  await expect(page.getByTestId('xr-sheet')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('xr-sheet')).toHaveCount(0);
  await expect(figure).toHaveAttribute('data-max', 'true');
  // A session the device refuses is said, and nothing on the page changes.
  await page.evaluate(() => {
    const xr = navigator.xr!;
    Object.assign(window, { requestSession: xr.requestSession });
    xr.requestSession = () => Promise.reject(new Error('Odmítnuto'));
  });
  await vr.click();
  await page.getByTestId('xr-enter-vr').click();
  await expect(page.getByTestId('xr-error')).toHaveText('Do VR se nepodařilo vstoupit: Odmítnuto');
  await expect(s).not.toHaveAttribute('data-xr');
  await page.evaluate(() => {
    navigator.xr!.requestSession = (window as unknown as { requestSession: XRSystem[
      'requestSession'] }).requestSession;
  });
  await page.getByTestId('xr-enter-ar').click();
  await expect(s).toHaveAttribute('data-xr', 'immersive-ar');
  await expect.poll(() => numberOf(s, 'data-xr-frames')).toBeGreaterThan(5);
  await page.evaluate(() => (window as unknown as { headset: Headset }).headset.activeSession!
    .end());
  await expect(s).not.toHaveAttribute('data-xr');
  await expect(figure).toHaveAttribute('data-max', 'true');
  await drawn(page, s);
  await page.keyboard.press('Escape');
  await expect(vr).toBeHidden();
});
