import type { Technique } from '../analysis/techniques';
import { esc, PANEL } from '../ui/dom';
import { href } from '../ui/router';
import { failNote } from './common';

/**
 * A technique's skeleton inside another page (its guide, its entity page): a card as HTML text,
 * and the code behind it, loaded when the card comes near the screen. Importing this module
 * loads no three.js and registers nothing.
 */

/** The laboratory address of a technique. */
export const labHref = (t: Pick<Technique, 'id'>): string =>
  href('/laborator', { technique: t.id, speed: '0.5' });

/** How far from the screen a card starts to load. */
const NEAR = '200px';

/** The card. Its box has its final size from the start, so the page does not jump. */
export const skeletonCard = (t: Pick<Technique, 'id'>): string => `<section class="${PANEL}"
    aria-labelledby="h-3d" data-testid="skeleton-card">
  <h2 id="h-3d" class="text-xl font-bold text-gray-900 dark:text-white">Ve 3D</h2>
  <p class="mt-1 mb-3 text-sm text-gray-700 dark:text-gray-300">Průhledné tělo předvádí techniku
    zpomaleně. Tahem do strany ho otočíš, tlačítkem zastavíš, posuvníkem projdeš pohyb.</p>
  <boxer-skeleton technique="${esc(t.id)}" speed="0.5" style="aspect-ratio: 1"
    class="mx-auto block w-full max-w-lg rounded-lg bg-gray-950"></boxer-skeleton>
  <a href="${esc(labHref(t))}" data-testid="skeleton-card-lab" class="mt-2 inline-flex min-h-11
    items-center font-medium text-primary-800 underline dark:text-primary-400">Vrstvy, graf a
    celá obrazovka v 3D laboratoři</a></section>`;

/** Loads the element once the card in `root` comes near the screen; a failure is said in it. */
export function loadSkeleton(root: HTMLElement): void {
  const el = root.querySelector('[data-testid="skeleton-card"] boxer-skeleton');
  if (!el) return;
  const near = new IntersectionObserver((seen) => {
    if (!seen.some((s) => s.isIntersecting)) return;
    near.disconnect();
    import('./element').then((m) => m.defineBoxerSkeleton())
      .catch((e) => el.replaceChildren(failNote(e)));
  }, { rootMargin: NEAR });
  near.observe(el);
}
