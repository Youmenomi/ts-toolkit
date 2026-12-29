import { definePullMapKey, pullMap } from '../../pull-kit';
import { ApplyMode } from '../const';
import { allowBare } from '../core/bare';
import { resolveWith } from '../resolve/decorator';
import type { Func } from '../types';
import {
  defaultCreateCache,
  defaultKeygen,
  type ICache,
  type MemoContext,
  memoCore,
} from './core';

export const MEMO_CONTEXT_MAP_SYMBOL = definePullMapKey('memo-context-map');

export type MemoOptions<
  TOrigFn extends (...args: any[]) => any,
  TKeygen extends (args: Parameters<TOrigFn>) => any,
> = {
  isolated?: boolean;
  keygen?: TKeygen;
  matchKeys?: (
    lookupKey: ReturnType<TKeygen>,
    storedKey: ReturnType<TKeygen>,
  ) => boolean;
  createCache?: () => ICache<ReturnType<TKeygen>, ReturnType<TOrigFn>>;
};

function getDefaultOptions<TOrigFn extends (...args: any[]) => any, TKey>() {
  return {
    isolated: true,
    keygen: defaultKeygen<TOrigFn>,
    createCache: defaultCreateCache<TKey, ReturnType<TOrigFn>>,
  };
}

export type MergedOptions<
  TOrigFn extends (...args: any[]) => any,
  TKey,
> = MemoOptions<TOrigFn, (args: Parameters<TOrigFn>) => TKey> &
  ReturnType<typeof getDefaultOptions<TOrigFn, TKey>>;

export const memo = /* @__PURE__ */ allowBare(function memo<
  TOwner,
  TOrigFn extends TOwner[keyof TOwner] & Func<TOwner>,
  TKeygen extends (args: Parameters<TOrigFn>) => any = (
    args: Parameters<TOrigFn>,
  ) => Parameters<TOrigFn>[0],
>(options?: MemoOptions<TOrigFn, TKeygen>) {
  return resolveWith<TOwner, keyof TOwner, TOrigFn>((resolveContext) => {
    const { thisArg, propertyKey } = resolveContext;
    const mergedOptions = {
      ...getDefaultOptions<TOrigFn, ReturnType<TKeygen>>(),
      ...options,
    };
    const { isolated, createCache } = mergedOptions;
    const host = isolated ? thisArg : (thisArg as any).constructor;
    const contextMap = pullMap<
      keyof TOwner,
      MemoContext<ReturnType<TKeygen>, TOrigFn>
    >(host, MEMO_CONTEXT_MAP_SYMBOL);

    let context = contextMap.get(propertyKey);
    if (!context) {
      const { keygen, matchKeys } = mergedOptions;
      context = {
        cache: createCache(),
        keygen,
        matchKeys,
      };
      contextMap.set(propertyKey, context);
    }

    return memoCore({
      mode: ApplyMode.Decorator,
      cache: context.cache,
      resolveContext,
      mergedOptions,
    });
  });
});

/**
@example

class Test {
    @memo({
        isolated: true,
        keygen: (args)=>{
            args//[a: number]
            return 'test';
        },
        matchKeys: (lookupKey, storedKey)=>{
            lookupKey//string
            storedKey//string
            return lookupKey === storedKey;
        },
        createCache: ()=>{
            return new Map();
        }
    })
    test(a: number) {
        return a.toString();
    }

    @memo({
        isolated: true,
        matchKeys: (lookupKey, storedKey)=>{
            lookupKey//number
            storedKey//number
            return lookupKey === storedKey;
        },
    })
    test2(a: number) {
        return a.toString();
    }
}

*/
