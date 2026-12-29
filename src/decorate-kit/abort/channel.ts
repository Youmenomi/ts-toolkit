import {
  definePullMapKey,
  definePullSetKey,
  hasMap,
  hasSet,
  pullMap,
  pullSet,
} from '../../pull-kit';
import type { Func } from '../types';
import { assertMethod } from '../utils';

/** Without a kind, the call uses its own `abortKind`. */
export type AbortCallback<TKind> = (kind?: TKind) => void;

/**
 * Which methods to abort, and how. `true` stands for the `abortKind` of the method, and `undefined`
 * leaves the method alone.
 *
 * `TOther` is for private methods, which are not in `keyof T`. TypeScript cannot tell them from a
 * misspelled name, so any name is accepted, and a wrong one throws.
 */
export type MethodKinds<T, TOther extends PropertyKey, TKind> = {
  [K in keyof T]?: TKind | true;
} & { [K in TOther]?: TKind | true };

/**
 * Finds the running calls of a function, or of a method of an instance, in order to abort them.
 * Each tool has its own channel, so aborting the retries does not touch the abortables.
 */
export function defineAbortChannel<TKind extends string>(name: string) {
  type Callbacks = Set<AbortCallback<TKind>>;
  const wrapperKey = definePullSetKey<AbortCallback<TKind>>(
    `abort:wrapper:${name}`,
  );
  const hostKey = definePullMapKey<PropertyKey, Callbacks>(
    `abort:host:${name}`,
  );

  function register(callbacks: Callbacks, callback: AbortCallback<TKind>) {
    callbacks.add(callback);
    return () => {
      callbacks.delete(callback);
    };
  }

  // Copied first: a callback may remove itself.
  function invoke(callbacks: Callbacks | undefined, kind?: TKind) {
    for (const callback of [...(callbacks ?? [])]) callback(kind);
  }

  return {
    onWrapper: (wrapper: Func, callback: AbortCallback<TKind>) =>
      register(pullSet(wrapper, wrapperKey), callback),

    abortWrapper(wrapper: Func, kind?: TKind) {
      if (hasSet(wrapper, wrapperKey))
        invoke(pullSet(wrapper, wrapperKey), kind);
    },

    onHost(
      host: object,
      propertyKey: PropertyKey,
      callback: AbortCallback<TKind>,
    ) {
      const map = pullMap(host, hostKey);
      let callbacks = map.get(propertyKey);
      if (!callbacks) {
        callbacks = new Set();
        map.set(propertyKey, callbacks);
      }
      return register(callbacks, callback);
    },

    /** `methods` is a `MethodKinds`. */
    abortOnHost(host: object, methods: object) {
      const kinds = methods as Record<PropertyKey, TKind | true | undefined>;
      const names = Reflect.ownKeys(kinds).filter((key) => kinds[key]);
      // All of them first, so that a wrong name does not leave the others half done.
      for (const key of names) assertMethod(name, host, key);
      if (!hasMap(host, hostKey)) return;
      const callbacks = pullMap(host, hostKey);
      for (const key of names) {
        const kind = kinds[key];
        invoke(callbacks.get(key), kind === true ? undefined : kind);
      }
    },

    abortAllOnHost(host: object, kind?: TKind) {
      if (!hasMap(host, hostKey)) return;
      for (const callbacks of pullMap(host, hostKey).values())
        invoke(callbacks, kind);
    },
  };
}
