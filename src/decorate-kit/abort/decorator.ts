import { allowBare } from '../core/bare';
import { resolveWith } from '../resolve/decorator';
import { abortKitChannel, type AbortOptions, runAbortable } from './core';

/** Makes the calls of a method abortable, with `abortMethods()` or `abortAllMethods()`. */
export const abortable = /* @__PURE__ */ allowBare((options?: AbortOptions) => {
  return resolveWith(({ thisArg, propertyKey, original, args }) =>
    runAbortable(
      propertyKey,
      () => original.apply(thisArg, args),
      (callback) => abortKitChannel.onHost(thisArg, propertyKey, callback),
      options?.abortKind ?? 'throw',
    ),
  );
});
