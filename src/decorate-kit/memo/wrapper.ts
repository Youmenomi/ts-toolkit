import { definePullPropKey, pullProp, pushProp } from '../../pull-kit';
import { ApplyMode } from '../const';
import { withResolve } from '../resolve/wrapper';
import type { Func } from '../types';
import {
  defaultCreateCache,
  defaultKeygen,
  type ICache,
  type MemoContext,
  memoCore,
} from './core';

export const MEMO_CONTEXT_SYMBOL = definePullPropKey('memo-context');

export type MemoOptions<
  TOrigFn extends (...args: any[]) => any,
  TKeygen extends (args: Parameters<TOrigFn>) => any,
> = {
  keygen?: TKeygen;
  matchKeys?: (
    lookupKey: ReturnType<TKeygen>,
    storedKey: ReturnType<TKeygen>,
  ) => boolean;
  createCache?: () => ICache<ReturnType<TKeygen>, ReturnType<TOrigFn>>;
};

function getDefaultOptions<TOrigFn extends (...args: any[]) => any, TKey>() {
  return {
    keygen: defaultKeygen<TOrigFn>,
    createCache: defaultCreateCache<TKey, ReturnType<TOrigFn>>,
  };
}

export type MergedOptions<
  TOrigFn extends (...args: any[]) => any,
  TKey,
> = MemoOptions<TOrigFn, (args: Parameters<TOrigFn>) => TKey> &
  ReturnType<typeof getDefaultOptions<TOrigFn, TKey>>;

export function memoize<
  TOrigFn extends Func,
  TKeygen extends (args: Parameters<TOrigFn>) => any = (
    args: Parameters<TOrigFn>,
  ) => Parameters<TOrigFn>[0],
>(original: TOrigFn, options?: MemoOptions<TOrigFn, TKeygen>) {
  return withResolve<TOrigFn, ReturnType<TOrigFn>>(
    original,
    (resolveContext) => {
      const { wrapper } = resolveContext;

      const mergedOptions = {
        ...getDefaultOptions<TOrigFn, ReturnType<TKeygen>>(),
        ...options,
      };
      const { createCache } = mergedOptions;

      let context = pullProp<MemoContext<ReturnType<TKeygen>, TOrigFn>>(
        wrapper,
        MEMO_CONTEXT_SYMBOL,
      );
      if (!context) {
        const { keygen, matchKeys } = mergedOptions;
        context = {
          cache: createCache(),
          keygen,
          matchKeys,
        };
        pushProp(wrapper, context, MEMO_CONTEXT_SYMBOL);
      }

      return memoCore({
        mode: ApplyMode.Wrapper,
        cache: context.cache,
        resolveContext,
        mergedOptions,
      });
    },
  );
}
