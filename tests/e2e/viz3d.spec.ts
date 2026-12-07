import type { Locator, Page } from '@playwright/test';
import { TECHNIQUES } from '../../src/analysis/techniques';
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
  await drawn(page, skeleton(page));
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
  await page.keyboard.press('Escape');
  await expect(frame).toHaveAttribute('data-max', 'false');
  await expect(page).not.toHaveURL(/max=1/);
  await page.getByTestId('lab-technique').selectOption('uppercut');
  await expect(page).toHaveURL(/technique=uppercut/);
  await drawn(page, skeleton(page));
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
  await page.getByTestId('lab-trace').setInputFiles({ name: 'x.json', mimeType: 'application/json',
    buffer: Buffer.from('not json') });
  await expect(page.getByTestId('lab-errors')).toContainText('Záznam se nepodařilo přečíst');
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
