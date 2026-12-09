/**
 * The page's half of the installable app: the service worker is registered at the site's base
 * (scope: the whole site), a new version is looked for and offered, the shell says when the
 * network is gone, and the browser's offer to install the app is kept for the install buttons.
 */
import { CAMERA_FILES } from './precache';

/** localStorage: `on` registers the worker on this machine's own host too (offline.spec.ts). */
export const LOCAL_FLAG = 'boxer.sw';

/**
 * A worker on localhost outlives the preview that installed it and answers for whatever the
 * port serves next, so there it is registered only on request.
 */
export function shouldRegister(hostname: string, storage: Pick<Storage, 'getItem'>): boolean {
  return !/^(?:localhost|127\.0\.0\.1|\[::1\])$/.test(hostname)
    || storage.getItem(LOCAL_FLAG) === 'on';
}

/** Registers `<base>sw.js` for the scope `<base>`; null where the browser has or allows none. */
export async function registerServiceWorker(
  container: Pick<ServiceWorkerContainer, 'register'> | undefined, base: string,
): Promise<ServiceWorkerRegistration | null> {
  try {
    // network: the site's own worker, same origin, at its base; its fetches carry their own.
    return await container?.register(`${base}sw.js`, { scope: base }) ?? null;
  } catch {
    // An insecure origin, a private window that refuses storage: the app works without it.
    return null;
  }
}

/** What looking for new versions needs of the browser. */
export interface UpdateHost {
  container: Pick<ServiceWorkerContainer, 'addEventListener'>;
  win: Pick<EventTarget, 'addEventListener'>;
  doc: Pick<Document, 'addEventListener' | 'visibilityState'>;
  reload(): void;
}

/**
 * Looks for a new version whenever the app comes back to the foreground or online (an installed
 * app is resumed, not reloaded) and calls `offer` when one is stored and waits. Accepting it
 * lets it take over and reloads this page, once; other open pages keep their own version.
 */
export function watchUpdates(
  reg: ServiceWorkerRegistration, host: UpdateHost, offer: (accept: () => void) => void,
): void {
  let accepted = false;
  const accept = () => {
    accepted = true;
    // Nothing waits when another tab has already let the new version in.
    if (reg.waiting) reg.waiting.postMessage({ type: 'skip-waiting' });
    else host.reload();
  };
  const found = () => {
    const next = reg.installing;
    // The first install replaces nothing: it is no update.
    if (!next || !reg.active) return;
    next.addEventListener('statechange', () => {
      if (next.state === 'installed') offer(accept);
    });
  };
  const look = () => {
    if (host.doc.visibilityState === 'visible') void reg.update().catch(() => undefined);
  };
  host.container.addEventListener('controllerchange', () => {
    if (accepted) host.reload();
    accepted = false;
  });
  reg.addEventListener('updatefound', found);
  host.doc.addEventListener('visibilitychange', look);
  host.win.addEventListener('online', look);
  // Found before this page listened.
  found();
  if (reg.waiting && reg.active) offer(accept);
}

const RELOADED = 'boxer.reloaded';

/**
 * A chunk the server no longer has (a deploy under a page no worker serves): the page reloads
 * into the current version, at most once a minute, so a broken deploy cannot loop. Offline a
 * reload brings nothing back, and without a worker it would lose the page: the view says so.
 */
export function reloadOnLostChunk(
  win: Pick<EventTarget, 'addEventListener'>, storage: Pick<Storage, 'getItem' | 'setItem'>,
  reload: () => void, now: () => number = Date.now,
  offline: () => boolean = () => navigator.onLine === false,
): void {
  win.addEventListener('vite:preloadError', () => {
    if (offline()) return;
    if (now() - Number(storage.getItem(RELOADED) ?? 0) < 60_000) return;
    storage.setItem(RELOADED, String(now()));
    reload();
  });
}

/** Whether the pose model and its runtime are stored, so the camera starts offline. */
export async function cameraStored(
  caches: Pick<CacheStorage, 'match'> | undefined, base: string,
): Promise<boolean> {
  if (!caches) return false;
  const hits = await Promise.all(CAMERA_FILES.map((f) => caches.match(`${base}${f}`)));
  return hits.every(Boolean);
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

/** Shows `notice` exactly while the browser is offline; `onOffline` fills it in. */
export function watchConnection(
  notice: Toggle, win: ConnectionTarget, onOffline: () => void,
): void {
  const sync = () => {
    notice.hidden = win.navigator.onLine;
    if (!notice.hidden) onOffline();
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
 * second way, never the only one. `onInstall` runs when the visitor asks to install and when the
 * app is installed. Returns the click handler the buttons call.
 */
export function offerInstall(
  buttons: Toggle[], win: ConnectionTarget, onInstall: () => void,
): () => Promise<void> {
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
    onInstall();
  });
  show(false);
  return async () => {
    const o = offer;
    if (!o) return;
    // An offer can be used once; a dismissed one comes back later as a new event.
    offer = null;
    show(false);
    onInstall();
    await o.prompt();
  };
}
