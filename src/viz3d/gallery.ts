import { TECHNIQUES, type Technique } from '../analysis/techniques';
import { PUNCH_MASS_PCT, PUNCH_OFF, PUNCH_ON, PUNCH_REFRACTORY_MS } from '../kernel/biomech';
import { esc, pageHeader } from '../ui/dom';
import { GROUP_TITLE } from '../ui/labels';
import { href, setParams, type Route } from '../ui/router';
import { TECHNIQUE_FPS } from './clip';
import { BODY_DENSITY, groupsOf } from './common';
import { defineBoxerSkeleton, TAG, type BoxerSkeleton } from './element';
import { labHref } from './panel';
import { LAYERS } from './registry';
import { attributesOf, type SkeletonSpec } from './spec';
import type { SkeletonView } from './view';

/**
 * The 3D gallery (#/galerie): every technique of src/analysis/techniques.ts as an animated
 * transparent skeleton, each card one link into the laboratory. The cards, the filter and the
 * counts come from TECHNIQUES: a technique added there appears here with no edit.
 */

/** The spec of a technique's card: a small picture without controls, playing by itself unless
 *  the gallery is paused; paused, it shows the hit. */
export const cardSpec = (t: Technique, autoplay = true): SkeletonSpec => ({
  technique: t.id, controls: 'none', camera: 'three-quarter',
  playback: { autoplay, loop: true, speed: 0.5 },
  label: `3D: ${t.name}`,
});

const LINK = 'font-medium text-primary-800 underline dark:text-primary-400';
const DETAILS = 'rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-700 '
  + 'dark:bg-gray-800';
const SUMMARY = 'flex min-h-11 cursor-pointer items-center text-base font-semibold '
  + 'text-gray-900 dark:text-white';
const PROSE = 'mt-2 space-y-2 text-sm text-gray-700 dark:text-gray-300';

function card(t: Technique, moving: boolean): string {
  const attrs = Object.entries(attributesOf(cardSpec(t, moving)))
    .map(([k, v]) => `${k}="${esc(v)}"`).join(' ');
  return `<li><a href="${labHref(t)}" data-card data-testid="gallery-card" data-technique="${esc(t.id)}"
    class="group block h-full rounded-lg border border-gray-200 bg-white shadow-sm
      hover:border-primary-400 hover:shadow-md focus:ring-4 focus:ring-primary-300
      focus:outline-none active:scale-[0.99] dark:border-gray-700 dark:bg-gray-800
      dark:hover:border-primary-400 dark:focus:ring-primary-800">
    <boxer-skeleton ${attrs} class="block rounded-t-lg"></boxer-skeleton>
    <span class="block p-4">
      <span class="block text-lg font-semibold text-gray-900 group-hover:underline
        dark:text-white">${esc(t.name)}</span>
      <span class="block text-sm text-gray-500 dark:text-gray-400">${esc(t.en)}</span>
      <span class="mt-2 block text-sm text-gray-700 dark:text-gray-300">${esc(t.text)}</span>
      <span class="mt-3 inline-flex items-center text-sm font-semibold text-primary-800
        dark:text-primary-400">Otevřít v 3D laboratoři</span>
    </span></a></li>`;
}

export function snippets(origin: string): { iframe: string; element: string; module: string } {
  return {
    iframe: `<iframe src="${origin}embed/?technique=cross&speed=0.5&camera=side"\n`
      + '  title="3D kostra: direkt zadní rukou" width="480" height="420"\n'
      + '  loading="lazy" style="border:0"></iframe>',
    element: 'import { defineBoxerSkeleton } from \'./viz3d\';\ndefineBoxerSkeleton();\n\n'
      + '<boxer-skeleton technique="hook" layers="body,skeleton,trails,hits"\n'
      + '  camera="top" speed="0.25" autoplay loop></boxer-skeleton>',
    module: 'import { mountSkeleton } from \'./viz3d\';\n'
      + 'const view = await mountSkeleton(el, {\n'
      + '  frames: [{ t: 0, joints: [[0, -0.7, 0], /* … 33 landmarks, metres */] }],\n'
      + '  events: [{ t: 400, kind: \'hit\', joint: 16, force: 180 }],\n'
      + '  camera: \'follow\', playback: { speed: 0.5, loop: true },\n'
      + '});\nview.seek(400);',
  };
}

export function renderGallery(root: HTMLElement, route: Route): () => void {
  defineBoxerSkeleton();
  const groups = groupsOf();
  const group = groups.find((g) => g === route.params.get('group')) ?? null;
  const shown = (group ? [group] : groups).flatMap((g) => TECHNIQUES.filter((t) => t.group === g));
  const names = groups.map((g) => GROUP_TITLE[g].toLowerCase()).join(', ');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let moving = !still && route.params.get('motion') !== '0';
  /** A group keeps the choice of motion; reduced motion is the system's, not the address's. */
  const pillHref = (g: string | null) => href('/galerie', {
    group: g || undefined, motion: moving || still ? undefined : '0' });
  const motionText = () => (moving ? 'Pozastavit pohyb' : 'Přehrát pohyb');
  const pills = [null, ...groups].map((g) => {
    const on = g === group;
    const n = TECHNIQUES.filter((t) => !g || t.group === g).length;
    return `<a href="${pillHref(g)}" data-group="${esc(g ?? '')}" data-testid="gallery-group-${g
      ?? 'all'}" ${on ? 'aria-current="page"' : ''} class="inline-flex min-h-11 shrink-0
      items-center rounded-full border px-4 text-sm font-medium focus:ring-4 focus:ring-primary-300
      focus:outline-none ${on ? 'border-primary-400 bg-primary-400 text-gray-900'
      : 'border-gray-300 text-gray-900 hover:bg-gray-100 dark:border-gray-600 dark:text-white '
        + 'dark:hover:bg-gray-700'}">${esc(g ? GROUP_TITLE[g] : 'Vše')}
      <span class="ms-2 text-sm opacity-75">${n}</span></a>`;
  }).join('');
  const code = snippets(new URL('../', location.href.split('#')[0]).href);
  const pre = (id: string, label: string, text: string) => `<pre class="mt-2 overflow-x-auto
    rounded-lg bg-gray-900 p-3 text-sm text-gray-100" tabindex="0" role="region"
    aria-label="Ukázka kódu: ${label}" data-testid="snippet-${id}"><code>${esc(text)}</code></pre>`;

  root.innerHTML = `${pageHeader('3D galerie technik', [['3D galerie', '#/galerie']])}
    <nav class="flex gap-2 overflow-x-auto p-1 sm:flex-wrap" aria-label="Skupiny technik"
      data-testid="gallery-groups">${pills}</nav>
    <div class="mt-2 flex flex-wrap gap-2"><button type="button" class="glove inline-flex
      items-center justify-center rounded-lg border border-gray-300 px-4 text-sm font-semibold text-gray-900 hover:bg-gray-100
      focus:ring-4 focus:ring-primary-300 focus:outline-none dark:border-gray-600 dark:text-white
      dark:hover:bg-gray-700" data-testid="gallery-motion">${motionText()}</button>
    <button type="button" class="glove inline-flex items-center justify-center rounded-lg px-4
      text-sm font-semibold text-primary-800 underline focus:ring-4 focus:ring-primary-300
      focus:outline-none dark:text-primary-400" data-testid="gallery-help">Jak galerii
      číst</button></div>
    <ul class="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3"
      data-testid="gallery-grid">${shown.map((t) => card(t, moving)).join('')}</ul>
    <div class="mt-6 max-w-3xl scroll-mt-20 space-y-3 text-base text-gray-700 focus:outline-none
      dark:text-gray-300" tabindex="-1" data-testid="gallery-intro">
      <p>Každá technika, kterou aplikace rozpozná (${esc(names)}), jako průhledná 3D kostra v
        pohybu. Vidíš, kudy jde pěst nebo noha, které klouby pohyb nesou a kde úder zasáhne. Je pro každého, kdo se
        učí techniku nebo chce pochopit, co kamera při tréninku měří.</p>
      <p>Technik je tu ${TECHNIQUES.length}, skupin ${groups.length}. Pohyb předvádí
        syntetický sportovec, ze kterého se učí i rozpoznávání, takže vidíš přesně to, na čem
        aplikace stojí.</p>
    </div>
    <ol class="mt-4 max-w-3xl list-decimal space-y-1 ps-6 text-sm text-gray-700
      dark:text-gray-300" data-testid="gallery-steps">
      <li>Vyber skupinu, nebo nech všechny.</li>
      <li>Karty se přehrávají samy ve zpomalení 0,5×; když je v systému zapnuté omezení pohybu,
        ukážou jen okamžik zásahu. Tlačítko nad kartami pohyb všech zastaví a zase spustí.</li>
      <li>Klepni na kartu: otevře se 3D laboratoř, kde můžeš kostrou otáčet prstem nebo myší,
        přiblížit ji, zpomalit až na 0,1×, posouvat časem a zapínat vrstvy.</li>
    </ol>
    <div class="mt-6 max-w-3xl space-y-3">
      <details class="${DETAILS}" data-testid="gallery-legend" open>
        <summary class="${SUMMARY}">Co znamenají barvy a tvary</summary>
        <dl class="${PROSE}">${LAYERS.filter((l) => l.embed).map((l) => `<div>
          <dt class="font-semibold text-gray-900 dark:text-white">${esc(l.label)}</dt>
          <dd>${esc(l.explain)}</dd></div>`).join('')}</dl>
      </details>
      <details class="${DETAILS}" data-testid="gallery-method">
        <summary class="${SUMMARY}">Jak se to počítá</summary>
        <div class="${PROSE}">
          <p>Pózy jsou světové souřadnice v metrech, stejné, jaké vrací model MediaPipe z kamery.
            Technika se přehrává ze svého okna v drilu syntetického sportovce, ${TECHNIQUE_FPS}
            snímků za sekundu, s chvílí gardy před a po.</p>
          <p>Tloušťka průhledného těla plyne z podílu hmotnosti každého segmentu podle de Levy
            a hustoty těla ${BODY_DENSITY} kg/m³: válec dané hmotnosti a délky.</p>
          <p>Zásah je úder, který napočítalo stejné biomechanické jádro jako při tréninku: zápěstí
            se vzdaluje od ramene rychleji než ${PUNCH_ON} m/s, dokud se neobrátí nebo nezpomalí
            pod ${PUNCH_OFF} m/s; jedna ruka pak ${PUNCH_REFRACTORY_MS} ms odpočívá. Značka stojí
            tam, kde byla pěst od ramene nejdál. Síla je odhad
            průměrné síly paže 2·E/s, kde E je kinetická energie předloktí a ruky
            (${PUNCH_MASS_PCT.toFixed(2)} % hmotnosti těla) a s dráha zápěstí v úderu.</p>
        </div>
      </details>
      <details class="${DETAILS}" data-testid="gallery-limits">
        <summary class="${SUMMARY}">Meze</summary>
        <div class="${PROSE}">
          <p>Je to model, ne ty: syntetický sportovec má průměrné proporce a čistou techniku.
            Tvůj pohyb ukáže laboratoř ze záznamu.</p>
          <p>Z jedné kamery je hloubka (směr ke kameře) nejslabší osa. Úder mířený přímo do
            objektivu se zkracuje a jeho rychlost i síla vycházejí nižší.</p>
          <p>Síla je síla, která zrychlí a zastaví paži ve vzduchu, ne náraz do pytle; ten bývá
            mnohonásobně vyšší. Porovnávej mezi sebou, ne s měřením na siloměru.</p>
        </div>
      </details>
      <details class="${DETAILS}" data-testid="gallery-mistakes">
        <summary class="${SUMMARY}">Časté chyby a jak je opravit</summary>
        <ul class="${PROSE} list-disc ps-5">
          <li>Karty stojí a nehrají: v systému je zapnuté omezení pohybu, nebo je pohyb
            pozastavený. Spustí ho tlačítko Přehrát pohyb nad kartami.</li>
          <li>Kostra je natočená zády: v laboratoři zvol pohled Zepředu.</li>
          <li>Hák vypadá jako direkt: podívej se shora, rozdíl je v dráze pěsti do strany.</li>
          <li>Vložená kostra předvádí direkt přední rukou místo tvé techniky: jméno techniky v
            adrese není v seznamu, a tak se hraje výchozí úder.</li>
        </ul>
      </details>
      <details class="${DETAILS}" data-testid="gallery-embed">
        <summary class="${SUMMARY}">Vložit do vlastní stránky</summary>
        <div class="${PROSE}">
          <p>Celý stav je v adrese, takže vložení je jeden řádek. Rámeček (iframe):</p>
          ${pre('iframe', 'rámeček', code.iframe)}
          <p>Vlastní prvek HTML ve stránce, která staví na kódu BoxERu: atributy jsou stejné
            jako parametry adresy.</p>
          ${pre('element', 'prvek HTML', code.element)}
          <p>Modul pro vlastní data: snímky, zásahy, vrstvy a kamera v jednom objektu.</p>
          ${pre('module', 'modul', code.module)}
          <p>Všechny atributy, schéma JSON a příklady jsou v
            <a class="${LINK}" href="https://github.com/korczis/prismatic-boxer/blob/main/docs/embedding.md"
            data-testid="gallery-docs">dokumentaci vkládání</a>.</p>
        </div>
      </details>
      <p class="text-sm text-gray-700 dark:text-gray-300">Dál:
        <a class="${LINK}" href="#/slovnik?group=technique">slovník technik</a>,
        <a class="${LINK}" href="#/knihovna">knihovna</a>,
        <a class="${LINK}" href="#/navody">návody</a>,
        <a class="${LINK}" href="${href('/laborator', {})}">3D laboratoř</a>.</p>
    </div>`;
  // One switch for every card (WCAG 2.2.2); a card that loads later follows it too.
  const grid = root.querySelector('[data-testid="gallery-grid"]')!;
  const motion = root.querySelector('[data-testid="gallery-motion"]')!;
  const follow = (v: SkeletonView) => (moving ? v.play() : v.pause());
  grid.addEventListener('skeleton-ready', (e) => {
    const v = (e as CustomEvent<SkeletonView>).detail;
    if (moving !== (v.info().state === 'playing')) follow(v);
  });
  // The pictures come first; the text that explains them is one tap away, under all of them.
  root.querySelector('[data-testid="gallery-help"]')!.addEventListener('click', () => {
    const intro = root.querySelector<HTMLElement>('[data-testid="gallery-intro"]')!;
    intro.scrollIntoView({ block: 'start' });
    intro.focus({ preventScroll: true });
  });
  motion.addEventListener('click', () => {
    moving = !moving;
    motion.textContent = motionText();
    setParams({ motion: moving || still ? null : '0' });
    for (const a of root.querySelectorAll<HTMLAnchorElement>('a[data-group]')) {
      a.href = pillHref(a.dataset.group!);
    }
    for (const el of grid.querySelectorAll<BoxerSkeleton>(TAG)) if (el.view) follow(el.view);
  });
  return () => undefined;
}
