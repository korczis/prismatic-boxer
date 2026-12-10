// The derived parts of docs/api.md and docs/mcp.md: the static API's resources and the MCP
// server's tools, read from the tables the files and the server are made from (src/api/schema.ts,
// src/api/tools.ts) through Vite's SSR loader, so the pages list exactly what is served.
import { table } from './regions.mjs';

const SITE = 'https://korczis.github.io/prismatic-boxer/';
const cell = (s) => String(s).replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();
/** The features a resource or tool serves, each linked to its record (from docs/). */
const served = (features) => features.map((f) => `[${f}](../.ai/repo/features/${f}.md)`)
  .join(', ') || '—';

/** The modules the regions read, loaded through `load`. */
export async function loadApi(load) {
  const [schema, tools, t] = await Promise.all([load('/src/api/schema.ts'),
    load('/src/api/tools.ts'), load('/src/i18n/t.ts')]);
  return { schema, tools, t };
}

/** docs/api.md: every resource, its files in each language, the schema of a row, its features. */
export function endpointsRegion({ schema, t }, locales) {
  return table(['Resource', 'What it holds', 'Files', 'One row', 'Row schema', 'Read from',
    'Serves'],
    schema.ENDPOINTS.map((e) => [
      `**${cell(t.textOf(schema.endpointTitle(e.id)).en)}**`,
      cell(t.textOf(schema.endpointText(e.id)).en),
      locales.map((l) => `[\`${l}\`](${SITE}${schema.listPath(e.id, l)})`).join(' · '),
      e.item ? `\`${e.id}/{${e.key}}.json\`` : '—',
      `\`${e.item ? `${e.schema}, ${e.item}` : e.schema}\``,
      e.sources.map((s) => `[\`${s}\`](../${s})`).join(' '),
      served(e.features),
    ]));
}

/** docs/mcp.md: every tool with its arguments and its features, as tools/list gives them. */
export function toolsRegion({ tools }, fixtures) {
  const args = (s) => Object.entries(s.properties ?? {}).map(([k, v]) =>
    `\`${k}\`${(s.required ?? []).includes(k) ? '' : '?'}${v.enum?.length
      ? ` (${v.enum.join(', ')})` : ''}`).join(', ') || '—';
  return table(['Tool', 'Arguments', 'What it answers', 'Serves'], tools.toolDefinitions(fixtures)
    .map((d) => [`\`${d.name}\``, args(d.inputSchema), cell(d.description),
      served(d._meta[tools.FEATURES_META])]));
}
