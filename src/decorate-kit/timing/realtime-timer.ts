export type RealtimeTimer = { cancel: () => void };

/**
 * A timer for the time that has really passed. Browsers delay `setTimeout` in background tabs, up
 * to a minute, so this one also checks whenever the page becomes visible again.
 */
export function createRealtimeTimer(
  delay: number,
  onFire: () => void,
): RealtimeTimer {
  const page = typeof document === 'undefined' ? undefined : document;
  const startTime = performance.now();
  let timerId: ReturnType<typeof setTimeout> | undefined;

  function schedule(remaining: number) {
    timerId = setTimeout(check, remaining);
  }
  function check() {
    clearTimeout(timerId);
    const remaining = delay - (performance.now() - startTime);
    if (remaining > 0) return schedule(remaining);
    cancel();
    onFire();
  }
  function onVisibilityChange() {
    if (page?.visibilityState === 'visible') check();
  }
  function cancel() {
    clearTimeout(timerId);
    page?.removeEventListener('visibilitychange', onVisibilityChange);
  }

  schedule(delay);
  page?.addEventListener('visibilitychange', onVisibilityChange);
  return { cancel };
}
