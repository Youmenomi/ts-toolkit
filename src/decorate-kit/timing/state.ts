import { pullMap, type PullMapKey } from '../../pull-kit';
import { AbortedError } from '../abort/error';
import { createDeferred, type Deferred } from '../deferred';
import { createRealtimeTimer, type RealtimeTimer } from './realtime-timer';

/** What `throttle` and `debounce` remember between calls. */
export type TimingState<T = any> = {
  /** Set during the cooldown (throttle) or the quiet period (debounce). */
  timer?: RealtimeTimer;
  /** The latest call that is still to be run when the timer ends. */
  pendingCall?: () => T | Promise<T>;
  /** Those waiting for the next run, or for the last one when there is no trailing run. */
  callers: Deferred<T>[];
  lastRun?: Promise<T>;
};

export type TimingOptions = {
  /** Run at the first call. */
  leading?: boolean;
  /** Run when the time is over, with the latest arguments, if there were calls in the meantime. */
  trailing?: boolean;
};

export type DecoratorTimingOptions = TimingOptions & {
  /** `true` (default): every instance on its own. `false`: shared by the whole class. */
  isolated?: boolean;
};

export type RunTiming = <T>(
  state: TimingState<T>,
  call: () => T | Promise<T>,
  delay: number,
  options: Required<TimingOptions>,
) => Promise<T>;

export function resolveTimingOptions(
  name: string,
  defaults: Required<TimingOptions>,
  options?: TimingOptions,
) {
  const resolved = {
    leading: options?.leading ?? defaults.leading,
    trailing: options?.trailing ?? defaults.trailing,
  };
  if (!resolved.leading && !resolved.trailing)
    throw new Error(
      `[${name}] leading and trailing are both false: the function would never run`,
    );
  return resolved;
}

export function createTimingState<T>(): TimingState<T> {
  return { callers: [] };
}

export function startTimer(
  state: TimingState,
  delay: number,
  onEnd: () => void,
) {
  state.timer?.cancel();
  state.timer = createRealtimeTimer(delay, () => {
    state.timer = undefined;
    onEnd();
  });
}

export function run<T>(state: TimingState<T>, call: () => T | Promise<T>) {
  // Also turns a synchronous error into a rejection.
  state.lastRun = new Promise<T>((resolve) => {
    resolve(call());
  });
  return state.lastRun;
}

export function waitForNextRun<T>(state: TimingState<T>): Promise<T> {
  const caller = createDeferred<T>();
  state.callers.push(caller);
  return caller.promise;
}

export function settleCallers<T>(state: TimingState<T>, result?: Promise<T>) {
  const callers = state.callers;
  state.callers = [];
  result?.then(
    (value) => callers.forEach((caller) => caller.resolve(value)),
    (error) => callers.forEach((caller) => caller.reject(error)),
  );
}

export function runPending<T>(state: TimingState<T>): Promise<T> | undefined {
  const { pendingCall } = state;
  if (!pendingCall) return undefined;
  state.pendingCall = undefined;
  const result = run(state, pendingCall);
  settleCallers(state, result);
  return result;
}

export function cancelTiming(state: TimingState) {
  state.timer?.cancel();
  state.timer = undefined;
  state.pendingCall = undefined;
  for (const { promise, reject } of state.callers) {
    // Event handlers ignore the promise. A cancellation should not be reported as unhandled there.
    promise.catch(() => {});
    reject(new AbortedError());
  }
  state.callers = [];
}

export function flushTiming<T>(state: TimingState<T>): Promise<T | undefined> {
  if (!state.pendingCall) return Promise.resolve(undefined);
  state.timer?.cancel();
  state.timer = undefined;
  return runPending(state)!;
}

type StateMapKey = PullMapKey<PropertyKey, TimingState>;

export function getOrCreateState(
  host: object,
  propertyKey: PropertyKey,
  mapKey: StateMapKey,
) {
  const states = pullMap(host, mapKey);
  let state = states.get(propertyKey);
  if (!state) {
    state = createTimingState();
    states.set(propertyKey, state);
  }
  return state;
}

/** Of the instance, or of its class with `isolated: false`. */
export function findState(
  instance: object,
  propertyKey: PropertyKey,
  mapKey: StateMapKey,
) {
  return (
    pullMap(instance, mapKey).get(propertyKey) ??
    pullMap(instance.constructor, mapKey).get(propertyKey)
  );
}
