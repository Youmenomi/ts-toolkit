import { defineTiming } from '../timing/define';
import {
  run,
  runPending,
  type RunTiming,
  settleCallers,
  startTimer,
  waitForNextRun,
} from '../timing/state';

const runThrottle: RunTiming = (state, call, delay, { leading, trailing }) => {
  const cooldown = () => {
    startTimer(state, delay, () => {
      if (state.pendingCall) {
        // The trailing run counts as well: the next one is again `delay` later.
        cooldown();
        void runPending(state);
      } else {
        settleCallers(state, state.lastRun);
      }
    });
  };

  if (!state.timer) {
    cooldown();
    if (leading) return run(state, call);
  }
  if (trailing) state.pendingCall = call;
  return waitForNextRun(state);
};

const timing = defineTiming('throttle', runThrottle, {
  leading: true,
  trailing: true,
});

/** Runs a method at most once every `delay` ms. */
export const throttle = timing.decorator;
/** Runs a function at most once every `delay` ms. */
export const withThrottle = timing.wrap;
/** Drops the waiting call of a `@throttle` method. */
export const cancelThrottle = timing.cancel;
/** Runs the waiting call of a `@throttle` method now. */
export const flushThrottle = timing.flush;

export type { TimedFunction } from '../timing/define';
export type { DecoratorTimingOptions, TimingOptions } from '../timing/state';
