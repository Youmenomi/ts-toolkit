import { withResolve } from '../resolve/wrapper';
import type { Func } from '../types';
import { singleChannel } from './abort';
import { runSingle, type SingleStore } from './core';
import type { WithSingleOptions } from './types';

/** Runs a function only once at a time. `mode` decides about the calls made in the meantime. */
export function withSingle<TOrigFn extends Func, TKey = unknown>(
  original: TOrigFn,
  options: WithSingleOptions<Parameters<TOrigFn>, TKey> = {},
) {
  type TResponse = Awaited<ReturnType<TOrigFn>>;
  const store: SingleStore<TResponse> = new Map();
  return withResolve<TOrigFn, Promise<TResponse>>(
    original,
    ({ wrapper, original, thisArg, args }) =>
      runSingle<TResponse>({
        name: original.name,
        args,
        callOriginal: () => original.apply(thisArg, args),
        store,
        registerAbort: (callback) => singleChannel.onWrapper(wrapper, callback),
        options: options as WithSingleOptions,
      }),
  );
}
