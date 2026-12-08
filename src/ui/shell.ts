/**
 * Flowbite's drawer marks the sidebar aria-hidden whenever the drawer is closed. From lg up the
 * same sidebar is on screen, so screen readers lost the navigation there; on a phone its links
 * stayed in the tab order while off screen. The sidebar is hidden exactly when it cannot be seen.
 * `pinned` is the width from which the page keeps it open (the app: Tailwind's lg, as in
 * Flowbite Pro's application shell).
 */
export function keepSidebarHonest(sidebar: HTMLElement, pinned = 1024): void {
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

/**
 * The shell's overlays (the sidebar and the sheet Víc on a phone, the search everywhere) are
 * dialogs (Flowbite marks one aria-modal while open): opening one takes focus to its field, else
 * the current place in it, else its first link; closing it gives focus back to where it was (or
 * its button) unless the page has already put focus elsewhere (a chosen place focuses the
 * content), and the button says whether it is open. While it is open, what lies `behind` it is
 * inert, as aria-modal promises: Tab stays in it; closing gives each back what it was.
 */
export function focusDrawer(
  sidebar: HTMLElement, toggle: HTMLElement, behind: Iterable<HTMLElement>,
): void {
  const rest = [...behind];
  let open = false;
  /** Where the focus was when it opened, and what was inert then. */
  let before: Element | null = null;
  let was: boolean[] = [];
  const sync = () => {
    const now = sidebar.getAttribute('aria-modal') === 'true';
    if (now === open) return;
    open = now;
    toggle.setAttribute('aria-expanded', String(open));
    // Read first: making the page inert takes the focus off it.
    const at = document.activeElement;
    if (open) {
      before = at;
      was = rest.map((e) => e.inert);
      for (const e of rest) e.inert = true;
      (sidebar.querySelector<HTMLElement>('[data-autofocus]')
        ?? sidebar.querySelector<HTMLElement>('[aria-current="page"]')
        ?? sidebar.querySelector<HTMLElement>('a[href]'))?.focus();
      return;
    }
    rest.forEach((e, i) => { e.inert = was[i]; });
    if (sidebar.contains(at) || at === document.body) {
      (before instanceof HTMLElement && before !== document.body ? before : toggle).focus();
    }
  };
  new MutationObserver(sync).observe(sidebar, { attributeFilter: ['aria-modal'] });
  toggle.setAttribute('aria-expanded', 'false');
}

/** Flowbite's own instance of a drawer or a modal, as far as the shell uses it. */
interface Overlay { show(): void; hide(): void; isVisible(): boolean }

/** The shell's overlays by id: Flowbite's component and the test id of the button that opens it. */
export const OVERLAYS = {
  sidebar: ['Drawer', 'menu'], more: ['Drawer', 'tab-more'], search: ['Modal', 'search-open'],
} as const;

/** Flowbite's instance of an overlay; none before Flowbite has made them (the first route). */
export function overlay(id: keyof typeof OVERLAYS): Overlay | undefined {
  const fb = (window as unknown as { FlowbiteInstances?: {
    instanceExists(t: string, id: string): boolean; getInstance(t: string, id: string): Overlay;
  } }).FlowbiteInstances;
  const [type] = OVERLAYS[id];
  return fb?.instanceExists(type, id) ? fb.getInstance(type, id) : undefined;
}

/** Closes the open overlay, if any, and takes focus to the page. */
export function closeDrawers(main: HTMLElement): void {
  for (const id of Object.keys(OVERLAYS) as Array<keyof typeof OVERLAYS>) {
    const drawer = overlay(id);
    if (!drawer) continue;
    if (!drawer.isVisible()) continue;
    drawer.hide();
    // The drawer took the focus with it: the page has it now, once focusDrawer has seen the
    // drawer close and made the page reachable again.
    queueMicrotask(() => main.focus({ preventScroll: true }));
  }
}

/**
 * Closes a drawer where no new address does: its link to the page already shown changes nothing,
 * and a screen turned wide has no drawers, so an open one would leave the page inert under it.
 */
export function closeDrawersWith(main: HTMLElement): void {
  document.addEventListener('click', (e) => {
    if ((e.target as Element).closest('[data-nav] [aria-current="page"]')) closeDrawers(main);
  });
  window.matchMedia('(min-width: 1024px)').addEventListener('change', () => closeDrawers(main));
}

/** The skip link moves focus itself: following #main would be a route and leave the page. */
export function skipTo(link: HTMLElement, target: HTMLElement): void {
  link.addEventListener('click', (e) => {
    e.preventDefault();
    target.focus();
  });
}
