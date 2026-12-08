import { PRESET_VIEWS, type CameraState } from '../viz3d/spec';
import { CARD_SPEEDS, CARD_VIEWS, hasSides, type CardSettings } from './card-state';

/** The controls of a live card (src/landing/cards.ts) as HTML, and the camera they ask for. */

const FIELD = 'block min-h-12 w-full rounded-lg border border-gray-300 bg-white p-2.5 text-base '
  + 'text-gray-900 focus:border-primary-500 focus:ring-primary-500 dark:border-gray-700 '
  + 'dark:bg-gray-800 dark:text-white';
const BTN = 'inline-flex min-h-12 items-center justify-center rounded-lg border border-gray-300 '
  + 'bg-white px-3 text-sm font-medium text-gray-900 hover:bg-gray-100 focus:ring-4 '
  + 'focus:ring-primary-300 dark:border-gray-700 dark:bg-gray-800 dark:text-white '
  + 'dark:hover:bg-gray-700';

/** The camera a card's settings ask for; the right flank is the left one mirrored. */
export function cameraFor(s: CardSettings, own: readonly number[]): CameraState {
  const c = s.view === 'own' ? { yaw: own[0], pitch: own[1], dist: PRESET_VIEWS.side.dist }
    : PRESET_VIEWS[s.view];
  return s.side === 'right' && hasSides(s.view) ? { ...c, yaw: 360 - c.yaw } : c;
}

/** The controls; `more` is the card's links to its guide and laboratory. */
export function panelHtml(s: CardSettings, playing: boolean, maximised: boolean,
  more: string): string {
  const select = (key: 'speed' | 'view', label: string, options: Array<[string, string]>) =>
    `<label class="text-sm font-medium text-gray-900 dark:text-white">${label}<select `
    + `data-set="${key}" data-testid="card-${key}" class="${FIELD} mt-1">${options.map(([v, text]) =>
      `<option value="${v}"${String(s[key]) === v ? ' selected' : ''}>${text}</option>`).join('')}`
    + '</select></label>';
  const button = (act: string, text: string, off = false) => `<button type="button" `
    + `data-act="${act}" data-testid="card-${act}" class="${BTN} disabled:opacity-50"`
    + `${off ? ' disabled' : ''}>${text}</button>`;
  return `<div class="grid grid-cols-2 gap-2">`
    + select('speed', 'Rychlost', CARD_SPEEDS.map((x) => [String(x), `${x.toLocaleString('cs-CZ')}×`]))
    + select('view', 'Pohled', Object.entries(CARD_VIEWS))
    + button('side', `Strana: ${s.side === 'left' ? 'levá' : 'pravá'}`,
      !hasSides(s.view))
    + (s.stance ? button('stance', `Postoj: ${
      s.stance === 'orthodox' ? 'levá' : 'pravá'} vpředu`) : '')
    + button('play', playing ? 'Pauza' : 'Přehrát')
    + button('max', maximised ? 'Zavřít celou obrazovku' : 'Celá obrazovka')
    + `</div><p class="mt-2 text-sm text-gray-600 dark:text-gray-400">Adresa stránky si nastavení `
    + `karty pamatuje.</p><div class="flex flex-wrap gap-x-2">${more}</div>`;
}
