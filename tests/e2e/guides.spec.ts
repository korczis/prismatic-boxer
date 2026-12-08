import { readFileSync } from 'node:fs';
import { PUSHUP_DOWN, PUSHUP_LINE } from '../../src/analysis/pushups';
import { EXERCISES } from '../../src/vision/types';
import { expectFiguresFit, expectUsable, WIDTHS } from './a11y';
import { expect, test } from './fixtures';

const APP = 'app/';
/** Where each constant is defined, as the generator derived it. */
const sources = JSON.parse(readFileSync(new URL('../../src/guides/sources.json',
  import.meta.url), 'utf8')) as Record<string, { path: string; line: number }>;

test('the guides list every exercise and explain the framing overlay', async ({ page }) => {
  await page.goto(`${APP}#/navody`);
  await expect(page.getByTestId('guide-list').locator('a')).toHaveCount(EXERCISES.length);
  await expect(page.getByTestId('guide-card-pushups')).toContainText('hlídá 3 chyby');
  await expect(page.getByTestId('guide-card-armCircles')).toContainText('Horní polovina těla');
  // Every piece of advice the overlay can give is explained.
  for (const a of ['nobody', 'back', 'closer', 'left', 'right', 'ok']) {
    await expect(page.getByTestId(`advice-${a}`)).toBeVisible();
  }
  await expect(page.getByTestId('guide-shot-armCircles-camera')).toHaveAttribute('data-advice',
    'ok');
  await page.getByTestId('guide-card-shadowbox').click();
  await expect(page.getByTestId('guide')).toHaveAttribute('data-exercise', 'shadowbox');
  await page.getByTestId('guide-tab-all').click();
  await expect(page.getByTestId('guide-list')).toBeVisible();
});

test('a guide quotes the analysers\' own thresholds and links each to its line', async ({
  page,
}) => {
  await page.goto(`${APP}#/navody?ex=pushups`);
  await expect(page.getByTestId('breadcrumb')).toContainText('Kliky');
  const down = page.getByTestId('guide-form').locator('[data-name="PUSHUP_DOWN"]');
  await expect(down).toHaveText(`${PUSHUP_DOWN}°`);
  const src = sources.PUSHUP_DOWN;
  await expect(down).toHaveAttribute('href', new RegExp(`${src.path}#L${src.line}$`));
  await expect(page.getByTestId('guide-form').locator('[data-name="PUSHUP_LINE"]'))
    .toHaveText(`${PUSHUP_LINE}°`);
  // Each fault the push-up analyser reports, with the words the app says during a set.
  for (const f of ['shallow', 'hipsSag', 'hipsPike']) {
    await expect(page.getByTestId(`fault-${f}`)).toBeVisible();
  }
  await expect(page.getByTestId('fault-hipsSag')).toContainText('Propadlá záda');
  await expect(page.getByTestId('fault-figure-hipsSag').getByTestId('figure')).toBeVisible();
  await expect(page.getByTestId('guide-need')).toHaveText(
    ['Ramena', 'Lokty', 'Zápěstí', 'Boky', 'Kotníky']);
  await expect(page.getByTestId('guide-body')).toContainText('Celé tělo, bokem ke kameře');
  // From a guide straight to the demo athlete doing the exercise.
  await page.getByTestId('guide-demo').click();
  await expect(page.getByTestId('model-status')).toHaveAttribute('data-state', 'ready');
  await expect(page.getByTestId('detected-exercise')).toHaveAttribute('data-exercise',
    'pushups', { timeout: 15_000 });
});

test('the arm-circle guide shows a good and a too-close camera picture', async ({ page }) => {
  await page.goto(`${APP}#/navody?ex=armCircles`);
  await expect(page.getByTestId('guide-shot-armCircles-camera')).toHaveAttribute(
    'data-advice', 'ok');
  await expect(page.getByTestId('guide-shot-armCircles-camera-close')).toHaveAttribute(
    'data-advice', 'back');
  await expect(page.getByTestId('guide-shot-armCircles-camera-close'))
    .toContainText('Ustup dál');
  await expect(page.getByTestId('guide-start-camera')).toHaveAttribute('href', /src=camera/);
  // The training stage links back to the guide of its exercise.
  await page.goto(`${APP}#/trenink?mode=single&ex=shadowbox`);
  await page.getByTestId('stage-guide').click();
  await expect(page.getByTestId('guide')).toHaveAttribute('data-exercise', 'shadowbox');
});

for (const w of WIDTHS) {
  test(`guides at ${w.name}: figures scale, mobile first, axe`, async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'the widths are set here, not by the project');
    await page.setViewportSize({ width: w.width, height: w.height });
    await page.goto(`${APP}#/navody`);
    expect(await expectFiguresFit(page, '#app img')).toBeGreaterThanOrEqual(5);
    await expectUsable(page);
    for (const ex of ['armCircles', 'pushups', 'shadowbox']) {
      await page.goto(`${APP}#/navody?ex=${ex}`);
      await expect(page.getByTestId('guide')).toHaveAttribute('data-exercise', ex);
      await expectFiguresFit(page, '#app img');
      await expectUsable(page);
    }
  });
}
