import { withResolve } from '../resolve/wrapper';
import type { Func } from '../types';
import { retryChannel } from './abort';
import { runRetry } from './core';
import type { Decider, RetryOptions } from './types';

/** Retries a function as long as `decider` says so. */
export function withRetry<TOrigFn extends Func>(
  original: TOrigFn,
  decider: Decider<any, Parameters<TOrigFn>, Awaited<ReturnType<TOrigFn>>>,
  options?: RetryOptions,
) {
  type TResponse = Awaited<ReturnType<TOrigFn>>;
  return withResolve<TOrigFn, Promise<TResponse>>(
    original,
    ({ wrapper, original, thisArg, args }) =>
      runRetry<TResponse>({
        name: original.name,
        callOriginal: () => original.apply(thisArg, args),
        decide: (attempt, result) =>
          decider({ mode: 'wrapper', wrapper, attempt, args, ...result }),
        registerAbort: (callback) => retryChannel.onWrapper(wrapper, callback),
        abortKind: options?.abortKind,
      }),
  );
}
