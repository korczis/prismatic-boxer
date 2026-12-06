type FsDoc = Pick<Document, 'exitFullscreen'> & {
  fullscreenElement: Element | null;
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
};
type FsElement = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };

const doc = (): FsDoc => globalThis.document as unknown as FsDoc;

export function isFullscreen(d: FsDoc = doc()): boolean {
  return Boolean(d.fullscreenElement ?? d.webkitFullscreenElement);
}

/**
 * Enlarges the element to the whole screen, or leaves full screen. Safari on iPhone has no
 * element full screen; there the call resolves false and the UI keeps its large in-page layout.
 * Resolves to whether full screen is on afterwards.
 */
export async function toggleFullscreen(el: HTMLElement, d: FsDoc = doc()): Promise<boolean> {
  try {
    if (isFullscreen(d)) {
      await (d.exitFullscreen ? d.exitFullscreen() : d.webkitExitFullscreen?.());
      return false;
    }
    const e = el as FsElement;
    if (e.requestFullscreen) await e.requestFullscreen();
    else if (e.webkitRequestFullscreen) await e.webkitRequestFullscreen();
    else return false;
    return true;
  } catch {
    return isFullscreen(d);
  }
}
