import {
  ENDPOINTS, itemPath, itemSchema, listPath, listSchema, SCHEMAS,
} from '../../src/api/schema';
import { TOOL_NAMES } from '../../src/api/tools';
import { validate } from '../../src/api/validate';
import { LOCALES, prefixOf } from '../../src/i18n/scheme.mjs';
import type { MessageKey } from '../../src/i18n/generated';
import { translate } from '../../src/i18n/t';
import { expectUsable } from './a11y';
import { expect, test } from './fixtures';
import { unmarkedCzech } from './language';
import { EXERCISES } from '../../src/vision/types';

// The static API (ADR 0015, docs/api.md) as the build serves it, and its page in the app
// (#/api, src/ui/api.ts): every resource with the features it serves and every MCP tool listed
// from the tables, a resource fetched from this same site and shown, the choice kept in the
// address, the old address on the changes page leading there, and every file held to the schema
// the OpenAPI document gives for it.

for (const locale of LOCALES) {
  test(`the API page explains the API and the MCP server in ${locale}`, async ({ page }) => {
    await page.goto(`${prefixOf(locale)}app/#/api`);
    await expect(page.locator('html')).toHaveAttribute('data-route', '/api');
    await expect(page.getByRole('heading', { level: 1 }))
      .toHaveText(translate('api.title', undefined, locale));
    const how = page.getByTestId('api-how');
    await expect(how).toContainText(translate('api.how.title', undefined, locale));
    await expect(how.locator('li')).toHaveText([
      translate('api.how.start', { resources: ENDPOINTS.length }, locale),
      translate('api.how.try', undefined, locale), translate('api.how.openapi', undefined, locale),
      translate('api.how.mcp', { tools: TOOL_NAMES.length }, locale)]);
    await expect(page.getByTestId('api-endpoints').getByTestId('api-endpoint'))
      .toHaveCount(ENDPOINTS.length);
    // Each resource names the features it serves, each a link to its card on the project page.
    for (const e of ENDPOINTS) {
      const links = page.locator(`[data-testid="api-endpoint"][data-id="${e.id}"]`)
        .getByTestId('api-feature');
      await expect(links).toHaveCount(e.features.length);
      for (const [i, f] of e.features.entries()) {
        await expect(links.nth(i)).toHaveAttribute('href', `/${prefixOf(locale)}projekt/#f-${f}`);
        await expect(links.nth(i))
          .toHaveText(translate(`showcase.feature.${f}.title` as MessageKey, undefined, locale));
      }
    }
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

for (const locale of LOCALES) {
  test(`the changes page's old API address leads to the API page in ${locale}`, async ({
    page,
  }) => {
    await page.goto(`${prefixOf(locale)}app/#/zmeny?api`);
    await expect(page).toHaveURL(/#\/api$/);
    await expect(page.getByTestId('api-endpoints').getByTestId('api-endpoint'))
      .toHaveCount(ENDPOINTS.length);
    // A resource tried there is tried here, in the language asked.
    await page.goto(`${prefixOf(locale)}app/#/zmeny?try=routes&lang=en`);
    await expect(page).toHaveURL(/#\/api\?try=routes&lang=en$/);
    await expect(page.getByTestId('api-status')).toContainText(listPath('routes', 'en'));
    // The changes page itself stays where it is, without the API.
    await page.goto(`${prefixOf(locale)}app/#/zmeny`);
    await expect(page.getByTestId('changelog-list')).toBeVisible();
    await expect(page.getByTestId('api-section')).toHaveCount(0);
  });
}

test('a resource is fetched from this site, shown, and kept in the address', async ({ page }) => {
  await page.goto('app/#/api');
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
  await page.goto('app/#/api?try=routes&lang=en');
  await expect(status).toContainText(listPath('routes', 'en'));
  // Changing the language with nothing tried yet fetches nothing.
  await page.goto('app/#/api');
  await page.getByTestId('api-lang').selectOption('en');
  await expect(page.getByTestId('api-output')).toBeHidden();
});

test('a file the site cannot serve is said so, not shown', async ({ page }) => {
  await page.route('**/api/v1/cs/plans.json', (route) => route.fulfill({ status: 404 }));
  await page.goto('app/#/api');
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
