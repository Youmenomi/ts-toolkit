import { resolveWith } from '../resolve/decorator';
import { retryChannel } from './abort';
import { runRetry } from './core';
import type { Decider, RetryOptions } from './types';

/** Retries a method as long as `decider` says so. */
export function retryable<TReceiver, TArgs extends any[], TResponse>(
  decider: Decider<TReceiver, TArgs, TResponse>,
  options?: RetryOptions,
) {
  // Without parentheses it gets the prototype or the class, and the method name.
  // It would do nothing then.
  if (typeof decider !== 'function' || typeof options === 'string')
    throw new Error(
      '[retry] @retryable needs a decider, for example @retryable(hasError).',
    );
  return resolveWith(({ thisArg, propertyKey, original, args, wrapper }) =>
    runRetry<TResponse>({
      name: propertyKey,
      callOriginal: () => original.apply(thisArg, args),
      decide: (attempt, result) =>
        decider({
          mode: 'decorator',
          receiver: thisArg,
          propertyKey,
          wrapper,
          attempt,
          args: args as TArgs,
          ...result,
        }),
      registerAbort: (callback) =>
        retryChannel.onHost(thisArg, propertyKey, callback),
      abortKind: options?.abortKind,
    }),
  );
}
