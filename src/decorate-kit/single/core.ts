import { type AbortKind, neverResolve } from '../abort/core';
import { AbortedError } from '../abort/error';
import { AbortNode, runBody, startCall } from '../abort/node';
import { createDeferred, type Deferred } from '../deferred';
import { isPromise } from '../utils';
import { LockedError, type WithSingleOptions } from './types';

type Caller<T> = Deferred<T> & { hideUnhandled: () => void };
/** A running call, and those waiting for it. */
type Slot<T> = {
  callers: Set<Caller<T>>;
  /** Not a child of any caller: it goes on when only one of them is aborted. */
  node: AbortNode;
};
export type SingleStore<T = any> = Map<unknown, Slot<T>>;

function findKey(
  store: SingleStore,
  key: unknown,
  matchKeys?: (lookupKey: any, storedKey: any) => boolean,
) {
  if (store.has(key) || !matchKeys) return key;
  for (const storedKey of store.keys())
    if (matchKeys(key, storedKey)) return storedKey;
  return key;
}

export function runSingle<T>({
  name,
  args,
  callOriginal,
  store,
  registerAbort,
  options: { mode = 'coalesce', keygen, matchKeys, abortKind = 'throw' },
}: {
  name: PropertyKey;
  args: any[];
  callOriginal: () => T | Promise<T>;
  store: SingleStore<T>;
  registerAbort: (callback: (kind?: AbortKind) => void) => () => void;
  options: WithSingleOptions;
}): Promise<T> {
  // Only waits for the slot. The running call has a node of its own.
  return startCall(name, async (node, hideUnhandled) => {
    let unregister: (() => void) | undefined;
    try {
      const key = findKey(store, keygen?.(args), matchKeys);
      let slot = store.get(key);
      if (slot) {
        if (mode === 'lock') throw new LockedError();
        if (mode === 'switch') {
          for (const caller of slot.callers) {
            caller.hideUnhandled();
            caller.reject(new AbortedError());
          }
        }
      } else {
        const running = new AbortNode(String(name));
        const isOwnAbort = (error: unknown) =>
          running.aborted && error instanceof AbortedError;
        let result: T | Promise<T>;
        try {
          result = runBody(running, callOriginal);
        } catch (error) {
          running.settle();
          if (isOwnAbort(error)) hideUnhandled();
          throw error;
        }
        if (!isPromise<T>(result)) {
          running.settle();
          return result;
        }
        const started: Slot<T> = { callers: new Set(), node: running };
        slot = started;
        store.set(key, slot);
        const finish = (settle: (caller: Caller<T>) => void) => {
          if (store.get(key) === started) store.delete(key);
          started.callers.forEach(settle);
          running.settle();
        };
        result.then(
          (value) => finish((caller) => caller.resolve(value)),
          (error) =>
            finish((caller) => {
              if (isOwnAbort(error)) caller.hideUnhandled();
              caller.reject(error);
            }),
        );
      }

      const { callers, node: running } = slot;
      let kind = abortKind;
      unregister = registerAbort((requested) => {
        if (node.aborted) return;
        kind = requested ?? abortKind;
        // The next call starts over.
        if (store.get(key)?.node === running) store.delete(key);
        running.abort();
        node.abort();
      });

      const caller = Object.assign(createDeferred<T>(), { hideUnhandled });
      callers.add(caller);
      const aborted = new Promise<void>((resolve) => {
        node.onAbort(resolve);
      });
      let value: T | void = undefined;
      try {
        value = await Promise.race([caller.promise, aborted]);
      } catch (error) {
        if (!node.aborted) throw error;
      } finally {
        callers.delete(caller);
      }
      if (!node.aborted) return value as T;
      if (kind === 'throw') {
        hideUnhandled();
        throw new AbortedError();
      }
      // Not awaited, so that `finally` still runs.
      return neverResolve();
    } finally {
      unregister?.();
      node.settle();
    }
  });
}
