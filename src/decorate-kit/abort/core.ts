import type { Func } from '../types';
import { defineAbortChannel, type MethodKinds } from './channel';
import { AbortedError } from './error';
import { runBody, startCall } from './node';

/**
 * What the caller of an aborted call gets.
 * - `throw`: its promise rejects with `AbortedError`, which is not reported when nobody waits for it
 * - `silent`: its promise never settles
 */
export type AbortKind = 'silent' | 'throw';

export type AbortOptions = {
  /** Used when the call is aborted without a kind, or together with its parent. Defaults to `throw`. */
  abortKind?: AbortKind;
};

export const abortKitChannel = defineAbortChannel<AbortKind>('abort');

/** Aborts the running calls of a `withAbort` function. */
export function abortFunction(fn: Func, kind?: AbortKind) {
  abortKitChannel.abortWrapper(fn, kind);
}

/**
 * Aborts the running calls of some `@abortable` methods: `abortMethods(this, { load: true })`.
 * `true` stands for the `abortKind` of the method, and `undefined` leaves the method alone.
 */
export function abortMethods<
  T extends object,
  TOther extends PropertyKey = never,
>(instance: T, methods: MethodKinds<T, TOther, AbortKind>) {
  abortKitChannel.abortOnHost(instance, methods);
}

/**
 * Aborts the running calls of all `@abortable` methods of an instance.
 * Without a kind, each method uses its own `abortKind`.
 */
export function abortAllMethods(instance: object, kind?: AbortKind) {
  abortKitChannel.abortAllOnHost(instance, kind);
}

export function neverResolve(): Promise<never> {
  return new Promise(() => {
    /** */
  });
}

export function runAbortable<T>(
  name: PropertyKey,
  callOriginal: () => T | Promise<T>,
  registerAbort: (callback: (kind?: AbortKind) => void) => () => void,
  abortKind: AbortKind,
): Promise<T> {
  return startCall(name, async (node, hideUnhandled) => {
    node.expectsGuard = true;
    let kind = abortKind;
    const unregister = registerAbort((requested) => {
      if (node.aborted) return;
      kind = requested ?? abortKind;
      node.abort();
    });

    try {
      const aborted = new Promise<void>((resolve) => {
        node.onAbort(resolve);
      });
      let value: T | void = undefined;
      try {
        value = await Promise.race([runBody(node, callOriginal), aborted]);
      } catch (error) {
        // After an abort, errors are its consequence, such as the AbortError of fetch().
        if (!node.aborted) throw error;
      }
      if (!node.aborted) return value as T;
      if (kind === 'throw') {
        hideUnhandled();
        throw new AbortedError();
      }
      // Not awaited, so that `finally` still runs.
      return neverResolve();
    } finally {
      unregister();
      node.settle();
    }
  });
}
