import { expect, test } from './fixtures';

const APP = 'app/';

test('settings change the exercises, the routine and the goal', async ({ page }) => {
  await page.goto(`${APP}#/nastaveni`);
  await page.getByTestId('f-acFwd').fill('30');
  await page.getByTestId('f-puSets').fill('10, 5');
  await page.getByTestId('f-goal').fill('4');
  await page.getByTestId('f-order0').selectOption('shadowbox');
  await page.getByTestId('f-order1').selectOption('pushups');
  await page.getByTestId('f-order2').selectOption('');
  await page.getByTestId('f-confirmBetween').uncheck();
  await page.getByTestId('save-settings').click();
  await expect(page.getByTestId('toast')).toContainText('Nastavení uloženo');
  await page.reload();
  await expect(page.getByTestId('f-acFwd')).toHaveValue('30');
  await expect(page.getByTestId('f-puSets')).toHaveValue('10, 5');
  await expect(page.getByTestId('f-confirmBetween')).not.toBeChecked();
  await page.goto(APP);
  await expect(page.getByTestId('quick-pushups')).toContainText('10 + 5 kliků');
  await expect(page.getByTestId('quick-armCircles')).toContainText('3 série · 30 + 90 s');
  await expect(page.getByTestId('goal-card')).toContainText('z 4');
  await expect(page.getByTestId('hero')).toContainText('Sestava: Shadowboxing → Kliky');
});

test('a wrong value is refused with a Czech explanation', async ({ page }) => {
  await page.goto(`${APP}#/nastaveni`);
  await page.getByTestId('f-puSets').fill('hodně');
  await page.getByTestId('save-settings').click();
  await expect(page.getByTestId('settings-error')).toContainText('Kliky, série');
  await page.getByTestId('f-puSets').fill('12, 8');
  await page.getByTestId('f-sbRounds').fill('0');
  await page.getByTestId('save-settings').click();
  await expect(page.getByTestId('settings-error')).toContainText('Shadowboxing, kola');
  await page.getByTestId('f-sbRounds').fill('3');
  await page.getByTestId('f-order1').selectOption('armCircles');
  await page.getByTestId('save-settings').click();
  await expect(page.getByTestId('settings-error')).toContainText('každý cvik nejvýš jednou');
});

test('every cue can be heard before training, sound and speech are switchable', async ({
  page,
}) => {
  await page.goto(`${APP}#/nastaveni`);
  for (const cue of ['start', 'turn', 'rest', 'ready', 'countdown', 'done', 'padHit',
    'padMiss']) {
    const b = page.getByTestId(`preview-${cue}`);
    await b.click();
    await expect(b).toHaveAttribute('data-played', '1');
  }
  await page.getByTestId('f-muted').check();
  await page.getByTestId('f-speech').uncheck();
  await page.getByTestId('save-settings').click();
  await page.reload();
  await expect(page.getByTestId('f-muted')).toBeChecked();
  await expect(page.getByTestId('f-speech')).not.toBeChecked();
  // Even muted, a preview plays: it is what the person asked to hear.
  await page.getByTestId('preview-start').click();
  await expect(page.getByTestId('preview-start')).toHaveAttribute('data-played', '1');
});

test('the theme can be chosen in settings', async ({ page }) => {
  await page.goto(`${APP}#/nastaveni`);
  await page.getByTestId('f-theme').selectOption('light');
  await expect(page.locator('html')).not.toHaveClass(/dark/);
  await page.getByTestId('f-theme').selectOption('dark');
  await expect(page.locator('html')).toHaveClass(/dark/);
});

test('damaged saved preferences fall back to the defaults instead of breaking the app', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('boxer.sound.v1', '{not json');
    localStorage.setItem('boxer.draft.ui.v1', '{not json');
  });
  await page.goto(`${APP}#/`);
  await expect(page.getByTestId('hero')).toBeVisible();
  await page.goto(`${APP}#/nastaveni`);
  await expect(page.getByTestId('f-muted')).not.toBeChecked();
  await expect(page.getByTestId('f-speech')).toBeChecked();
});
