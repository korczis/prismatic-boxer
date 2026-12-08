import { readFileSync } from 'node:fs';
import { FOLD_TITLE, SECTIONS } from '../../src/ui/explain';
import { expectUsable, onItsDevice, unfold, WIDTHS } from './a11y';
import { expect, test } from './fixtures';

const APP = 'app/';
const PLANS = (JSON.parse(readFileSync(new URL('../../src/workout/plans.json', import.meta.url),
  'utf8')) as { plans: Array<{ id: string; name: string }> }).plans;

// The owner's quality bar: every page says what it is for, how to use it, what each element
// means, how it is worked out and its limits, the usual mistakes, where to go on, and an
// example to run, folded so that the page itself stays first.

test('the plans page explains itself, section by section, and runs its example', async ({
  page,
}) => {
  await page.goto(`${APP}#/plany`);
  const box = page.getByTestId('explain-plans');
  await expect(page.getByTestId('explain-plans-intro')).toContainText(`${PLANS.length} plán`);
  await unfold(page, 'plans');
  for (const s of SECTIONS) {
    const d = page.getByTestId(`explain-plans-${s}`);
    await expect(d).not.toHaveAttribute('open', '');
    await d.locator('summary').click();
    await expect(d).toHaveAttribute('open', '');
  }
  await expect(box).toContainText('Oprava:');
  await page.getByTestId('explain-plans-run').click();
  await expect(page).toHaveURL(new RegExp(`plan=${PLANS[0].id}.*src=demo|src=demo.*plan=${PLANS[0].id}`));
  await expect(page.getByTestId('stage')).toHaveAttribute('data-mode', 'routine');
});

test('a plan explains itself with its own numbers', async ({ page }) => {
  const plan = PLANS[PLANS.length - 1];
  await page.goto(`${APP}#/plany?plan=${plan.id}`);
  await expect(page.getByTestId('explain-plan-intro')).toContainText(plan.name);
  await unfold(page, 'plan');
  await page.getByTestId('explain-plan-links').locator('summary').click();
  await page.getByTestId('explain-plan-links').getByText('Návody ke cvikům').click();
  await expect(page).toHaveURL(/#\/navody/);
});

for (const w of WIDTHS) {
  test(`the explainer opened at ${w.name}: axe, thumb-sized, no sideways scroll`, async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'desktop', 'the widths are set here, not by the project');
    await page.setViewportSize({ width: w.width, height: w.height });
    for (const [path, id] of [['plany', 'plans'], ['slovnik', 'glossary'], ['', 'overview'],
      ['nastaveni', 'settings'], ['analyzator', 'analyser']]) {
      await page.goto(`${APP}#/${path}`);
      await unfold(page, id);
      for (const s of SECTIONS) {
        await page.getByTestId(`explain-${id}-${s}`).locator('summary').click();
      }
      await expectUsable(page);
    }
  });
}

test('on a phone the explanation is a lead and one row, and the first plan is on the screen', async ({
  page, isMobile,
}) => {
  onItsDevice(isMobile, 375);
  await page.setViewportSize({ width: 375, height: 812 });
  const how = (id: string) => page.getByTestId(`explain-${id}-how`);
  for (const [path, id] of [['nastaveni', 'settings'], ['plany', 'plans']]) {
    await page.goto(`${APP}#/${path}`);
    await expect(page.getByTestId(`explain-${id}-intro`)).toBeVisible();
    await expect(how(id)).toBeHidden();
  }
  await expect(page.getByTestId('plan-list').getByRole('heading').first()).toBeInViewport();
  const row = page.getByTestId('explain-plans-all').locator('> summary');
  await expect(row).toHaveText(FOLD_TITLE);
  await row.click();
  await expect(how('plans')).toBeVisible();
  await row.click();
  await expect(how('plans')).toBeHidden();
  // A screen turned wide has room for the sections and drops the row.
  await page.setViewportSize({ width: 812, height: 900 });
  await expect(how('plans')).toBeVisible();
  await expect(row).toBeHidden();
  await how('plans').locator('summary').click();
  await expect(how('plans').getByRole('listitem').first()).toBeVisible();
});

test('the glossary explains itself and opens its example full screen', async ({ page }) => {
  await page.goto(`${APP}#/slovnik`);
  await expect(page.getByTestId('explain-glossary-intro')).toContainText(/\d+ hesel v \d+ skupinách/);
  await unfold(page, 'glossary');
  await page.getByTestId('explain-glossary-mistakes').locator('summary').click();
  await expect(page.getByTestId('explain-glossary-mistakes')).toContainText('Pojmy');
  await page.getByTestId('explain-glossary-example').locator('summary').click();
  await page.getByTestId('explain-glossary-run').click();
  await expect(page).toHaveURL(/term=.*max=1/);
  // An open term keeps the page for itself: the explainer stays on the list.
  await expect(page.getByTestId('explain-glossary')).toHaveCount(0);
});

test('the home page explains itself below the page, with the goal from the journal', async ({
  page,
}) => {
  await page.goto(APP);
  await expect(page.getByTestId('hero')).toBeVisible();
  await expect(page.getByTestId('explain-overview-intro')).toContainText(/Cíl je \d+ (den|dny|dní) /);
  await unfold(page, 'overview');
  await page.getByTestId('explain-overview-elements').locator('summary').click();
  await expect(page.getByTestId('explain-overview-elements')).toContainText('Hodnost');
  await page.getByTestId('explain-overview-example').locator('summary').click();
  await page.getByTestId('explain-overview-run').click();
  await expect(page.getByTestId('stage')).toHaveAttribute('data-mode', 'auto');
});

test('the settings explain themselves and a wrong goal is refused with the range they quote', async ({
  page,
}) => {
  await page.goto(`${APP}#/nastaveni`);
  await unfold(page, 'settings');
  await page.getByTestId('explain-settings-elements').locator('summary').click();
  const text = await page.getByTestId('explain-settings-elements').innerText();
  const [, max] = /1 až (\d+) dní/.exec(text)!;
  await page.getByTestId('f-goal').fill(String(Number(max) + 1));
  await page.getByTestId('save-settings').click();
  await expect(page.getByTestId('settings-error')).toContainText(`od 1 do ${max}`);
  await page.getByTestId('explain-settings-example').locator('summary').click();
  await page.getByTestId('explain-settings-run').click();
  await expect(page.getByTestId('stage')).toHaveAttribute('data-mode', 'routine');
});

test('the laboratory explains the exercise and its example retunes the run, back at the top', async ({
  page,
}) => {
  await page.goto(`${APP}#/analyzator?ex=squats`);
  await expect(page.getByTestId('explain-analyser-intro')).toContainText(/^Dřepy: záznam má \d+ s/);
  await unfold(page, 'analyser');
  await page.getByTestId('explain-analyser-example').locator('summary').click();
  const base = await page.getByTestId('analyser-base-count').innerText();
  await page.getByTestId('explain-analyser-run').click();
  await expect(page).toHaveURL(/ex=squats&SQUAT_DOWN=70/);
  await expect(page.getByTestId('analyser-count')).not.toHaveText(base);
  await expect(page.getByTestId('analyser-canvas')).toBeInViewport();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});
