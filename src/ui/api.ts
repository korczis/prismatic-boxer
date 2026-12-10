// The API page (#/api, ADR 0015): what the static API under api/v1/ holds, each resource with its
// files in both languages, the features it serves and a button that fetches it from this same
// site and shows it, the OpenAPI document, and the MCP server that answers from the same
// documents. Every row is the API's table (src/api/schema.ts) and every tool name the server's
// (src/api/tools.ts); the tried resource and its language are kept in the address
// (#/api?try=exercises&lang=en). The address it had inside the changes page (#/zmeny?api, and
// #/zmeny?try=…) leads here (apiAddress in src/ui/changelog.ts).

import {
  API_ROOT, ENDPOINTS, endpointText, endpointTitle, itemPath, listPath,
} from '../api/schema';
import { TOOL_NAMES } from '../api/tools';
import type { MessageKey } from '../i18n/generated';
import { pageLocale } from '../i18n/locale';
import { isLocale, LOCALES, prefixOf, type Locale } from '../i18n/scheme.mjs';
import { html, t, translate } from '../i18n/t';
import { REPO_URL } from '../landing/story';
import { BTN, esc, icon, INPUT, PANEL, pageHeader } from './dom';
import { parse, setParams, type Route } from './router';

const LINK = 'font-medium text-primary-800 underline hover:no-underline dark:text-primary-400';
const CODE = 'rounded-sm bg-gray-100 px-1.5 py-0.5 font-mono text-xs text-gray-900 '
  + '[overflow-wrap:anywhere] dark:bg-gray-700 dark:text-gray-100';
/** How much of a document the page shows; the whole file is one link away. */
export const SHOWN = 6000;
/** The MCP server's command, as docs/mcp.md gives it. */
const COMMAND = 'node scripts/mcp.mjs';

/** A file of this site, under its base. */
const site = (path: string): string => `${import.meta.env.BASE_URL}${path}`;
const external = (href: string, label: string, testid: string) => `<a href="${esc(href)}"
  target="_blank" rel="noopener" data-testid="${testid}" class="${LINK} inline-flex min-h-11
  items-center">${esc(label)}</a>`;

/** The features a resource serves, each leading to its card on the project page. */
function servesHtml(features: readonly string[]): string {
  const at = `${import.meta.env.BASE_URL}${prefixOf(pageLocale())}projekt/#f-`;
  return `<p class="text-xs text-gray-500 dark:text-gray-400" data-testid="api-serves">${
    esc(t('api.serves'))} ${features.map((f) => `<a href="${esc(`${at}${f}`)}"
    data-testid="api-feature" data-feature="${esc(f)}" class="${LINK} inline-flex min-h-11
    items-center">${esc(translate(`showcase.feature.${f}.title` as MessageKey))}</a>`)
    .join(', ')}</p>`;
}

function endpointHtml(id: string, item: boolean, features: readonly string[], lang: Locale,
): string {
  const files = LOCALES.map((l) => `<a href="${esc(site(listPath(id, l)))}" target="_blank"
    rel="noopener" data-testid="api-file" data-lang="${l}" class="${LINK} inline-flex min-h-11
    items-center"><code class="${CODE}">${esc(listPath(id, l))}</code></a>`).join(' ');
  const one = item ? `<p class="text-xs text-gray-500 dark:text-gray-400">${
    html('api.one', { path: `<code class="${CODE}">${esc(itemPath(id, '{id}', lang)
      .replace('%7Bid%7D', '{id}'))}</code>` })}</p>` : '';
  return `<li class="${PANEL} flex flex-col gap-2" data-testid="api-endpoint" data-id="${id}">
    <h4 class="text-base font-semibold text-gray-900 dark:text-white">${
      esc(translate(endpointTitle(id)))}</h4>
    <p class="text-sm text-gray-600 dark:text-gray-300">${esc(translate(endpointText(id)))}</p>
    <div class="flex flex-wrap gap-x-3">${files}</div>${one}${servesHtml(features)}
    <button type="button" data-testid="api-try" data-id="${id}" class="${BTN.secondary}
      mt-auto self-start">${icon('play', 'me-2 h-4 w-4')}${esc(t('api.try'))}</button></li>`;
}

/** The API page (#/api): its title, what it is for, and the section; returns its cleanup. */
export function renderApi(root: HTMLElement, route: Route): () => void {
  root.innerHTML = `${pageHeader(t('api.title'), [[t('api.title'), '#/api']])}
    <section id="api" data-testid="api-section"></section>`;
  return mountApi(root.querySelector<HTMLElement>('#api')!, route);
}

/** Draws the API into `root`; returns its cleanup. */
export function mountApi(root: HTMLElement, route: Route): () => void {
  const asked = route.params.get('lang');
  let lang: Locale = isLocale(asked) ? asked : pageLocale();
  const option = (l: Locale) => `<option value="${l}"${l === lang ? ' selected' : ''}>${
    esc(t(`api.lang.${l}` as 'api.lang.cs'))}</option>`;
  const tools = TOOL_NAMES.map((n) => `<li><code class="${CODE}" data-testid="api-tool">${
    esc(n)}</code></li>`).join('');

  const steps = [t('api.how.start', { resources: ENDPOINTS.length }), t('api.how.try'),
    t('api.how.openapi'), t('api.how.mcp', { tools: TOOL_NAMES.length })]
    .map((x) => `<li>${esc(x)}</li>`).join('');
  root.innerHTML = `<p class="mb-2 max-w-3xl text-sm text-gray-600 dark:text-gray-300">${
      esc(t('api.intro'))}</p>
    <p class="mb-4 max-w-3xl text-sm text-gray-600 dark:text-gray-300"
      data-testid="api-local">${icon('check', 'me-1 inline h-4 w-4 text-primary-700')}${
      esc(t('api.local'))}</p>
    <div class="mb-6 flex flex-wrap gap-x-4">
      <a href="${esc(site(`${API_ROOT}index.json`))}" target="_blank" rel="noopener"
        data-testid="api-index" class="${LINK} inline-flex min-h-11 items-center">${
        esc(t('api.index'))}</a>
      <a href="${esc(site(`${API_ROOT}openapi.json`))}" target="_blank" rel="noopener"
        data-testid="api-openapi" class="${LINK} inline-flex min-h-11 items-center">${
        esc(t('api.openapi'))}</a>
      ${external(`${REPO_URL}/blob/main/docs/api.md`, t('api.docs'), 'api-docs')}
    </div>
    <div class="${PANEL} mb-6" data-testid="api-how">
      <h2 class="mb-2 flex items-center gap-2 text-lg font-semibold text-gray-900
        dark:text-white">${icon('code', 'h-5 w-5 text-primary-700')}${esc(t('api.how.title'))}</h2>
      <ol class="list-decimal space-y-1 ps-5 text-sm text-gray-700 dark:text-gray-300">${
        steps}</ol>
    </div>
    <div class="mb-8">
      <div class="mb-3 flex flex-wrap items-end justify-between gap-3">
        <h3 class="text-lg font-semibold text-gray-900 dark:text-white">${
          esc(t('api.resources'))}</h3>
        <div><label for="api-lang" class="mb-1 block text-sm font-medium text-gray-900
          dark:text-white">${esc(t('api.langLabel'))}</label>
          <select id="api-lang" data-testid="api-lang" class="${INPUT} min-h-11">${
            LOCALES.map(option).join('')}</select></div>
      </div>
      <ul class="grid grid-cols-1 gap-4 md:grid-cols-2" data-testid="api-endpoints"></ul>
      <div class="${PANEL} mt-4" data-testid="api-output" hidden>
        <p class="mb-2 text-sm font-medium text-gray-900 dark:text-white" data-testid="api-status"
          aria-live="polite"></p>
        <pre class="max-h-96 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-gray-50
          p-3 font-mono text-xs text-gray-900 dark:bg-gray-900 dark:text-gray-100"
          data-testid="api-result" tabindex="0"></pre>
      </div>
    </div>
    <div class="${PANEL}" data-testid="api-mcp">
      <h3 class="mb-2 text-lg font-semibold text-gray-900 dark:text-white">${
        esc(t('api.mcp.title'))}</h3>
      <p class="mb-3 max-w-3xl text-sm text-gray-600 dark:text-gray-300">${
        esc(t('api.mcp.intro'))}</p>
      <pre class="mb-3 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-gray-50 p-3
        font-mono text-xs text-gray-900 dark:bg-gray-900 dark:text-gray-100"
        data-testid="api-mcp-command">${esc(COMMAND)}
claude mcp add boxer -- ${esc(COMMAND)}</pre>
      <p class="mb-2 text-sm text-gray-600 dark:text-gray-300">${
        esc(t('api.mcp.tools', { n: TOOL_NAMES.length }))}</p>
      <ul class="mb-3 flex flex-wrap gap-2">${tools}</ul>
      ${external(`${REPO_URL}/blob/main/docs/mcp.md`, t('api.mcp.docs'), 'api-mcp-docs')}
    </div>`;

  const list = root.querySelector<HTMLElement>('[data-testid="api-endpoints"]')!;
  const output = root.querySelector<HTMLElement>('[data-testid="api-output"]')!;
  const status = root.querySelector<HTMLElement>('[data-testid="api-status"]')!;
  const result = root.querySelector<HTMLElement>('[data-testid="api-result"]')!;
  let gone = false;
  const paint = () => {
    list.innerHTML = ENDPOINTS.map((e) => endpointHtml(e.id, !!e.item, e.features, lang))
      .join('');
  };

  const tryOut = async (id: string) => {
    const path = listPath(id, lang);
    output.hidden = false;
    status.textContent = t('api.loading', { path });
    result.textContent = '';
    try {
      // network: a static file of this same site (dist/api/v1/), nothing of the user is sent
      const response = await fetch(site(path));
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const text = await response.text();
      const doc = JSON.parse(text) as { count: number; revision: string };
      if (gone) return;
      status.textContent = t('api.status', { path, count: doc.count,
        kb: Math.ceil(text.length / 1024), revision: doc.revision.slice(0, 7) });
      // The words of the document are its tree's language, whatever the page speaks.
      result.lang = path.split('/')[2];
      const pretty = JSON.stringify(doc, null, 2);
      result.textContent = pretty.length > SHOWN
        ? `${pretty.slice(0, SHOWN)}\n… ${t('api.truncated')}` : pretty;
    } catch (e) {
      if (gone) return;
      status.textContent = t('api.failed', { path, reason: (e as Error).message });
    }
  };

  paint();
  root.addEventListener('click', (ev) => {
    const button = (ev.target as HTMLElement).closest<HTMLElement>('[data-testid="api-try"]');
    if (!button) return;
    setParams({ try: button.dataset.id! });
    void tryOut(button.dataset.id!);
  });
  root.querySelector<HTMLSelectElement>('[data-testid="api-lang"]')!
    .addEventListener('change', (ev) => {
      lang = (ev.target as HTMLSelectElement).value as Locale;
      setParams({ lang });
      paint();
      const tried = parse().params.get('try');
      if (tried) void tryOut(tried);
    });
  const first = route.params.get('try');
  if (first && ENDPOINTS.some((e) => e.id === first)) void tryOut(first);
  return () => {
    gone = true;
  };
}
