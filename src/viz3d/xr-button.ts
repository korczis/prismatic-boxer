import { t } from '../i18n/t';
import type { SkeletonView, XrMode } from './view';

/**
 * The way into VR and AR, as light as it can be: it asks the browser once whether it has an
 * immersive session, and adds "Prohlédnout ve VR" only where it has one. The session's code
 * (src/viz3d/immersive.ts) loads on the click. Without WebXR nothing changes and nothing more is
 * downloaded.
 */

export const XR_MODES: readonly XrMode[] = ['immersive-vr', 'immersive-ar'];

type XrLike = Pick<XRSystem, 'isSessionSupported'>;

let asked: Promise<XrMode[]> | null = null;

/** The immersive modes `xr` offers; the page's own navigator.xr is asked once per page. */
export function xrModes(xr?: XrLike | null): Promise<XrMode[]> {
  if (xr === undefined) return (asked ??= xrModes(navigator.xr ?? null));
  // A page in a frame without the permission is refused with an error: no mode there.
  return Promise.all(XR_MODES.map((m) => (xr ? xr.isSessionSupported(m).catch(() => false)
    : false))).then((ok) => XR_MODES.filter((_, i) => ok[i]));
}

/** "Prohlédnout ve VR" for the view `viewOf` gives at the time of the click, or null where the
 *  browser has no immersive VR or the view cannot be shown in it (a 2D view, no WebGL). A view
 *  that can no longer be shown when the button is pressed hides the button and starts nothing. */
export async function xrButton(viewOf: () => SkeletonView | null, className: string,
  modes: Promise<XrMode[]> = xrModes()): Promise<HTMLButtonElement | null> {
  const offered = await modes;
  if (!offered.includes('immersive-vr')) return null;
  const shown = viewOf();
  if (shown && !shown.xrReady()) return null;
  const b = document.createElement('button');
  b.type = 'button';
  b.className = className;
  b.dataset.testid = 'skeleton-xr';
  b.textContent = t('xr.open');
  b.addEventListener('click', async () => {
    const view = viewOf();
    if (!view) return;
    if (!view.xrReady()) {
      b.hidden = true;
      return;
    }
    const { openSheet } = await import('./immersive');
    openSheet(view, offered, b);
  });
  return b;
}

/** Puts the button `made` resolves to where `place` says, unless the page it was made for is gone
 *  by then (`alive` false): a button made after an async gap never lands on a disposed page. */
export async function placeXrButton(made: Promise<HTMLButtonElement | null>, alive: () => boolean,
  place: (b: HTMLButtonElement) => void): Promise<HTMLButtonElement | null> {
  const b = await made;
  if (!b || !alive()) return null;
  place(b);
  return b;
}
