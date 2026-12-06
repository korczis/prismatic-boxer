/**
 * Flowbite's drawer marks the sidebar aria-hidden whenever the drawer is closed. From md up the
 * same sidebar is on screen, so screen readers lost the navigation there; on a phone its links
 * stayed in the tab order while off screen. The sidebar is hidden exactly when it cannot be seen.
 * `pinned` is the width from which the page keeps it open (the app: Tailwind's md).
 */
export function keepSidebarHonest(sidebar: HTMLElement, pinned = 768): void {
  const wide = window.matchMedia(`(min-width: ${pinned}px)`);
  const sync = () => {
    const hidden = !wide.matches && sidebar.getAttribute('aria-modal') !== 'true';
    sidebar.inert = hidden;
    // Written only on a change: the observer would otherwise answer its own write for ever.
    if (hidden === (sidebar.getAttribute('aria-hidden') === 'true')) return;
    if (hidden) sidebar.setAttribute('aria-hidden', 'true');
    else sidebar.removeAttribute('aria-hidden');
  };
  new MutationObserver(sync).observe(sidebar, { attributeFilter: ['aria-hidden', 'aria-modal'] });
  wide.addEventListener('change', sync);
  sync();
}

/** The skip link moves focus itself: following #main would be a route and leave the page. */
export function skipTo(link: HTMLElement, target: HTMLElement): void {
  link.addEventListener('click', (e) => {
    e.preventDefault();
    target.focus();
  });
}
