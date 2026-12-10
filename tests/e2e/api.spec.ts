import {
  ENDPOINTS, itemPath, itemSchema, listPath, listSchema, SCHEMAS,
} from '../../src/api/schema';
import { TOOL_NAMES } from '../../src/api/tools';
import { validate } from '../../src/api/validate';
import { LOCALES, prefixOf } from '../../src/i18n/scheme.mjs';
import { translate } from '../../src/i18n/t';
import { expectUsable } from './a11y';
import { expect, test } from './fixtures';
import { unmarkedCzech } from './language';
import { EXERCISES } from '../../src/vision/types';

// The static API (ADR 0015, docs/api.md) as the build serves it, and its section on the changes
// page (src/ui/api.ts): every resource and every MCP tool listed from the tables, a resource
// fetched from this same site and shown, the choice kept in the address, and every file held to
// the schema the OpenAPI document gives for it.

for (const locale of LOCALES) {
  test(`the changes page explains the API and the MCP server in ${locale}`, async ({ page }) => {
    await page.goto(`${prefixOf(locale)}app/#/zmeny?api`);
    const section = page.getByTestId('api-section');
    await expect(section.getByRole('heading', { level: 2 }))
      .toHaveText(translate('api.title', undefined, locale));
    await expect(section).toBeInViewport();
    await expect(page.getByTestId('api-endpoints').getByTestId('api-endpoint'))
      .toHaveCount(ENDPOINTS.length);
    await expect(page.getByTestId('api-mcp')).toBeVisible();
    await expect(page.getByTestId('api-tool')).toHaveText([...TOOL_NAMES]);
    await expect(page.getByTestId('api-local'))
      .toHaveText(translate('api.local', undefined, locale));
    await expect(page.getByTestId('api-mcp-command')).toContainText('node scripts/mcp.mjs');
    await expect(page.getByTestId('api-lang')).toHaveValue(locale);
    const first = page.getByTestId('api-endpoint').first();
    await expect(first.getByTestId('api-file')).toHaveCount(LOCALES.length);
    await expect(first.getByTestId('api-file').first())
      .toHaveAttribute('href', `/${listPath(ENDPOINTS[0].id, LOCALES[0])}`);
    for (const id of ['api-index', 'api-openapi', 'api-docs', 'api-mcp-docs']) {
      await expect(page.getByTestId(id)).toHaveAttribute('href', /api\/v1\/|github\.com/);
    }
    if (locale === 'en') expect(await unmarkedCzech(page, '#api')).toEqual([]);
    await expectUsable(page);
  });
}

test('a resource is fetched from this site, shown, and kept in the address', async ({ page }) => {
  await page.goto('app/#/zmeny');
  await expect(page.getByTestId('api-output')).toBeHidden();
  await page.locator('[data-testid="api-try"][data-id="exercises"]').click();
  const status = page.getByTestId('api-status');
  await expect(status).toContainText(`${listPath('exercises', 'cs')}: ${EXERCISES.length} `);
  await expect(page.getByTestId('api-result')).toContainText('"api": "boxer/v1"');
  await expect(page).toHaveURL(/try=exercises/);
  await page.getByTestId('api-lang').selectOption('en');
  await expect(page).toHaveURL(/lang=en/);
  await expect(status).toContainText(listPath('exercises', 'en'));
  await expect(page.getByTestId('api-result')).toHaveAttribute('lang', 'en');
  // A long document is shown in part; its link opens all of it.
  await page.locator('[data-testid="api-try"][data-id="glossary"]').click();
  await expect(page.getByTestId('api-result')).toContainText(
    translate('api.truncated', undefined, 'cs'));
  // The address opens the same view.
  await page.goto('app/#/zmeny?try=routes&lang=en');
  await expect(status).toContainText(listPath('routes', 'en'));
  // Changing the language with nothing tried yet fetches nothing.
  await page.goto('app/#/zmeny?api');
  await page.getByTestId('api-lang').selectOption('en');
  await expect(page.getByTestId('api-output')).toBeHidden();
});

test('a file the site cannot serve is said so, not shown', async ({ page }) => {
  await page.route('**/api/v1/cs/plans.json', (route) => route.fulfill({ status: 404 }));
  await page.goto('app/#/zmeny?api');
  await page.locator('[data-testid="api-try"][data-id="plans"]').click();
  await expect(page.getByTestId('api-status')).toHaveText(translate('api.failed',
    { path: listPath('plans', 'cs'), reason: 'HTTP 404' }, 'cs'));
  await expect(page.getByTestId('api-result')).toHaveText('');
});

test('every file of the API is served by the build, held to the schema OpenAPI gives it', async ({
  request,
}) => {
  const get = async (path: string) => {
    const res = await request.get(path);
    expect(res.ok(), path).toBe(true);
    expect(res.headers()['content-type'], path).toContain('json');
    return res.json();
  };
  const index = await get('api/v1/index.json');
  expect(validate(index, SCHEMAS.Index, SCHEMAS)).toEqual([]);
  expect(index.revision).toBe((await (await request.get('revision.txt')).text()).trim());
  const openapi = await get('api/v1/openapi.json');
  const schemas = openapi.components.schemas;
  expect(Object.keys(openapi.paths)).toContain('/api/v1/{lang}/exercises.json');
  for (const locale of LOCALES) {
    for (const e of ENDPOINTS) {
      const doc = await get(listPath(e.id, locale));
      expect(validate(doc, listSchema(e.schema), schemas), `${locale} ${e.id}`).toEqual([]);
      expect(doc.revision).toBe(index.revision);
      if (!e.item) continue;
      const key = doc.items[0][e.key];
      expect(validate(await get(itemPath(e.id, key, locale)), itemSchema(e.item), schemas))
        .toEqual([]);
    }
  }
});
