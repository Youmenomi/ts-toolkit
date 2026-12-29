import { withResolve } from '../resolve/wrapper';
import type { Func } from '../types';
import { abortKitChannel, type AbortOptions, runAbortable } from './core';

/** Makes the calls of a function abortable, with `abortFunction()`. */
export function withAbort<TOrigFn extends Func>(
  original: TOrigFn,
  options?: AbortOptions,
) {
  return withResolve<TOrigFn, Promise<Awaited<ReturnType<TOrigFn>>>>(
    original,
    ({ wrapper, original, thisArg, args }) =>
      runAbortable(
        original.name,
        () => original.apply(thisArg, args),
        (callback) => abortKitChannel.onWrapper(wrapper, callback),
        options?.abortKind ?? 'throw',
      ),
  );
}
