import type { Page } from '@playwright/test';
import { onItsDevice, withoutLayer } from './a11y';
import { axeOn } from './axe';
import { expect, test } from './fixtures';

// The overlay, the live charts, the metric panel and the help, on the synthetic athlete: the
// Rust kernel in a real browser, on a fake clock unless a test measures time.

const train = (q = '') => `app/#/trenink?mode=auto&src=demo${q}`;

async function open(page: Page, q = '') {
  await page.clock.install();
  await page.goto(train(q));
  // The kernel loads beside the demo; frames need the clock to move.
  await expect(async () => {
    await page.clock.runFor(300);
    await expect(page.getByTestId('overlay')).toHaveAttribute('data-kernel', 'wasm', { timeout: 1 });
  }).toPass();
}

/** The share of the overlay's pixels that are drawn on, and its mean luminance over black. */
const ink = (page: Page) => page.getByTestId('overlay').evaluate((c: HTMLCanvasElement) => {
  const { data } = c.getContext('2d')!.getImageData(0, 0, c.width, c.height);
  let on = 0;
  let light = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3]) on++;
    light += ((0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255)
      * (data[i + 3] / 255);
  }
  return { on: on / (data.length / 4), light: light / (data.length / 4) };
});

test('the HUD draws from the kernel and switches off and on, across a reload', async ({ page }) => {
  await open(page, '&demo=shadowbox');
  await page.clock.runFor(6000);
  const canvas = page.getByTestId('overlay');
  await expect(canvas).toHaveAttribute('data-overlay', 'hud');
  await expect(canvas).toHaveAttribute('data-layers', /scanlines trails skeleton vectors/);
  await expect(page.getByTestId('hud-readout')).toContainText(/MET ≈[1-9]/);
  // One count on the screen: the analyser's.
  await expect(page.getByTestId('hud-readout')).not.toContainText('údery');
  await expect(page.getByTestId('hud-readout')).toContainText('hmotnost ≈75 kg');
  const lit = await ink(page);
  await page.locator('label:has([data-testid="hud-toggle"])').click();
  await page.clock.runFor(300);
  await expect(canvas).toHaveAttribute('data-overlay', 'skeleton');
  await expect(canvas).toHaveAttribute('data-layers', '');
  const plain = await ink(page);
  expect(plain.on).toBeGreaterThan(0);
  expect(lit.on).toBeGreaterThan(plain.on * 3);
  await expect(page).toHaveURL(/hud=0/);
  await page.reload();
  await expect(page.getByTestId('hud-toggle')).not.toBeChecked();
  await page.locator('label:has([data-testid="hud-toggle"])').click();
  await page.clock.runFor(1000);
  await expect(canvas).toHaveAttribute('data-overlay', 'hud');
});

test('the raw-pose diagnostics need the HUD: off with it, and they bring it back', async ({
  page,
}) => {
  await open(page, '&demo=shadowbox&debug=1');
  const hud = page.getByTestId('hud-toggle');
  const raw = page.getByTestId('raw-pose-toggle');
  await expect(hud).toBeChecked();
  await expect(raw).toBeChecked();
  // The HUD off takes the diagnostics with it, and the address forgets them.
  await page.locator('label:has([data-testid="hud-toggle"])').click();
  await expect(hud).not.toBeChecked();
  await expect(raw).not.toBeChecked();
  await expect(page).toHaveURL(/hud=0/);
  expect(page.url()).not.toContain('debug=1');
  // The diagnostics on, with the HUD off, bring the HUD back.
  await page.locator('label:has([data-testid="raw-pose-toggle"])').click();
  await expect(raw).toBeChecked();
  await expect(hud).toBeChecked();
  await expect(page).toHaveURL(/hud=1/);
  await expect(page).toHaveURL(/debug=1/);
  await page.clock.runFor(1000);
  await expect(page.getByTestId('overlay')).toHaveAttribute('data-overlay', 'hud');
});

test('a push-up shows its work at the centre of mass', async ({ page }) => {
  await open(page, '&demo=pushups');
  await page.clock.runFor(7000);
  await expect(page.getByTestId('hud-readout')).toContainText(/práce ≈1\d\d J/);
});

test('arm circles show no punch force', async ({ page }) => {
  await open(page, '&demo=circles&panel=metrics');
  await page.clock.runFor(5000);
  await expect(page.getByTestId('detected-exercise')).toHaveAttribute('data-exercise', 'armCircles');
  await expect(page.locator('[data-m="punchForce"]')).toHaveText('– / –');
});

test('nothing flashes: the overlay never jumps in brightness', async ({ page }) => {
  await open(page, '&demo=shadowbox&panel=none');
  await page.clock.runFor(1500);
  let before = (await ink(page)).light;
  for (let i = 0; i < 45; i++) {
    await page.clock.runFor(34);
    const now = (await ink(page)).light;
    // WCAG 2.3.1: a flash is a change of 10 % of the maximum relative luminance.
    expect(Math.abs(now - before)).toBeLessThan(0.05);
    before = now;
  }
});

test('reduced motion leaves the trails out', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, '&demo=shadowbox');
  await page.clock.runFor(1000);
  await expect(page.getByTestId('overlay')).toHaveAttribute('data-layers', /scanlines skeleton/);
});

test('the charts draw, pause, go on and maximise', async ({ page }) => {
  await open(page, '&demo=shadowbox&panel=charts');
  const charts = page.getByTestId('bio-charts');
  await expect(charts).toBeVisible();
  await charts.scrollIntoViewIfNeeded();
  await page.clock.runFor(4000);
  await expect(charts).toHaveAttribute('data-charts', '4');
  for (const id of ['bio-speed', 'bio-angle', 'bio-energy', 'bio-phase']) {
    await expect(page.getByTestId(`chart-${id}`).locator('canvas').first()).toBeVisible();
  }
  const updates = async () => Number(await charts.getAttribute('data-updates'));
  const a = await updates();
  await page.clock.runFor(2000);
  const b = await updates();
  // About ten redraws a second from thirty frames: steady, never every frame.
  expect((b - a) / 2).toBeGreaterThan(6);
  expect((b - a) / 2).toBeLessThanOrEqual(13);
  const chart = page.getByTestId('chart-bio-speed');
  await chart.scrollIntoViewIfNeeded();
  await chart.hover();
  await page.clock.runFor(500);
  await expect(chart).toContainText('rychlost');
  await page.getByTestId('bio-pause').click();
  await expect(charts).toHaveAttribute('data-paused', 'true');
  const frozen = await updates();
  await page.clock.runFor(1000);
  expect(await updates()).toBe(frozen);
  await page.getByTestId('bio-pause').click();
  await page.clock.runFor(500);
  expect(await updates()).toBeGreaterThan(frozen);
  // Scrolled out of view the charts record without drawing.
  if (await page.evaluate(() => document.documentElement.scrollHeight > innerHeight * 1.8)) {
    await page.evaluate(() => scrollTo(0, 0));
    await expect(charts).not.toBeInViewport();
    const away = await updates();
    await page.clock.runFor(1000);
    expect(await updates()).toBeLessThanOrEqual(away + 1);
  }
  await page.getByTestId('bio-max').click();
  await expect(charts).toHaveClass(/viz-max/);
  await page.clock.runFor(100);
  await page.keyboard.press('Escape');
  await expect(charts).not.toHaveClass(/viz-max/);
  await expect(page.getByTestId('bio-max')).toBeFocused();
});

test('panels switch, close and survive leaving the training and coming back', async ({ page }) => {
  await open(page, '&demo=shadowbox&panel=metrics');
  await page.clock.runFor(6000);
  const panel = page.getByTestId('bio-panel');
  await expect(panel.locator('[data-m="punchForce"]')).toContainText(/≈\d+ N/);
  await expect(panel.locator('[data-m="framesPosed"]')).toHaveText(/^[1-9]\d+$/);
  await page.getByTestId('bio-tab-help').click();
  await expect(panel).toContainText('de Leva');
  await expect(panel).toContainText('hrubý odhad');
  await expect(page).toHaveURL(/panel=help/);
  await page.getByTestId('bio-tab-charts').click();
  await expect(page.getByTestId('bio-charts')).toBeVisible();
  await page.evaluate(() => (location.hash = '#/historie'));
  await expect(page.getByTestId('bio-panel')).toHaveCount(0);
  await page.goBack();
  await expect(page.getByTestId('bio-charts')).toBeVisible();
  await page.clock.runFor(2000);
  await expect(page.getByTestId('overlay')).toHaveAttribute('data-overlay', 'hud');
  await page.getByTestId('bio-tab-charts').click();
  await expect(panel).toBeHidden();
  // Stopping wipes the last pose off the screen.
  await page.getByTestId('stop').click();
  expect((await ink(page)).on).toBe(0);
});

test('someone out of sight is told why nothing counts', async ({ page }) => {
  await open(page, '&demo=demo');
  await page.clock.runFor(1200);
  await expect(page.getByTestId('hud-hint')).toHaveAttribute('data-reason', 'still');
  await page.clock.runFor(5000);
  await expect(page.getByTestId('hud-hint')).toHaveAttribute('data-reason', '');
});

test('the demo played fast is no slow device: its rests read as still, not as few frames',
  async ({ page }) => {
    // At ?speed=8 the frames come 240 a second of the wall, each 33 ms of motion after the last
    // (the demo's frame clock): the movement is sampled as a 30 fps camera samples it.
    await open(page, '&demo=demo&speed=8');
    const reasons = new Set<string>();
    for (let i = 0; i < 60; i++) {
      await page.clock.runFor(100);
      reasons.add(await page.getByTestId('hud-hint').getAttribute('data-reason') ?? '');
    }
    expect(reasons).toContain('still');
    expect(reasons).not.toContain('fewFrames');
  });

test('the body mass is set in settings, checked, and used', async ({ page }) => {
  await page.goto('app/#/nastaveni');
  await page.getByTestId('f-bodyMass').fill('5');
  await page.getByTestId('save-settings').click();
  await expect(page.getByTestId('settings-error')).toContainText('Hmotnost');
  await page.getByTestId('f-bodyMass').fill('82,5');
  await page.getByTestId('save-settings').click();
  await expect(page.getByTestId('toast')).toContainText('Nastavení uloženo');
  await open(page, '&demo=shadowbox&panel=metrics');
  await page.clock.runFor(500);
  await expect(page.locator('[data-m="punchMass"]')).toHaveText('≈1.84 kg');
  // Beside it, the label of a model and the mass it assumes: the person's.
  await expect(page.locator('[data-ev="punchMass"]'))
    .toHaveText('Hypotetické: model, předpokládaná hmotnost 82,5 kg');
});

for (const width of [360, 1440]) {
  for (const panel of ['charts', 'metrics', 'help']) {
    test(`${panel} at ${width} px: axe, no sideways scroll, thumb-sized`, async ({
      page, isMobile,
    }) => {
      onItsDevice(isMobile, width);
      await page.setViewportSize({ width, height: 800 });
      await open(page, `&demo=shadowbox&panel=${panel}`);
      await expect(page.getByTestId('bio-panel')).not.toBeEmpty();
      await page.clock.runFor(1500);
      const host = page.locator('[data-bind="biomech"]');
      const [scroll, client] = await page.evaluate(() =>
        [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
      expect(scroll).toBeLessThanOrEqual(client);
      if (width < 1024) {
        for (const b of await host.locator('button, label').all()) {
          const box = (await b.boundingBox())!;
          expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
        }
      }
      if (panel === 'charts') {
        const [a, b] = await Promise.all(['bio-speed', 'bio-angle'].map((id) =>
          page.getByTestId(`chart-${id}`).boundingBox()));
        if (width < 768) expect(b!.y).toBeGreaterThan(a!.y + a!.height);
        else expect(Math.abs(b!.y - a!.y)).toBeLessThan(2);
      }
      for (const dark of [true, false]) {
        await page.evaluate((d) => document.documentElement.classList.toggle('dark', d), dark);
        const axe = await withoutLayer(page, async () =>
          (await axeOn(page)).include('[data-bind="biomech"]').analyze());
        expect(axe.violations.map((v) => `${v.id}: ${v.nodes[0].html.slice(0, 160)} `
          + `${v.nodes[0].failureSummary}`)).toEqual([]);
      }
    });
  }
}

test('a frame is drawn well inside 60 fps', async ({ page }) => {
  const canvas = page.getByTestId('overlay');
  const measure = async (hud: 0 | 1, more = '') => {
    await page.goto('app/#/');
    await page.goto(train(`&demo=shadowbox&panel=none&hud=${hud}${more}`));
    await expect(canvas).toHaveAttribute('data-kernel', 'wasm');
    await page.waitForTimeout(3000);
    return Number(await canvas.getAttribute('data-frame-ms'));
  };
  const plain = await measure(0);
  const hud = await measure(1);
  // The live 3D skeleton's own drawing is measured apart: a runner without a GPU draws it in
  // software.
  const live = await measure(1, '&3d=1');
  const draw = await page.getByTestId('live-3d').getByTestId('skeleton')
    .getAttribute('data-frame-ms');
  console.info(`frame p95 (kernel, analysers, overlay): skeleton ${plain} ms, HUD ${hud} ms, `
    + `HUD with the live 3D skeleton ${live} ms and its drawing ${draw} ms`);
  expect(hud).toBeLessThan(1000 / 60);
  expect(live).toBeLessThan(1000 / 60);
});

test('the live charts leave the main thread mostly idle', async ({ page }) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  const busy = async () => (await cdp.send('Performance.getMetrics')).metrics
    .find((m) => m.name === 'TaskDuration')!.value;
  const share = async (panel: string) => {
    await page.goto('app/#/');
    await page.goto(train(`&demo=shadowbox&panel=${panel}`));
    await expect(page.getByTestId('overlay')).toHaveAttribute('data-kernel', 'wasm');
    await page.getByTestId('bio-tab-charts').scrollIntoViewIfNeeded();
    if (panel === 'charts') await page.getByTestId('bio-charts').scrollIntoViewIfNeeded();
    await page.waitForTimeout(2000);
    const a = await busy();
    await page.waitForTimeout(3000);
    return (await busy() - a) / 3;
  };
  const none = await share('none');
  const charts = await share('charts');
  console.info(`main thread busy: HUD ${(none * 100).toFixed(0)} %, with charts `
    + `${(charts * 100).toFixed(0)} %`);
  expect(charts).toBeLessThan(0.8);
});
