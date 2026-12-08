import { BTN, CARD, esc, LABEL } from '../ui/dom';
import { docUrl } from '../ui/glossary';
import { kindNames } from '../ui/library';
import { ambient, CHANGE_EVENT, MIN_INTENSITY } from './index';
import { lookOf, LOOKS, MOTION_TEXT, type AmbientKind, type PageKind } from './kinds';
import { AA } from './palette';
import {
  FRAME_BUDGET_MS, IDLE_MS, LATE_FACTOR, LOW_CORES, LOW_MEMORY_GB, MEASURE_FRAMES, tierText,
} from './policy';
import { PULSE_GAP_MS, PULSE_SPEED } from './signal';

// The settings' card of the living background: the switch, the intensity, what it is doing now
// and why, and what every colour and motion means. Every number comes from the constants.

/** Czech names of the kinds that are pages, not entities (the entities' are the library's). */
export const PAGE_NAME: Record<PageKind, string> = {
  brand: 'Úvodní stránka',
  overview: 'Přehled',
  training: 'Trénink',
  library: 'Knihovna',
  session: 'Historie',
  settings: 'Nastavení',
};

export const kindName = (k: AmbientKind): string =>
  (PAGE_NAME as Record<string, string>)[k] ?? kindNames()[k] ?? k;

const P = 'text-sm text-gray-600 dark:text-gray-300';
const SUMMARY = 'flex min-h-11 cursor-pointer items-center font-semibold text-gray-900 '
  + 'dark:text-white';

function legend(): string {
  return (Object.keys(LOOKS) as AmbientKind[]).map((k) => {
    const look = lookOf(k);
    return `<li class="flex items-start gap-3" data-testid="ambient-kind" data-kind="${k}">
      <span class="mt-1 h-4 w-4 shrink-0 rounded-full" aria-hidden="true"
        style="background: var(--color-${look.family}-400, var(--color-primary-400))"></span>
      <span class="${P}"><strong class="text-gray-900 dark:text-white">${esc(kindName(k))}</strong>:
        pole ${esc(MOTION_TEXT[look.motion])}.</span></li>`;
  }).join('');
}

export function ambientSettings(): string {
  const pct = Math.round(ambient.intensity * 100);
  return `
    <section class="${CARD}" data-testid="ambient-settings">
      <h2 class="mb-2 text-xl font-bold text-gray-900 dark:text-white">Živé pozadí</h2>
      <p class="${P}">Za obsahem stránek běží rozmazaná animace, která kreslí data aplikace.
        Částice proudí podle pohybu ukázkového sportovce, toho, který cvičí v ukázce tréninku.
        Jeho zápěstí za sebou nechávají světelné stopy a každý rychlý úder vyšle měkký puls.
        Barva a pohyb pole říkají, na jakém druhu stránky jsi. Při tréninku a u AR lap je
        pozadí vypnuté, aby zařízení mělo celý výkon na rozpoznávání pohybu. U 3D kostry stojí.</p>
      <label class="mt-4 flex min-h-12 items-center gap-3"><input type="checkbox"
        name="ambient" ${ambient.on ? 'checked' : ''} class="h-6 w-6 rounded"
        data-testid="f-ambient" aria-describedby="ambient-status" />
        <span class="text-sm text-gray-900 dark:text-white">Zobrazovat živé pozadí</span></label>
      <label for="f-ambientIntensity" class="${LABEL} mt-4">Síla pozadí:
        <output data-testid="ambient-intensity-value">${pct} %</output></label>
      <input id="f-ambientIntensity" type="range" min="${MIN_INTENSITY * 100}" max="100" step="10"
        value="${pct}" class="h-11 w-full cursor-pointer accent-primary-600"
        data-testid="f-ambientIntensity" />
      <p id="ambient-status" class="mt-2 ${P}" role="status" data-testid="ambient-status"></p>
      <details class="mt-4" data-testid="ambient-legend">
        <summary class="${SUMMARY}">Co znamenají barvy a pohyb</summary>
        <ul class="mt-2 space-y-2">${legend()}</ul>
      </details>
      <details class="mt-2">
        <summary class="${SUMMARY}">Jak to funguje a co to stojí</summary>
        <div class="mt-2 space-y-2 ${P}">
          <p>Animace se kreslí v nízkém rozlišení a prohlížeč ji rozostří: ${esc(tierText('full'))}.
            Na zařízení s nejvýš ${LOW_CORES} jádry procesoru nebo ${LOW_MEMORY_GB} GB paměti
            ${esc(tierText('lite'))}. Aplikace měří, kolik každý snímek stojí a jestli
            přichází včas: když medián posledních ${MEASURE_FRAMES} snímků překročí
            ${FRAME_BUDGET_MS} ms, nebo když jsou od sebe víc než ${LATE_FACTOR}krát dál, než
            mají být, přejde o stupeň níž, až ke statickému snímku. Zůstane tam, dokud stránku
            neotevřeš znovu nebo pozadí nevypneš a nezapneš.</p>
          <p>Puls vyšle zápěstí, jehož rychlost vrcholí nad ${PULSE_SPEED} šířkami ramen za
            sekundu, nejvýš jednou za ${PULSE_GAP_MS} ms na ruku. Je to špička rychlosti, ne
            rozpoznaný úder: údery počítá a hodnotí trénink.</p>
          <p>Průhlednost vrstvy se počítá z barev motivu tak, aby každý text na ní měl kontrast
            aspoň ${AA} : 1 (WCAG AA). Ve světlém motivu jsou proto barvy jen pastelové.</p>
          <p>Když je karta prohlížeče skrytá, animace stojí. Stojí také, když ${IDLE_MS / 1000} s
            nikdo nesáhne na obrazovku, myš ani klávesnici; další pohyb ji zase rozběhne.
            Při omezeném pohybu v systému se
            ukáže jen jeden statický snímek a při úspoře dat se animace vůbec nestahuje.</p>
        </div>
      </details>
      <details class="mt-2">
        <summary class="${SUMMARY}">Časté potíže</summary>
        <ul class="mt-2 list-disc space-y-2 pl-5 ${P}">
          <li>Pozadí ruší při čtení: sniž sílu, nebo ho vypni. Volba platí v tomto prohlížeči
            pro celý web; na úvodní stránce a na stránce projektu je stejný vypínač nahoře.</li>
          <li>Telefon se zahřívá: aplikace sama přejde na úspornější režim; vypnutím ušetříš
            nejvíc.</li>
          <li>Žádné pozadí nevidíš: podívej se na stav výše, omezený pohyb nebo úspora dat ho
            mění na statický obrázek.</li>
        </ul>
      </details>
      <div class="mt-4 flex flex-wrap gap-2">
        <a href="${esc(docUrl('docs/architecture.md#ambient-background'))}" target="_blank"
          rel="noopener" class="${BTN.ghost} min-h-11">Jak je to postavené</a>
      </div>
    </section>`;
}

/** Wires the card under `root`: the switch and the slider apply at once and are kept. */
export function bindAmbientSettings(root: HTMLElement): () => void {
  const box = root.querySelector<HTMLInputElement>('[data-testid="f-ambient"]')!;
  const range = root.querySelector<HTMLInputElement>('[data-testid="f-ambientIntensity"]')!;
  const out = root.querySelector<HTMLElement>('[data-testid="ambient-intensity-value"]')!;
  const status = root.querySelector<HTMLElement>('[data-testid="ambient-status"]')!;
  const show = () => {
    const s = ambient.status();
    const pct = String(Math.round(ambient.intensity * 100));
    box.checked = ambient.on;
    if (range.value !== pct) range.value = pct;
    out.textContent = `${pct} %`;
    status.dataset.mode = s.mode;
    status.textContent = `Teď: ${s.text}`;
  };
  const apply = () => ambient.choose(box.checked, Number(range.value) / 100);
  box.addEventListener('change', apply);
  range.addEventListener('input', apply);
  // Also when the layer steps down by itself, or another tab changes the choice.
  document.addEventListener(CHANGE_EVENT, show);
  show();
  return () => {
    document.removeEventListener(CHANGE_EVENT, show);
    box.removeEventListener('change', apply);
    range.removeEventListener('input', apply);
  };
}
