import { t } from '../i18n/t';
import { esc } from './dom';

/**
 * A page explained, in the order a newcomer needs it (the owner's quality bar, 2026-12-07:
 * "vse poradne rozepis, strohe stranky jsou k nicemu"): what the page is for, how to use it,
 * what each element and number means, how it is worked out and where that stops, the usual
 * mistakes with their fixes, where to read on, and an example to run. Only the lead is open;
 * the rest unfolds on demand, and on a phone the sections wait behind one row, so the page itself
 * stays first.
 *
 * Every number a page passes in is computed by the caller from the code it explains: the text
 * never holds a count of its own.
 */
export interface PageExplanation {
  /** Test id suffix: `explain-<id>`. */
  id: string;
  /** One or two sentences: what the page is for. Always shown. */
  intro: string;
  howTo: readonly string[];
  /** Each element and number on the page, with what it means. */
  elements: ReadonlyArray<{ term: string; meaning: string }>;
  /** How the page works out what it shows. */
  method: string;
  limits: readonly string[];
  mistakes: ReadonlyArray<{ mistake: string; fix: string }>;
  links: ReadonlyArray<{ label: string; href: string }>;
  /** Something to run right now, on the demo athlete when the page needs a camera. */
  example: { text: string; label: string; href: string };
}

export const SECTIONS = ['how', 'elements', 'method', 'mistakes', 'links', 'example'] as const;
export type Section = (typeof SECTIONS)[number];

export const SECTION_TITLE: Record<Section, string> = {
  how: 'Jak stránku používat',
  elements: 'Co znamená každý prvek a číslo',
  method: 'Jak se to počítá a kde to končí',
  mistakes: 'Časté chyby a jak je opravit',
  links: 'Kam dál',
  example: 'Vyzkoušej hned',
};

/** The one row that holds the sections on a phone. */
export const FOLD_TITLE = t('shell.explainFold');

const TEXT = 'text-sm text-gray-700 dark:text-gray-300';
const LINK = 'font-medium text-primary-800 underline underline-offset-2 hover:no-underline '
  + 'dark:text-primary-400';

function body(e: PageExplanation, s: Section): string {
  switch (s) {
    case 'how':
      return `<ol class="list-decimal space-y-1 ps-5 ${TEXT}">${e.howTo.map((x) =>
        `<li>${esc(x)}</li>`).join('')}</ol>`;
    case 'elements':
      return `<dl class="divide-y divide-gray-200 dark:divide-gray-700">${e.elements.map((x) =>
        `<div class="py-2 sm:grid sm:grid-cols-3 sm:gap-4"><dt class="text-sm font-medium
          text-gray-900 dark:text-white">${esc(x.term)}</dt><dd class="mt-1 sm:col-span-2 sm:mt-0
          ${TEXT}">${esc(x.meaning)}</dd></div>`).join('')}</dl>`;
    case 'method':
      return `<p class="${TEXT}">${esc(e.method)}</p>
        <h4 class="mt-3 text-sm font-semibold text-gray-900 dark:text-white">Meze</h4>
        <ul class="list-disc space-y-1 ps-5 ${TEXT}">${e.limits.map((x) =>
          `<li>${esc(x)}</li>`).join('')}</ul>`;
    case 'mistakes':
      return `<ul class="space-y-3">${e.mistakes.map((x) => `<li class="${TEXT}"><span
        class="font-medium text-gray-900 dark:text-white">${esc(x.mistake)}</span>
        <span class="block">Oprava: ${esc(x.fix)}</span></li>`).join('')}</ul>`;
    case 'links':
      return `<ul class="flex flex-wrap gap-x-4 gap-y-2">${e.links.map((x) => `<li><a
        href="${esc(x.href)}" class="${LINK} inline-flex min-h-11 items-center">${esc(x.label)}
        </a></li>`).join('')}</ul>`;
    default:
      return `<p class="${TEXT}">${esc(e.example.text)}</p>
        <a href="${esc(e.example.href)}" class="mt-3 inline-flex min-h-11 items-center
          rounded-lg bg-primary-400 px-5 text-sm font-medium text-gray-900 hover:bg-primary-500
          focus:ring-4 focus:ring-primary-300 focus:outline-none dark:focus:ring-primary-800"
          data-testid="explain-${esc(e.id)}-run">${esc(e.example.label)}</a>`;
  }
}

/** A disclosure's row: its title and an arrow, turned by `turn` while it is open. */
const row = (title: string, turn: string) => `<summary class="flex min-h-11 cursor-pointer
  list-none items-center justify-between gap-2 py-2 text-sm font-semibold text-gray-900
  focus-visible:ring-4 focus-visible:ring-primary-300 focus-visible:outline-none dark:text-white
  dark:focus-visible:ring-primary-800">${esc(title)}<svg class="h-4 w-4 shrink-0
  transition-transform ${turn}" aria-hidden="true" fill="none" viewBox="0 0 24 24"
  stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round"
  d="M19 9l-7 7-7-7"/></svg></summary>`;

/** The explanation block: the lead open, every section a disclosure of its own, and on a phone
 *  all of them behind one row (`phone-fold` in src/styles.css opens it from md up). */
export function explainer(e: PageExplanation): string {
  const sections = SECTIONS.map((s) => `<details class="group border-t border-gray-200
      dark:border-gray-700" data-testid="explain-${esc(e.id)}-${s}">
      ${row(SECTION_TITLE[s], 'group-open:rotate-180')}
      <div class="pb-4">${body(e, s)}</div>
    </details>`).join('');
  return `<section class="mb-4 rounded-lg border border-gray-200 bg-white p-4 sm:p-6
      dark:border-gray-700 dark:bg-gray-800" data-testid="explain-${esc(e.id)}"
      aria-label="O této stránce">
    <p class="mb-3 max-w-3xl text-base text-gray-700 dark:text-gray-300"
      data-testid="explain-${esc(e.id)}-intro">${esc(e.intro)}</p>
    <details class="phone-fold group/fold border-t border-gray-200 md:border-t-0
        dark:border-gray-700" data-testid="explain-${esc(e.id)}-all">
      ${row(FOLD_TITLE, 'group-open/fold:rotate-180')}
      ${sections}
    </details>
  </section>`;
}
