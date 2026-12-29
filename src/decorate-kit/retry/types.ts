import type { Func } from '../types';

/**
 * What the caller of an aborted call gets.
 * - `throwError`: its promise rejects with `RETRY_ABORT_EVENT`
 * - `lastResponse`: the result of the last attempt that ended, or `RETRY_ABORT_EVENT` if there is none
 * - `silent`: its promise never settles
 */
export type RetryAbortKind = 'silent' | 'throwError' | 'lastResponse';

export const RETRY_ABORT_EVENT = Symbol('retry-aborted-event');

export type RetryOptions = {
  /** Used when the retries are aborted without a kind, or together with their parent. Defaults to `throwError`. */
  abortKind?: RetryAbortKind;
};

export type RetryResult<TResponse> =
  { response: TResponse } | { error: unknown };

export function hasError(result: object): result is { error: unknown } {
  return 'error' in result;
}

type DeciderContextBase<TArgs extends any[], TResponse> = {
  attempt: number;
  args: TArgs;
} & RetryResult<TResponse>;

export type WrapperDeciderContext<
  TArgs extends any[],
  TResponse,
> = DeciderContextBase<TArgs, TResponse> & {
  mode: 'wrapper';
  wrapper: Func<any, TArgs, Promise<TResponse>>;
};

export type DecoratorDeciderContext<
  TReceiver,
  TArgs extends any[],
  TResponse,
> = DeciderContextBase<TArgs, TResponse> & {
  mode: 'decorator';
  wrapper: Func<TReceiver, TArgs, Promise<TResponse>>;
  receiver: TReceiver;
  propertyKey: PropertyKey;
};

export type DeciderContext<TReceiver, TArgs extends any[], TResponse> =
  | WrapperDeciderContext<TArgs, TResponse>
  | DecoratorDeciderContext<TReceiver, TArgs, TResponse>;

/** Called after every attempt. `true` tries again, `false` ends with the result of this attempt. */
export type Decider<TReceiver, TArgs extends any[], TResponse> = (
  context: DeciderContext<TReceiver, TArgs, TResponse>,
) => boolean | Promise<boolean>;
