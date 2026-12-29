import { neverResolve } from '../abort/core';
import { runBody, startCall } from '../abort/node';
import {
  hasError,
  RETRY_ABORT_EVENT,
  type RetryAbortKind,
  type RetryResult,
} from './types';

export type RunRetryParams<TResponse> = {
  name: PropertyKey;
  callOriginal: () => TResponse | Promise<TResponse>;
  decide: (
    attempt: number,
    result: RetryResult<TResponse>,
  ) => boolean | Promise<boolean>;
  registerAbort: (callback: (kind?: RetryAbortKind) => void) => () => void;
  abortKind?: RetryAbortKind;
};

export function runRetry<TResponse>({
  name,
  callOriginal,
  decide,
  registerAbort,
  abortKind = 'throwError',
}: RunRetryParams<TResponse>): Promise<TResponse> {
  // One node for all attempts.
  return startCall(name, async (node, hideUnhandled) => {
    let kind = abortKind;
    let lastResult: RetryResult<TResponse> | undefined;
    const unregister = registerAbort((requested) => {
      if (node.aborted) return;
      kind = requested ?? abortKind;
      node.abort();
    });

    async function runAttempts() {
      for (let attempt = 0; !node.aborted; attempt++) {
        let result: RetryResult<TResponse>;
        try {
          result = { response: await runBody(node, callOriginal) };
        } catch (error) {
          result = { error };
        }
        // An attempt that ends after the abort is too late to count.
        if (node.aborted) return;
        lastResult = result;
        if (!(await decide(attempt, result))) return;
      }
    }

    try {
      const aborted = new Promise<void>((resolve) => {
        node.onAbort(resolve);
      });
      await Promise.race([runAttempts(), aborted]);
      if (node.aborted) {
        // Not awaited, so that `finally` still runs.
        if (kind === 'silent') return neverResolve();
        if (kind === 'throwError') lastResult = undefined;
      }
      // Only after an abort.
      if (!lastResult) {
        hideUnhandled();
        // eslint-disable-next-line @typescript-eslint/only-throw-error -- the symbol is the documented signal
        throw RETRY_ABORT_EVENT;
      }
      if (hasError(lastResult)) throw lastResult.error;
      return lastResult.response;
    } finally {
      unregister();
      node.settle();
    }
  });
}
