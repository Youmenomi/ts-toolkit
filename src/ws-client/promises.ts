export type Awaitable<T> = T | Promise<T>;

export function waitForOpen(ws: WebSocket): Promise<void> {
  return new Promise((resolve, reject) => {
    const listeners = new AbortController();
    const { signal } = listeners;
    ws.addEventListener(
      'open',
      () => {
        listeners.abort();
        resolve();
      },
      { signal },
    );
    ws.addEventListener(
      'close',
      ({ code, reason }) => {
        listeners.abort();
        reject(
          new Error(
            `[ws-client] closed while opening${reason && `: ${reason}`} (code ${code})`,
          ),
        );
      },
      { signal },
    );
  });
}

/** Rejects as soon as `signal` is aborted, whether or not `task` respects it. */
export async function untilAborted<T>(
  signal: AbortSignal,
  task: () => Awaitable<T>,
): Promise<T> {
  let onAbort!: () => void;
  const aborted = new Promise<never>((_, reject) => {
    onAbort = () => {
      reject(signal.reason as Error);
    };
  });
  // Many tasks share the signal, so the listener has to be removed again.
  signal.addEventListener('abort', onAbort);
  try {
    return await Promise.race([task(), aborted]);
  } finally {
    signal.removeEventListener('abort', onAbort);
  }
}
