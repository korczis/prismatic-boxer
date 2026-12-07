/**
 * The page's half of the installable app: the service worker is registered at the site's base
 * (scope: the whole site), the shell says when the network is gone, and the browser's offer to
 * install the app is kept for the shell's install buttons.
 */

/** The part of ServiceWorkerContainer the registration uses. */
export interface SwContainer {
  register(url: string, opts: { scope: string }): Promise<{ scope: string } | undefined>;
}

/** Registers `<base>sw.js` for the scope `<base>`; resolves to the scope, or null without one. */
export async function registerServiceWorker(
  container: SwContainer | undefined, base: string,
): Promise<string | null> {
  if (!container) return null;
  try {
    const reg = await container.register(`${base}sw.js`, { scope: base });
    return reg?.scope ?? null;
  } catch {
    // An insecure origin, a private window that refuses storage: the app works without it.
    return null;
  }
}

/** Something that can be shown and hidden: an element, or a test's stand-in. */
export interface Toggle {
  hidden: boolean;
}

/** The window's members the shell listens to. */
export interface ConnectionTarget {
  navigator: { onLine: boolean };
  addEventListener(type: string, fn: (e: Event) => void): void;
}

/** Shows `notice` exactly while the browser is offline. */
export function watchConnection(notice: Toggle, win: ConnectionTarget): void {
  const sync = () => {
    notice.hidden = win.navigator.onLine;
  };
  win.addEventListener('online', sync);
  win.addEventListener('offline', sync);
  sync();
}

/** The browser's install offer (Chromium's BeforeInstallPromptEvent). */
export interface InstallOffer extends Event {
  prompt(): Promise<unknown>;
}

/**
 * Shows the install `buttons` once the browser offers to install the app and hides them when it
 * is installed. The browser's own offer is left alone (no preventDefault): the buttons are a
 * second way, never the only one. Returns the click handler the buttons call.
 */
export function offerInstall(buttons: Toggle[], win: ConnectionTarget): () => Promise<void> {
  let offer: InstallOffer | null = null;
  const show = (on: boolean) => {
    for (const b of buttons) b.hidden = !on;
  };
  win.addEventListener('beforeinstallprompt', (e) => {
    offer = e as InstallOffer;
    show(true);
  });
  win.addEventListener('appinstalled', () => {
    offer = null;
    show(false);
  });
  show(false);
  return async () => {
    const o = offer;
    if (!o) return;
    // An offer can be used once; a dismissed one comes back later as a new event.
    offer = null;
    show(false);
    await o.prompt();
  };
}
