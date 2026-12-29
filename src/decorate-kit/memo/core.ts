import { hasMap, hasProp, pullMap, pullProp } from '../../pull-kit';
import type { ApplyMode } from '../const';
import type { ResolverContext as DecoratorResolverContext } from '../resolve/decorator';
import type { ResolverContext as WrapperResolverContext } from '../resolve/wrapper';
import type { Func } from '../types';
import { assertMethod, isPromise } from '../utils';
import {
  MEMO_CONTEXT_MAP_SYMBOL,
  type MergedOptions as DecoratorMergedOptions,
} from './decorator';
import {
  MEMO_CONTEXT_SYMBOL,
  type MergedOptions as WrapperMergedOptions,
} from './wrapper';

export interface ICache<K, V> {
  has(key: K): boolean;
  get(key: K): V | undefined;
  set(key: K, value: V): this;
  delete(key: K): boolean;
  clear(): void;
  [Symbol.iterator](): IterableIterator<[K, V]>;
}

export function defaultKeygen<TOrigFn extends (...args: any[]) => any>(
  args: Parameters<TOrigFn>,
) {
  return args[0] as Parameters<TOrigFn>[0];
}

export function defaultCreateCache<K, V>(): ICache<K, V> {
  return new Map<K, V>();
}

type MemoCoreContext<TOrigFn extends (...args: any[]) => any, TKey, TOwner> = {
  cache: ICache<TKey, ReturnType<TOrigFn>>;
} & (
  | {
      mode: ApplyMode.Decorator;
      resolveContext: DecoratorResolverContext<
        TOwner,
        keyof TOwner,
        TOrigFn,
        ReturnType<TOrigFn>
      >;
      mergedOptions: DecoratorMergedOptions<TOrigFn, TKey>;
    }
  | {
      mode: ApplyMode.Wrapper;
      resolveContext: WrapperResolverContext<TOrigFn, ReturnType<TOrigFn>>;
      mergedOptions: WrapperMergedOptions<TOrigFn, TKey>;
    }
);

export function memoCore<TOrigFn extends (...args: any[]) => any, TKey, TOwner>(
  context: MemoCoreContext<TOrigFn, TKey, TOwner>,
) {
  const { cache, mergedOptions, resolveContext } = context;
  const { keygen, matchKeys } = mergedOptions;
  const { original, args } = resolveContext;
  const lookupKey = keygen(args);
  if (cache.has(lookupKey)) {
    return cache.get(lookupKey);
  } else if (matchKeys) {
    for (const [storedKey, value] of cache) {
      if (matchKeys(lookupKey, storedKey)) {
        return value;
      }
    }
  }
  const result = original.apply(resolveContext.thisArg, args);
  cache.set(lookupKey, result);
  if (isPromise(result)) {
    // Only drop our own entry: the cache may have been cleared and refilled meanwhile.
    result.then(undefined, (reason) => {
      if (cache.get(lookupKey) === result) cache.delete(lookupKey);
      console.error(reason);
    });
  }
  return result;
}

export type MemoContext<TKey, TOrigFn extends (...args: any[]) => any> = {
  cache: ICache<TKey, ReturnType<TOrigFn>>;
  keygen: (args: Parameters<TOrigFn>) => TKey;
  matchKeys?: (lookupKey: TKey, storedKey: TKey) => boolean;
};

function isFuncHead(
  input: [Func, any[]?] | [{ constructor: object }, PropertyKey, any[]?],
): input is [Func, any[]?] {
  return typeof input[0] === 'function';
}

export function clearMemoCache<
  TInstance extends { constructor: object } & { [key in TMethodName]: Func },
  TMethodName extends keyof TInstance,
>(
  instance: TInstance,
  methodName: TMethodName,
  params?: Parameters<TInstance[TMethodName]>,
): void;
export function clearMemoCache<TFn extends Func>(
  fn: TFn,
  params?: Parameters<TFn>,
): void;
export function clearMemoCache<TMethodName extends PropertyKey>(
  ...args:
    | [Func, any[]?]
    | [
        { constructor: object } & { [key in TMethodName]: Func },
        TMethodName,
        any[]?,
      ]
) {
  let context: MemoContext<any, any> | undefined;
  let parameters: any[] | undefined;
  if (isFuncHead(args)) {
    const [fn, params] = args;
    if (hasProp(fn, MEMO_CONTEXT_SYMBOL)) {
      context = pullProp<MemoContext<typeof params, typeof fn>>(
        fn,
        MEMO_CONTEXT_SYMBOL,
      );
      parameters = params;
    }
  } else {
    const [instance, methodName, params] = args;
    assertMethod('memo', instance, methodName);
    for (const host of [instance, instance.constructor]) {
      if (!hasMap(host, MEMO_CONTEXT_MAP_SYMBOL)) continue;
      context = pullMap<PropertyKey, MemoContext<any, any>>(
        host,
        MEMO_CONTEXT_MAP_SYMBOL,
      ).get(methodName);
      if (context) break;
    }
    parameters = params;
  }

  if (!context) return;
  if (parameters) {
    const { cache, keygen, matchKeys } = context;
    const lookupKey = keygen(parameters);
    if (matchKeys) {
      for (const [storedKey, _value] of cache) {
        if (matchKeys(lookupKey, storedKey)) {
          cache.delete(storedKey);
        }
      }
    } else {
      cache.delete(lookupKey);
    }
  } else {
    context.cache.clear();
  }
}

export function clearAllMemoCaches(instance: object) {
  if (hasMap(instance, MEMO_CONTEXT_MAP_SYMBOL)) {
    pullMap<PropertyKey, MemoContext<any, any>>(
      instance,
      MEMO_CONTEXT_MAP_SYMBOL,
    ).forEach((context) => {
      context.cache.clear();
    });
  }
}
