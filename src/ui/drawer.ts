// A Flowbite drawer that tells assistive technology the truth. Flowbite marks a closed drawer
// aria-hidden, but a sidebar that is pinned open on a wide screen is not hidden, and a hidden
// one must not hold focusable links (axe: aria-hidden-focus). So: where the drawer is pinned
// (`pinned` matches) it is never aria-hidden; where it is a closed drawer it is also inert.
export function honestDrawer(el: HTMLElement, pinned: MediaQueryList): () => void {
  const sync = () => {
    if (pinned.matches) {
      el.removeAttribute('aria-hidden');
      el.inert = false;
    } else {
      el.inert = el.getAttribute('aria-hidden') === 'true';
    }
  };
  const watch = new MutationObserver(sync);
  watch.observe(el, { attributes: true, attributeFilter: ['aria-hidden'] });
  pinned.addEventListener('change', sync);
  sync();
  return sync;
}
