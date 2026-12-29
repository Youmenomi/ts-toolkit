import { defineAbortChannel, type MethodKinds } from '../abort/channel';
import type { AbortKind } from '../abort/core';
import type { Func } from '../types';

export const singleChannel = defineAbortChannel<AbortKind>('single');

/** Aborts the running call of a `withSingle` function for everyone waiting for it. */
export function abortSingleFunction(fn: Func, kind?: AbortKind) {
  singleChannel.abortWrapper(fn, kind);
}

/**
 * Aborts the running calls of some `@single` methods for everyone waiting for them:
 * `abortSingles(this, { load: true })`. `true` stands for the `abortKind` of the method, and
 * `undefined` leaves the method alone. With `isolated: false`, pass the class instead of an instance.
 */
export function abortSingles<
  T extends object,
  TOther extends PropertyKey = never,
>(instance: T, methods: MethodKinds<T, TOther, AbortKind>) {
  singleChannel.abortOnHost(instance, methods);
}

/** Aborts the running calls of all `@single` methods of an instance. */
export function abortAllSingles(instance: object, kind?: AbortKind) {
  singleChannel.abortAllOnHost(instance, kind);
}
