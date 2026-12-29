export type SafeResult<T> = { done: T } | { caught: unknown };

/** Waits for a promise. The returned one never rejects. */
export function safeAwait<T>(promise: Promise<T>): Promise<SafeResult<T>> {
  return promise.then(
    (done) => ({ done }),
    (caught: unknown) => ({ caught }),
  );
}

/** Calls a synchronous function, like `Function.prototype.call`. */
export function safeCall<T extends any[], R>(
  thisArg: unknown,
  fn: (...args: T) => R,
  ...args: T
): SafeResult<R> {
  return safeApply(thisArg, fn, args);
}

/** Calls a synchronous function, like `Function.prototype.apply`. */
export function safeApply<T extends any[], R>(
  thisArg: unknown,
  fn: (...args: T) => R,
  args?: T,
): SafeResult<R> {
  try {
    return { done: fn.apply(thisArg, args ?? ([] as unknown[] as T)) };
  } catch (caught) {
    return { caught };
  }
}

export function isCaught(
  result: SafeResult<unknown>,
): result is { caught: unknown } {
  return 'caught' in result;
}

/** Renames `done` and `caught`, for example to what an API expects. */
export function formatResult<T, D extends string, C extends string>(
  result: SafeResult<T>,
  keys: { doneKey: D; caughtKey: C },
): Record<D, T> | Record<C, unknown> {
  return isCaught(result)
    ? ({ [keys.caughtKey]: result.caught } as Record<C, unknown>)
    : ({ [keys.doneKey]: result.done } as Record<D, T>);
}
