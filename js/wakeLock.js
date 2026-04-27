// Hold a screen wake lock for the lifetime of the returned controller.
export function acquireWakeLock() {
  let sentinel = null;
  let cancelled = false;

  const acquire = async () => {
    if (cancelled) return;
    if (!('wakeLock' in navigator)) {
      console.warn('Wake Lock API unsupported.');
      return;
    }
    try {
      sentinel = await navigator.wakeLock.request('screen');
    } catch (err) {
      console.warn('Wake lock failed:', err);
    }
  };
  const onVisibility = () => {
    if (document.visibilityState === 'visible') acquire();
  };

  acquire();
  document.addEventListener('visibilitychange', onVisibility);

  return {
    release() {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      sentinel?.release().catch(() => {});
      sentinel = null;
    }
  };
}
