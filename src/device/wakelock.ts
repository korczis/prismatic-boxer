interface Lock {
  release(): Promise<void>;
}
interface WakeLockApi {
  request(type: 'screen'): Promise<Lock>;
}

export interface WakeOptions {
  wakeLock?: WakeLockApi | null;
  doc?: Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'>;
}

/**
 * Keeps the screen on during training (the phone leans on a bottle, nobody touches it). The
 * browser drops the lock when the tab is hidden; it is taken again on return. Resolves to a
 * release function; where the API is missing, the release does nothing.
 */
export async function keepAwake(opts: WakeOptions = {}): Promise<() => void> {
  const api = opts.wakeLock === undefined
    ? ((globalThis.navigator as { wakeLock?: WakeLockApi } | undefined)?.wakeLock ?? null)
    : opts.wakeLock;
  const doc = opts.doc ?? globalThis.document;
  if (!api || !doc) return () => {};
  let lock: Lock | null = null;
  let active = true;
  const acquire = async () => {
    try {
      lock = await api.request('screen');
    } catch {
      lock = null;
    }
  };
  const onVisible = () => {
    if (active && doc.visibilityState === 'visible') void acquire();
  };
  await acquire();
  doc.addEventListener('visibilitychange', onVisible);
  return () => {
    active = false;
    doc.removeEventListener('visibilitychange', onVisible);
    void lock?.release().catch(() => {});
    lock = null;
  };
}
