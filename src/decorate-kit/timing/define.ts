import { definePullMapKey } from '../../pull-kit';
import { resolveWith } from '../resolve/decorator';
import { withResolve } from '../resolve/wrapper';
import type { Func } from '../types';
import { assertMethod } from '../utils';
import {
  cancelTiming,
  createTimingState,
  type DecoratorTimingOptions,
  findState,
  flushTiming,
  getOrCreateState,
  resolveTimingOptions,
  type RunTiming,
  type TimingOptions,
  type TimingState,
} from './state';

export type TimedFunction<TOrigFn extends Func> = Func<
  any,
  Parameters<TOrigFn>,
  Promise<Awaited<ReturnType<TOrigFn>>>
> & {
  /** Drops the waiting call. Its callers are rejected with `AbortedError`. */
  cancel: () => void;
  /** Runs the waiting call now. Resolves to `undefined` if there is none. */
  flush: () => Promise<Awaited<ReturnType<TOrigFn>> | undefined>;
};

/** `throttle` and `debounce` only differ in when they run. Everything around that is here. */
export function defineTiming(
  name: string,
  runTiming: RunTiming,
  defaults: Required<TimingOptions>,
) {
  const states = definePullMapKey<PropertyKey, TimingState>(`${name}-states`);

  function decorator(delay: number, options?: DecoratorTimingOptions) {
    // Without parentheses it gets the prototype instead, and would do nothing.
    if (typeof delay !== 'number')
      throw new Error(
        `[${name}] @${name} needs a delay in milliseconds, for example @${name}(300).`,
      );
    const timing = resolveTimingOptions(name, defaults, options);
    return resolveWith(({ thisArg, propertyKey, original, args }) => {
      const host =
        (options?.isolated ?? true) ? thisArg : (thisArg.constructor as object);
      return runTiming(
        getOrCreateState(host, propertyKey, states),
        () => original.apply(thisArg, args),
        delay,
        timing,
      );
    });
  }

  function wrap<TOrigFn extends Func>(
    original: TOrigFn,
    delay: number,
    options?: TimingOptions,
  ): TimedFunction<TOrigFn> {
    type TResponse = Awaited<ReturnType<TOrigFn>>;
    const timing = resolveTimingOptions(name, defaults, options);
    const state = createTimingState<TResponse>();
    const wrapped = withResolve<TOrigFn, Promise<TResponse>>(
      original,
      ({ original, thisArg, args }) =>
        runTiming<TResponse>(
          state,
          () => original.apply(thisArg, args),
          delay,
          timing,
        ),
    );
    return Object.assign(wrapped, {
      cancel: () => {
        cancelTiming(state);
      },
      flush: () => flushTiming(state),
    });
  }

  function cancel(instance: object, propertyKey: PropertyKey) {
    assertMethod(name, instance, propertyKey);
    const state = findState(instance, propertyKey, states);
    if (state) cancelTiming(state);
  }

  async function flush(
    instance: object,
    propertyKey: PropertyKey,
  ): Promise<any> {
    assertMethod(name, instance, propertyKey);
    const state = findState(instance, propertyKey, states);
    return state && flushTiming(state);
  }

  return { decorator, wrap, cancel, flush };
}
