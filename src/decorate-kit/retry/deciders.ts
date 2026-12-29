import type { Decider, DeciderContext } from './types';

export type BackoffOptions = {
  /** Including the first attempt. Defaults to 10. */
  maxAttempts?: number;
  /** Wait after the first attempt, in ms. Doubles each time. Defaults to 1000. */
  baseDelay?: number;
  /** Longest wait, in ms. Defaults to 30000. */
  maxDelay?: number;
  /** Adds a random part of up to `jitter` × the wait, so that clients do not all retry at once. Defaults to 0. */
  jitter?: number;
};

/** Waits longer after every attempt. `stopWhen` tells which results should not be retried. */
export function exponentialBackoffDecider<
  TResponse,
  TReceiver = unknown,
  TArgs extends any[] = any[],
>({
  maxAttempts = 10,
  baseDelay = 1000,
  maxDelay = 30_000,
  jitter = 0,
  stopWhen,
}: BackoffOptions & {
  stopWhen: (
    context: DeciderContext<TReceiver, TArgs, TResponse>,
  ) => boolean | Promise<boolean>;
}): Decider<TReceiver, TArgs, TResponse> {
  return async (context) => {
    if (await stopWhen(context)) return false;
    if (context.attempt + 1 >= maxAttempts) return false;
    const delay = Math.min(baseDelay * 2 ** context.attempt, maxDelay);
    await new Promise((resolve) => {
      setTimeout(resolve, delay + delay * jitter * Math.random());
    });
    return true;
  };
}
