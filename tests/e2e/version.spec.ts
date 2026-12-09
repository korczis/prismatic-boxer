import { expect, test } from './fixtures';
import { expectVersion } from './version';

// The version the page runs (ADR 0013 as amended, I035): the app's sidebar and the landing's
// footer show the version derived from the tags and the commits and the commit revision.txt
// names, linked to the release and the commit, on the desktop and on the phone.
// tests/e2e/prod.spec.ts asks the same of production.

test('the app shows the version and the commit it was built from', async ({ page }) => {
  await page.goto('./app/');
  if ((page.viewportSize()?.width ?? 0) < 768) await page.getByTestId('menu').click();
  await expectVersion(page, page.locator('#sidebar'));
  // A training in progress is not left: the links open a tab.
  for (const id of ['version-release', 'version-commit']) {
    await expect(page.locator('#sidebar').getByTestId(id)).toHaveAttribute('target', '_blank');
  }
});

test('the landing\'s footer shows the version and the commit', async ({ page }) => {
  await page.goto('./');
  const footer = page.locator('footer');
  await footer.scrollIntoViewIfNeeded();
  await expectVersion(page, footer);
  await expect(footer.getByTestId('build-version')).toContainText('ze dne');
});
