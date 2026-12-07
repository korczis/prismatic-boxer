import type { Session } from '../store/types';
import { BTN, CARD, esc } from './dom';
import { href } from './router';
import { journalRank } from './stats';

/** The rank ("hodnost") on the overview: what the journal earned and what the next one needs. */
export function rankCard(sessions: Session[]): string {
  const { rank, next, punches, form, missing } = journalRank(sessions);
  const needs = [
    missing?.punches ? `hodnocených úderů: ${missing.punches}` : '',
    missing?.form ? `bodů techniky: ${missing.form}` : '',
  ].filter(Boolean).join(', ');
  const share = next ? Math.min(100, Math.floor((100 * punches) / next.punches)) : 100;
  return `<div class="${CARD}" data-testid="rank-card" data-rank="${rank?.id ?? ''}">
    <div class="mb-2 flex flex-wrap items-center justify-between gap-2">
      <h2 class="text-xl font-bold text-gray-900 dark:text-white">Hodnost</h2>
      <a href="${rank ? href('/slovnik', { term: `rank-${rank.id}` })
        : href('/slovnik', { group: 'rank' })}" class="${BTN.ghost}" data-testid="rank-link"
        >Jak se počítá</a>
    </div>
    ${rank ? `<p class="text-2xl font-bold text-gray-900 sm:text-3xl dark:text-white"
      data-testid="rank-name">${esc(rank.name)}</p>
    <p class="mt-1 text-sm text-gray-500 dark:text-gray-400">Technika ${form} b, hodnocených
      úderů: ${punches}</p>
    <div class="mt-3 h-2 w-full rounded-full bg-gray-200 dark:bg-gray-700" role="progressbar"
      aria-valuemin="0" aria-valuemax="100" aria-valuenow="${share}"
      aria-label="Údery do další hodnosti">
      <div class="h-2 rounded-full bg-primary-400" style="width:${share}%"></div></div>
    <p class="mt-2 text-sm text-gray-500 dark:text-gray-400" data-testid="rank-next">${next
      ? `Do hodnosti ${esc(next.name)} zbývá ${needs}.` : 'Nejvyšší hodnost.'}</p>`
      : `<p class="text-sm text-gray-500 dark:text-gray-400" data-testid="rank-none">Zatím bez
        hodnosti. Získáš ji shadowboxingem před kamerou, když signál stačí na hodnocení
        úderů.</p>`}
  </div>`;
}
