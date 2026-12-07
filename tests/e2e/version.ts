import { readFileSync } from 'node:fs';
import { expect, type Locator, type Page } from '@playwright/test';

// The version line (src/ui/version.ts, ADR 0013), asked of a page by tests/e2e/version.spec.ts
// locally and by tests/e2e/prod.spec.ts on production.

/** The version package.json declares in this checkout. */
export const declared = (): string => JSON.parse(readFileSync('package.json', 'utf8')).version;

/**
 * The version line inside `scope` agrees with package.json and with the site's revision.txt
 * (and with `sha`, the commit production must serve, when given), and links the release notes
 * and the commit.
 */
export async function expectVersion(page: Page, scope: Locator, sha?: string): Promise<void> {
  const revision = (await (await page.request.get('revision.txt')).text()).trim();
  if (sha) expect(revision).toBe(sha);
  const line = scope.getByTestId('build-version');
  await expect(line).toBeVisible();
  const version = declared();
  await expect(line).toHaveAttribute('data-version', version);
  await expect(line).toHaveAttribute('data-sha', revision);
  const release = line.getByTestId('version-release');
  await expect(release).toHaveText(version);
  await expect(release).toHaveAttribute('href',
    `https://github.com/korczis/prismatic-boxer/releases?q=v${version}&expanded=true`);
  const commit = line.getByTestId('version-commit');
  await expect(commit).toHaveText(revision.slice(0, 7));
  await expect(commit).toHaveAttribute('href',
    `https://github.com/korczis/prismatic-boxer/commit/${revision}`);
  await expect(line.locator('time')).toHaveAttribute('datetime', /^\d{4}-\d{2}-\d{2}T/);
}
