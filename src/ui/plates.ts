import type { Ref } from '../entities/types';
import { platesAbout, plateTitle, plateUrl, type Plate } from '../landing/family';
import { CARD, CARD_LINK, esc } from './dom';

/**
 * The algoglyph plates that explain a row of the app, as one panel of cards. Which plate
 * explains what is declared once, in PLATES' `about` (src/landing/family.ts); an entity page and
 * a glossary entry both ask here with the row they show, so neither types a link of its own.
 */

/** One plate as a card: its catalogue title, a model badge where it simulates physics, and why
 *  it belongs to this row. The title is algoglyph's own, in English. */
function plateCard(p: Plate): string {
  return `<li><a href="${esc(plateUrl(p.id))}" target="_blank" rel="noopener" data-card
    data-testid="plate-card" data-plate="${esc(p.id)}" class="${CARD_LINK} block min-h-11">
    <span class="flex flex-wrap items-center gap-2"><span lang="en" class="text-base
      font-semibold text-gray-900 dark:text-white">${esc(plateTitle(p.id))}</span>${p.model
      ? `<span class="rounded-md bg-yellow-100 px-2.5 py-0.5 text-xs font-medium text-yellow-800
        dark:bg-yellow-900 dark:text-yellow-300" data-testid="plate-model">model</span>` : ''}
    </span>
    <span class="mt-1 block text-sm text-gray-600 dark:text-gray-300">${esc(p.body.cs)}</span>
    <span class="sr-only">(algoglyph, otevře se v nové záložce)</span></a></li>`;
}

/** The panel for a row, or nothing when no plate explains it. `heading` is the level the
 *  surrounding page gives its parts (2 on an entity page, 3 inside a glossary entry). */
export function platesHtml(r: Ref, heading: 2 | 3): string {
  const plates = platesAbout(r);
  if (!plates.length) return '';
  const h = `h${heading}`;
  const size = heading === 2 ? 'text-xl font-bold' : 'text-sm font-semibold';
  return `<section class="${heading === 2 ? CARD : 'mt-4'}" aria-labelledby="plates-title"
    data-testid="plates" data-ref="${esc(`${r.kind}/${r.id}`)}">
    <${h} id="plates-title" class="${size} text-gray-900 dark:text-white">Vysvětlení na
      algoglyphu</${h}>
    <p class="mt-1 mb-3 text-sm text-gray-600 dark:text-gray-400">Živé simulace v sesterské
      galerii, na syntetických datech; z tvé kamery nevidí nic.</p>
    <ul class="grid grid-cols-1 gap-3 md:grid-cols-2">${plates.map(plateCard).join('')}</ul>
  </section>`;
}
