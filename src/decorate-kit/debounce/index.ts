import { defineTiming } from '../timing/define';
import {
  run,
  runPending,
  type RunTiming,
  settleCallers,
  startTimer,
  waitForNextRun,
} from '../timing/state';

const runDebounce: RunTiming = (state, call, delay, { leading, trailing }) => {
  const isFirst = !state.timer;
  startTimer(state, delay, () => {
    if (state.pendingCall) void runPending(state);
    else settleCallers(state, state.lastRun);
  });
  if (isFirst && leading) return run(state, call);
  if (trailing) state.pendingCall = call;
  return waitForNextRun(state);
};

const timing = defineTiming('debounce', runDebounce, {
  leading: false,
  trailing: true,
});

/** Runs a method once it has not been called for `delay` ms. */
export const debounce = timing.decorator;
/** Runs a function once it has not been called for `delay` ms. */
export const withDebounce = timing.wrap;
/** Drops the waiting call of a `@debounce` method. */
export const cancelDebounce = timing.cancel;
/** Runs the waiting call of a `@debounce` method now. */
export const flushDebounce = timing.flush;

export type { TimedFunction } from '../timing/define';
export type { DecoratorTimingOptions, TimingOptions } from '../timing/state';
