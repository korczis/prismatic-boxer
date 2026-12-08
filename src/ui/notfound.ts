import { BTN, CARD_LINK, esc, icon, PANEL } from './dom';
import { ROUTES } from './routes';

/** The title and the breadcrumb of an address that leads nowhere. */
export const NOT_FOUND = 'Stránka nenalezena';

/** A view whose code did not load: no network and not stored, or a deploy replaced it. */
export function renderLost(root: HTMLElement): void {
  root.innerHTML = `<section data-testid="view-lost" class="${PANEL} mx-auto max-w-2xl">
    <h1 class="mb-3 text-2xl font-bold text-gray-900 dark:text-white">Stránka se nenačetla</h1>
    <p class="mb-4 text-base text-gray-700 dark:text-gray-300">Část aplikace, kterou tahle stránka
      potřebuje, se nepodařilo stáhnout. Buď vypadlo připojení, nebo mezitím vyšla nová verze.
      Deník je uložený v tomto zařízení a nic se s ním nestalo.</p>
    <button type="button" data-testid="view-lost-reload" class="${BTN.primary}">Načíst
      znovu</button></section>`;
  root.querySelector('button')!.addEventListener('click', () => location.reload());
}

/**
 * An address no view answers (an old link, a typo): the Pro 404 page inside the shell. It says
 * which address it was and why it leads nowhere, what to do, that nothing was lost, and offers
 * every place of the app as a card, read from the route table.
 */
export function renderNotFound(root: HTMLElement, path: string): () => void {
  const places = ROUTES.map((r) => `<li><a href="#${r.path}" data-card
      data-testid="not-found-place" class="${CARD_LINK} flex h-full items-start gap-3">
      ${icon(r.icon, 'mt-0.5 h-6 w-6 shrink-0 text-primary-700 dark:text-primary-400')}
      <span><span class="block text-base font-semibold text-gray-900 dark:text-white"
        >${esc(r.label)}</span><span class="mt-1 block text-sm text-gray-600
        dark:text-gray-300">${esc(r.blurb)}</span></span></a></li>`).join('');
  root.innerHTML = `<section data-testid="not-found" class="mx-auto max-w-4xl">
    <div class="flex flex-col items-center px-2 py-8 text-center sm:py-12">
      <p class="mb-2 text-6xl font-extrabold text-primary-700 sm:text-7xl dark:text-primary-400"
        aria-hidden="true">404</p>
      <h1 class="mb-3 text-2xl font-bold text-gray-900 sm:text-4xl dark:text-white"
        >${NOT_FOUND}</h1>
      <p class="mb-6 max-w-2xl text-base text-gray-600 md:text-lg dark:text-gray-300">
        Adresa <code data-testid="not-found-path" class="rounded bg-gray-100 px-1.5 py-0.5
          text-gray-900 dark:bg-gray-800 dark:text-white">#${esc(path)}</code> nevede na žádné
        místo aplikace. O tom, co aplikace ukáže, rozhoduje část adresy za znakem
        <code>#</code>, a tahle neodpovídá žádné stránce z nabídky.</p>
      <div class="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
        <a href="#/" data-testid="not-found-home" class="${BTN.primary}">
          ${icon('home', 'mr-2 h-5 w-5')}Zpět na přehled</a>
        <a href="#/trenink" class="${BTN.secondary}">${icon('camera', 'mr-2 h-5 w-5')}Začít
          trénink</a>
      </div>
    </div>
    <div class="${PANEL} mb-6">
      <h2 class="mb-3 text-lg font-bold text-gray-900 dark:text-white">Co s tím</h2>
      <ol class="list-decimal space-y-2 ps-5 text-base text-gray-700 dark:text-gray-300">
        <li>Zkontroluj adresu: překlep nebo chybějící písmeno stačí, aby nikam nevedla.</li>
        <li>Vyber si místo níže; každá karta vede na jednu stránku aplikace.</li>
        <li>Máš-li adresu ze záložky nebo ze zprávy, mohla zastarat. Ulož si novou, až stránku
          najdeš.</li>
      </ol>
      <details class="mt-4 rounded-lg border border-gray-200 dark:border-gray-700"
        data-testid="not-found-more">
        <summary class="flex min-h-11 cursor-pointer items-center px-4 font-medium
          text-gray-900 dark:text-white">Neztratilo se něco?</summary>
        <p class="px-4 pb-4 text-base text-gray-700 dark:text-gray-300">Ne. Deník, plány
          i nastavení jsou uložené v tomto zařízení a chybná adresa na nich nic nemění.
          Aplikace funguje i bez připojení, takže tahle stránka nevznikla výpadkem sítě:
          adresa prostě nikam nevede.</p>
      </details>
    </div>
    <h2 class="mb-3 text-lg font-bold text-gray-900 dark:text-white">Kam dál</h2>
    <ul class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">${places}</ul>
  </section>`;
  return () => undefined;
}
