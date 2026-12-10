/**
 * The OpenAPI 3.1 document of the static API (`api/v1/openapi.json`), generated from the same
 * table the files are written from (src/api/schema.ts): a path per resource and language, a path
 * per row's document, every schema under `components.schemas`, each operation marked with the
 * features it serves (`x-features`). Nothing about a path is typed here.
 */
import { LOCALES, SITE_URL } from '../i18n/scheme.mjs';
import { textOf } from '../i18n/t';
import {
  API_ROOT, CATALOGUE_FEATURES, ENDPOINTS, endpointText, endpointTitle, itemSchema, listSchema,
  SCHEMAS, type Schema,
} from './schema';

const json = (schema: Schema) => ({
  description: 'The document, a static file of the site.',
  content: { 'application/json': { schema } },
});
const missing = { description: 'No such file: an unknown language, resource or row.' };
const ref = (name: string): Schema => ({ $ref: `#/components/schemas/${name}` });
const pascal = (id: string) => id[0].toUpperCase() + id.slice(1);
const LANG = {
  name: 'lang', in: 'path', required: true, description: 'The language of the words.',
  schema: { type: 'string', enum: [...LOCALES] },
};

/** The OpenAPI document of a build of `version`. */
export function openapi(meta: { version: string }): Record<string, unknown> {
  const paths: Record<string, unknown> = {
    [`/${API_ROOT}index.json`]: { get: {
      operationId: 'index', summary: 'The catalogue: every resource, its count and its URLs.',
      tags: ['catalogue'], 'x-features': CATALOGUE_FEATURES,
      responses: { 200: json(ref('Index')) },
    } },
    [`/${API_ROOT}openapi.json`]: { get: {
      operationId: 'openapi', summary: 'This document.', tags: ['catalogue'],
      'x-features': CATALOGUE_FEATURES, responses: { 200: json({ type: 'object' }) },
    } },
  };
  const schemas: Record<string, Schema> = { ...SCHEMAS };
  for (const e of ENDPOINTS) {
    const title = textOf(endpointTitle(e.id)).en;
    schemas[`${pascal(e.id)}List`] = listSchema(e.schema);
    paths[`/${API_ROOT}{lang}/${e.id}.json`] = { get: {
      operationId: `list_${e.id}`, summary: title, description: textOf(endpointText(e.id)).en,
      tags: [e.id], 'x-features': e.features, parameters: [LANG],
      responses: { 200: json(ref(`${pascal(e.id)}List`)), 404: missing },
    } };
    if (!e.item) continue;
    schemas[`${e.item}Document`] = itemSchema(e.item);
    paths[`/${API_ROOT}{lang}/${e.id}/{${e.key}}.json`] = { get: {
      operationId: `get_${e.id}`, summary: `${title}: one`, tags: [e.id],
      'x-features': e.features,
      parameters: [LANG, { name: e.key, in: 'path', required: true, schema: { type: 'string' },
        description: `The row's \`${e.key}\`, as its list gives it.` }],
      responses: { 200: json(ref(`${e.item}Document`)), 404: missing },
    } };
  }
  return {
    openapi: '3.1.0',
    jsonSchemaDialect: 'https://spec.openapis.org/oas/3.1/dialect/base',
    info: {
      title: 'Prismatic BoxER static API',
      version: meta.version,
      summary: 'The registries of the app as static JSON files, derived when the site is built.',
      description: 'Every file is generated from the same registries the app reads (exercises, '
        + 'thresholds, techniques, glossary, plans, academy, changelog, entity kinds, routes) and '
        + 'served by GitHub Pages beside the site. Read-only, no authentication, nothing about a '
        + 'person: the journal never leaves the device.',
      license: { name: 'MIT', identifier: 'MIT' },
    },
    servers: [{ url: SITE_URL.replace(/\/$/, ''), description: 'GitHub Pages' }],
    externalDocs: { url: 'https://github.com/korczis/prismatic-boxer/blob/main/docs/api.md' },
    paths,
    components: { schemas },
  };
}
