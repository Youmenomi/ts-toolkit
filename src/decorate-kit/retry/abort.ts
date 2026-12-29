import { defineAbortChannel, type MethodKinds } from '../abort/channel';
import type { Func } from '../types';
import type { RetryAbortKind } from './types';

export const retryChannel = defineAbortChannel<RetryAbortKind>('retry');

/** Aborts the running calls of a `withRetry` function. */
export function abortRetryFunction(fn: Func, kind?: RetryAbortKind) {
  retryChannel.abortWrapper(fn, kind);
}

/**
 * Aborts the running calls of some `@retryable` methods: `abortRetries(this, { load: true })`.
 * `true` stands for the `abortKind` of the method, and `undefined` leaves the method alone.
 */
export function abortRetries<
  T extends object,
  TOther extends PropertyKey = never,
>(instance: T, methods: MethodKinds<T, TOther, RetryAbortKind>) {
  retryChannel.abortOnHost(instance, methods);
}

/** Aborts the running calls of all `@retryable` methods of an instance. */
export function abortAllRetries(instance: object, kind?: RetryAbortKind) {
  retryChannel.abortAllOnHost(instance, kind);
}
