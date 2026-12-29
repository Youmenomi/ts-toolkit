import { AbortedError } from './error';
import { type AbortNode, findCallNode, takeCurrentNode } from './node';

export type AbortScope = {
  /** The signal of this call, for native APIs that accept one. Reading it turns off the `unguarded` warning. */
  readonly signal: AbortSignal;

  /**
   * Waits for `promise` until this call is aborted. If it comes from another abortable, that call is
   * aborted as well.
   *
   * `guard.all()`, `guard.allSettled()` and `guard.race()` do the same for several calls at once.
   * Pass the calls as they are: `guard.all([a(), b()])`.
   */
  guard: (<T>(promise: Promise<T>) => Promise<T>) &
    Pick<PromiseConstructor, 'all' | 'allSettled' | 'race'> & {
      /**
       * `fetch` whose request is cancelled when this call is aborted. `guard(fetch(url))` only stops
       * waiting for it.
       */
      fetch: (
        input: RequestInfo | URL,
        init?: RequestInit,
      ) => Promise<Response>;

      /** Waits for `ms` milliseconds, or until this call is aborted. */
      delay: (ms: number) => Promise<void>;
    };

  /** Aborts this call together with its children, and leaves the function at once. */
  abortSelf: () => never;
};

/**
 * The tools to wait with inside an abortable. Call it once, in the first line: they belong to this
 * call from then on, also after an `await`.
 */
export function abortScope(): AbortScope {
  const node = takeCurrentNode();
  // guard() cannot see the calls behind the one promise they are combined into.
  // It still has to wait for that one: Promise.allSettled() would turn their abort into a result.
  const combine =
    (run: (promises: unknown[]) => Promise<unknown>) =>
    (values: Iterable<unknown>) => {
      const promises = [...values];
      for (const promise of promises) linkCall(node, promise);
      return guardWith(node, run(promises));
    };
  const guard = Object.assign(
    <T>(promise: Promise<T>) => guardWith(node, promise),
    {
      all: combine((promises) => Promise.all(promises)),
      allSettled: combine((promises) => Promise.allSettled(promises)),
      race: combine((promises) => Promise.race(promises)),
      fetch(input: RequestInfo | URL, init?: RequestInit) {
        const signal = init?.signal
          ? anySignal([init.signal, node.signal])
          : node.signal;
        return guardWith(node, fetch(input, { ...init, signal }));
      },
      delay(ms: number) {
        let timer: ReturnType<typeof setTimeout>;
        return guardWith(
          node,
          new Promise<void>((resolve) => {
            timer = setTimeout(resolve, ms);
          }),
        ).finally(() => {
          clearTimeout(timer);
        });
      },
    },
  ) as AbortScope['guard'];

  return {
    get signal() {
      node.expectsGuard = false;
      return node.signal;
    },
    guard,
    abortSelf() {
      node.abort();
      node.noteAbortThrown();
      throw new AbortedError();
    },
  };
}

/** If `promise` comes from another abortable, that call is aborted together with `node`. */
function linkCall(node: AbortNode, promise: unknown) {
  const child = findCallNode(promise);
  if (child) node.link(child);
}

async function guardWith<T>(node: AbortNode, promise: Promise<T>): Promise<T> {
  linkCall(node, promise);

  let stopListening!: () => void;
  const aborted = new Promise<never>((_, reject) => {
    stopListening = node.onAbort(() => {
      reject(new AbortedError());
    });
  });
  const leaveGuard = node.enterGuard();
  try {
    return await Promise.race([promise, aborted]);
  } finally {
    leaveGuard();
    stopListening();
    if (node.aborted) {
      node.noteAbortThrown();
      // eslint-disable-next-line no-unsafe-finally -- aborted right after the promise had settled
      throw new AbortedError();
    }
  }
}

function anySignal(signals: AbortSignal[]): AbortSignal {
  // Missing before Safari 17.4 and Chrome 116.
  if (typeof (AbortSignal as { any?: unknown }).any === 'function')
    return AbortSignal.any(signals);
  const controller = new AbortController();
  for (const signal of signals) {
    if (signal.aborted) {
      controller.abort();
      break;
    }
    signal.addEventListener('abort', () => controller.abort(), { once: true });
  }
  return controller.signal;
}
