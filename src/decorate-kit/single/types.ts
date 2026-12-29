import type { AbortKind } from '../abort/core';

/**
 * What to do with a call made while another one is running.
 * - `coalesce`: wait for the running one and share its result
 * - `lock`: reject with `LockedError`
 * - `switch`: like `coalesce`, but those already waiting are rejected with `AbortedError`.
 *   The function is not run again, so the result is that of the arguments of the first call.
 */
export type SingleMode = 'coalesce' | 'switch' | 'lock';

export type WithSingleOptions<TArgs extends any[] = any[], TKey = any> = {
  /** Defaults to `coalesce`. */
  mode?: SingleMode;
  /** Only calls with the same key count as the same. By default the arguments are ignored. */
  keygen?: (args: TArgs) => TKey;
  /** Compares two keys. Defaults to the comparison of `Map`. */
  matchKeys?: (lookupKey: TKey, storedKey: TKey) => boolean;
  /** Used when aborted without a kind, or together with the parent. Defaults to `throw`. */
  abortKind?: AbortKind;
};

export type SingleOptions = WithSingleOptions & {
  /** `true` (default): every instance on its own. `false`: shared by the whole class. */
  isolated?: boolean;
};

/** The call was refused, because another one is running. */
export class LockedError extends Error {
  constructor(message = 'Task is locked: another invocation is in flight') {
    super(message);
    this.name = 'LockedError';
  }
}
