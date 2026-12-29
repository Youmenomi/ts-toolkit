import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  cancelDebounce,
  cancelThrottle,
  debounce,
  flushDebounce,
  flushThrottle,
  throttle,
  withDebounce,
  withThrottle,
} from '..';

const outcome = (promise: Promise<unknown>) =>
  promise.then(
    (value) => value,
    (error) => (error as Error).name,
  );

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function setup(
  wrap: typeof withThrottle,
  options?: { leading?: boolean; trailing?: boolean },
) {
  const runs: number[] = [];
  const fn = wrap(
    (n: number) => {
      runs.push(n);
      return n;
    },
    100,
    options,
  );
  return { runs, fn };
}

describe('throttle', () => {
  it('runs at once, then at most once per delay with the latest arguments', async () => {
    const { runs, fn } = setup(withThrottle);
    const calls = [fn(1), fn(2), fn(3)];
    expect(runs).toEqual([1]);
    await vi.advanceTimersByTimeAsync(100);
    expect(runs).toEqual([1, 3]);
    expect(await Promise.all(calls)).toEqual([1, 3, 3]);
    // The trailing run starts a new cooldown.
    void fn(4);
    expect(runs).toEqual([1, 3]);
    await vi.advanceTimersByTimeAsync(200);
    expect(runs).toEqual([1, 3, 4]);
    void fn(5);
    expect(runs).toEqual([1, 3, 4, 5]);
  });

  it('can wait for the end of the delay', async () => {
    const { runs, fn } = setup(withThrottle, { leading: false });
    void fn(1);
    await vi.advanceTimersByTimeAsync(60);
    void fn(2);
    expect(runs).toEqual([]);
    await vi.advanceTimersByTimeAsync(40);
    expect(runs).toEqual([2]);
  });
});

describe('debounce', () => {
  it('runs once the calls have stopped, with the latest arguments', async () => {
    const { runs, fn } = setup(withDebounce);
    const calls = [fn(1)];
    await vi.advanceTimersByTimeAsync(60);
    calls.push(fn(2));
    await vi.advanceTimersByTimeAsync(60);
    expect(runs).toEqual([]);
    await vi.advanceTimersByTimeAsync(40);
    expect(runs).toEqual([2]);
    expect(await Promise.all(calls)).toEqual([2, 2]);
  });

  it('can also run at the first call', async () => {
    const { runs, fn } = setup(withDebounce, { leading: true });
    const calls = [fn(1), fn(2)];
    expect(runs).toEqual([1]);
    await vi.advanceTimersByTimeAsync(100);
    expect(await Promise.all(calls)).toEqual([1, 2]);
  });
});

describe.each([
  ['throttle', withThrottle],
  ['debounce', withDebounce],
] as const)('%s', (name, wrap) => {
  it('does not run a single call twice', async () => {
    const { runs, fn } = setup(wrap, { leading: true, trailing: true });
    void fn(1);
    await vi.advanceTimersByTimeAsync(500);
    expect(runs).toEqual([1]);
  });

  describe('without a trailing run', () => {
    const options = { leading: true, trailing: false };

    it('ignores the calls in between, which share the result', async () => {
      const { runs, fn } = setup(wrap, options);
      const calls = [fn(1), fn(2)];
      expect(await fn.flush()).toBeUndefined();
      await vi.advanceTimersByTimeAsync(100);
      expect(await Promise.all(calls)).toEqual([1, 1]);
      expect(runs).toEqual([1]);
    });

    // A button locked for a second, and a request that takes longer.
    it('shares the result of a run that outlasts the delay', async () => {
      const save = wrap(
        async (n: number) => {
          await new Promise((resolve) => setTimeout(resolve, 300));
          return n;
        },
        100,
        options,
      );
      const first = [save(1), save(2)];
      await vi.advanceTimersByTimeAsync(400);
      expect(await Promise.all(first)).toEqual([1, 1]);
      const second = [save(3), save(4)];
      await vi.advanceTimersByTimeAsync(400);
      expect(await Promise.all(second)).toEqual([3, 3]);
    });
  });

  it('rejects everyone when the function fails, even synchronously', async () => {
    const fail = wrap(
      () => {
        throw new TypeError();
      },
      100,
      { leading: true },
    );
    const calls = [outcome(fail()), outcome(fail())];
    await vi.advanceTimersByTimeAsync(100);
    expect(await Promise.all(calls)).toEqual(['TypeError', 'TypeError']);
  });

  it('cancel() drops the waiting call', async () => {
    const { runs, fn } = setup(wrap, { leading: false });
    const call = outcome(fn(1));
    fn.cancel();
    expect(await call).toBe('AbortedError');
    await vi.advanceTimersByTimeAsync(200);
    expect(runs).toEqual([]);
    void fn(2);
    await vi.advanceTimersByTimeAsync(100);
    expect(runs).toEqual([2]);
  });

  // As in `addEventListener('scroll', onScroll)`, then cancel() when leaving the page.
  it('cancel() is not reported as unhandled when the promise is ignored', async () => {
    vi.useRealTimers();
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    const { fn } = setup(wrap, { leading: false });
    void fn(1);
    fn.cancel();
    await new Promise((resolve) => setTimeout(resolve, 5));
    process.off('unhandledRejection', unhandled);
    expect(unhandled).not.toHaveBeenCalled();
  });

  it('flush() runs the waiting call now, once', async () => {
    const { runs, fn } = setup(wrap, { leading: false });
    expect(await fn.flush()).toBeUndefined();
    const call = fn(1);
    expect(await fn.flush()).toBe(1);
    expect(await call).toBe(1);
    await vi.advanceTimersByTimeAsync(200);
    expect(runs).toEqual([1]);
  });

  it('decorates methods, per instance or per class', async () => {
    const decorate = name === 'throttle' ? throttle : debounce;
    const cancel = name === 'throttle' ? cancelThrottle : cancelDebounce;
    const flush = name === 'throttle' ? flushThrottle : flushDebounce;
    const runs: string[] = [];
    class Page {
      constructor(readonly name: string) {}
      @decorate(100, { leading: false })
      async own(n: number) {
        runs.push(`${this.name}${n}`);
        return n;
      }
      @decorate(100, { leading: false, isolated: false })
      async shared(n: number) {
        runs.push(`shared ${this.name}${n}`);
      }
    }
    const [a, b] = [new Page('a'), new Page('b')];
    cancel(a, 'own');
    expect(await flush(a, 'own')).toBeUndefined();
    const calls = [outcome(a.own(1)), b.own(1), a.shared(1), b.shared(2)];
    cancel(a, 'own');
    expect(await flush(b, 'own')).toBe(1);
    await flush(a, 'shared');
    expect(await calls[0]).toBe('AbortedError');
    await Promise.all(calls);
    expect(runs).toEqual(['b1', 'shared b2']);
  });

  it('refuses options with which it would never run', () => {
    expect(() => setup(wrap, { leading: false, trailing: false })).toThrow(
      'never run',
    );
  });
});

describe('in a background tab', () => {
  function setupPage() {
    const listeners = new Set<() => void>();
    const page = {
      visibilityState: 'hidden',
      addEventListener: (_: string, listener: () => void) =>
        listeners.add(listener),
      removeEventListener: (_: string, listener: () => void) =>
        listeners.delete(listener),
    };
    vi.stubGlobal('document', page);
    const change = (state: string) => {
      page.visibilityState = state;
      listeners.forEach((listener) => {
        listener();
      });
    };
    return { listeners, change };
  }

  it('runs when the page is shown again, if the time is over', async () => {
    const { listeners, change } = setupPage();
    const { runs, fn } = setup(withDebounce);
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    void fn(1);
    now = 50;
    change('visible');
    change('hidden');
    now = 100;
    change('hidden');
    expect(runs).toEqual([]);
    change('visible');
    expect(runs).toEqual([1]);
    expect(listeners.size).toBe(0);
    await vi.advanceTimersByTimeAsync(500);
    expect(runs).toEqual([1]);
  });

  it('stops listening when cancelled', () => {
    const { listeners } = setupPage();
    const { fn } = setup(withDebounce);
    void fn(1);
    expect(listeners.size).toBe(1);
    fn.cancel();
    expect(listeners.size).toBe(0);
  });
});
