import { describe, expect, it, vi } from 'vitest';

import { abortAllSingles, single } from '..';
import { abortFunction, withAbort } from '../abort';
import { AbortNode } from '../abort/node';
import {
  abortAllRetries,
  abortRetries,
  abortRetryFunction,
  exponentialBackoffDecider,
  hasError,
  RETRY_ABORT_EVENT,
  retryable,
  withRetry,
} from '.';

const tick = () => new Promise((r) => setTimeout(r, 5));
const never = () => new Promise<never>(() => {});
const offline = async () => {
  throw new Error('offline');
};
const outcome = (promise: Promise<unknown>) =>
  promise.then(
    (value) => value,
    (error) => (error === RETRY_ABORT_EVENT ? 'aborted' : error.message),
  );
const soon = (promise: Promise<unknown>) =>
  Promise.race([outcome(promise), tick().then(() => 'pending')]);

describe('withRetry', () => {
  it('retries until the decider stops, and can be called again', async () => {
    let calls = 0;
    const load = withRetry(
      async () => {
        calls++;
        if (calls % 3) throw new Error('offline');
        return 'ok';
      },
      (ctx) => hasError(ctx) && ctx.attempt < 5,
    );
    expect(await load()).toBe('ok');
    expect(await load()).toBe('ok');
    expect(calls).toBe(6);
  });

  it('rethrows the last error when giving up', async () => {
    const load = withRetry(offline, async (ctx) => ctx.attempt < 1);
    await expect(load()).rejects.toThrow('offline');
  });

  it('retries plain functions, whether they reject or throw', async () => {
    let calls = 0;
    const load = withRetry(() => {
      calls++;
      if (calls === 1) return Promise.reject(new Error('offline'));
      if (calls === 2) throw new Error('offline');
      return Promise.resolve('ok');
    }, hasError);
    expect(await load()).toBe('ok');
    expect(await withRetry(() => 1, hasError)()).toBe(1);
  });

  it('keeps `this`, and tells the decider about the call', async () => {
    const contexts: object[] = [];
    const add = withRetry(
      async function (this: { base: number }, n: number) {
        return this.base + n;
      },
      (ctx) => {
        contexts.push(ctx);
        return false;
      },
    );
    expect(await add.call({ base: 1 }, 2)).toBe(3);
    expect(contexts).toEqual([
      { mode: 'wrapper', wrapper: add, attempt: 0, args: [2], response: 3 },
    ]);
  });

  it('propagates a decider that throws', async () => {
    const load = withRetry(
      async () => 1,
      () => Promise.reject(new Error('bad decider')),
    );
    await expect(load()).rejects.toThrow('bad decider');
  });
});

describe('retryable', () => {
  it('works on every instance and every call', async () => {
    let calls = 0;
    const contexts: object[] = [];
    class Api {
      @retryable((ctx) => {
        contexts.push(ctx);
        return hasError(ctx);
      })
      async load(_id: number) {
        if (++calls % 2) throw new Error('offline');
        return 'ok';
      }
    }
    const api = new Api();
    expect(await api.load(1)).toBe('ok');
    expect(await api.load(1)).toBe('ok');
    expect(await new Api().load(1)).toBe('ok');
    expect(contexts[1]).toEqual({
      mode: 'decorator',
      wrapper: expect.any(Function),
      receiver: api,
      propertyKey: 'load',
      attempt: 1,
      args: [1],
      response: 'ok',
    });
  });
});

describe('abort', () => {
  it('ends the wait before the next attempt', async () => {
    const load = withRetry(offline, never);
    const thrown = load();
    await tick();
    abortRetryFunction(load);
    expect(await soon(thrown)).toBe('aborted');
    const last = load();
    await tick();
    abortRetryFunction(load, 'lastResponse');
    expect(await soon(last)).toBe('offline');
  });

  it('ends an attempt that is still running, and does not retry it', async () => {
    let calls = 0;
    const load = withRetry(
      async () => {
        calls++;
        await tick();
        throw new Error('offline');
      },
      () => true,
    );
    const thrown = load();
    abortRetryFunction(load);
    expect(await outcome(thrown)).toBe('aborted');
    // No attempt has ended yet, so there is no last response.
    const last = load();
    abortRetryFunction(load, 'lastResponse');
    expect(await outcome(last)).toBe('aborted');
    await tick();
    await tick();
    expect(calls).toBe(2);
  });

  it('neither asks the decider nor runs again after the abort', async () => {
    let [calls, decisions] = [0, 0];
    let decide = (_retry: boolean) => {};
    const load = withRetry(
      async () => {
        calls++;
        await tick();
      },
      () => {
        decisions++;
        return new Promise<boolean>((resolve) => {
          decide = resolve;
        });
      },
    );
    const during = outcome(load());
    abortRetryFunction(load);
    await during;
    await tick();
    expect([calls, decisions]).toEqual([1, 0]);
    const waiting = outcome(load());
    await vi.waitUntil(() => decisions === 1, { interval: 1 });
    abortRetryFunction(load);
    decide(true);
    await waiting;
    await tick();
    expect([calls, decisions]).toEqual([2, 1]);
  });

  it("gives the last successful response on 'lastResponse'", async () => {
    const poll = withRetry(async () => 'processing', never, {
      abortKind: 'lastResponse',
    });
    const call = poll();
    await tick();
    abortRetryFunction(poll);
    expect(await call).toBe('processing');
  });

  // For code that should simply stop, such as after leaving the page. Not even finally() runs.
  it("never settles on 'silent', and leaves nothing behind", async () => {
    const settle = vi.spyOn(AbortNode.prototype, 'settle');
    const load = withRetry(offline, never);
    const call = load();
    await tick();
    abortRetryFunction(load, 'silent');
    expect(await soon(call)).toBe('pending');
    expect(settle).toHaveBeenCalledOnce();
  });

  it('does not affect calls made afterwards', async () => {
    const load = withRetry(tick, () => false);
    const first = load();
    abortRetryFunction(load);
    abortRetryFunction(load);
    expect(await outcome(first)).toBe('aborted');
    expect(await outcome(load())).toBeUndefined();
  });

  it('aborts decorated methods, one or all', async () => {
    class Api {
      @retryable(never)
      async load() {
        return 'load';
      }
      @retryable(never)
      async save() {
        return 'save';
      }
    }
    const api = new Api();
    abortRetries(api, { load: true });
    const calls = [outcome(api.load()), outcome(api.save())];
    const otherApi = new Api();
    const other = otherApi.load();
    await tick();
    abortRetries(api, { load: true });
    expect(await calls[0]).toBe('aborted');
    abortAllRetries(api, 'lastResponse');
    expect(await calls[1]).toBe('save');
    expect(await soon(other)).toBe('pending');
    abortAllRetries(otherApi);
    await expect(other).rejects.toBe(RETRY_ABORT_EVENT);
  });

  it('follows the call it is part of', async () => {
    const load = withRetry(offline, never);
    const page = withAbort(() => load());
    const call = page();
    await tick();
    abortFunction(page);
    await expect(call).rejects.toThrow('Aborted');
  });

  it('goes inwards only when retries are nested', async () => {
    const inner = withRetry(offline, never);
    const outer = withRetry(inner, never);
    const innerCall = outcome(inner());
    const outerCall = outer();
    await tick();
    abortRetryFunction(outer);
    expect(await soon(outerCall)).toBe('aborted');
    expect(await soon(innerCall)).toBe('pending');
    const again = outer();
    await tick();
    abortRetryFunction(inner);
    expect(await innerCall).toBe('aborted');
    // The outer decider now waits, having been told about the error.
    expect(await soon(again)).toBe('pending');
    abortRetryFunction(outer, 'silent');
  });

  it('works below @single(), which can also abort it', async () => {
    let calls = 0;
    class Api {
      @single()
      @retryable(never)
      async load() {
        calls++;
        throw new Error('offline');
      }
    }
    const api = new Api();
    const both = [outcome(api.load()), outcome(api.load())];
    await tick();
    abortRetries(api, { load: 'lastResponse' });
    expect(await Promise.all(both)).toEqual(['offline', 'offline']);
    const next = outcome(api.load());
    abortAllSingles(api);
    expect(await next).toBe('Aborted');
    expect(calls).toBe(2);
  });
});

describe('exponentialBackoffDecider', () => {
  const waits = async (
    options: Parameters<typeof exponentialBackoffDecider>[0],
  ) => {
    const timeouts: (number | undefined)[] = [];
    vi.spyOn(globalThis, 'setTimeout').mockImplementation(((
      callback: () => void,
      ms?: number,
    ) => {
      timeouts.push(ms);
      callback();
    }) as never);
    await outcome(withRetry(offline, exponentialBackoffDecider(options))());
    vi.restoreAllMocks();
    return timeouts;
  };

  it('doubles the wait up to a limit, for a number of attempts', async () => {
    const stopWhen = () => false;
    expect(
      await waits({ maxAttempts: 5, baseDelay: 100, maxDelay: 300, stopWhen }),
    ).toEqual([100, 200, 300, 300]);
    expect(await waits({ stopWhen })).toEqual([
      1000, 2000, 4000, 8000, 16000, 30000, 30000, 30000, 30000,
    ]);
  });

  it('adds jitter', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    expect(
      await waits({
        maxAttempts: 2,
        baseDelay: 100,
        jitter: 0.2,
        stopWhen: () => false,
      }),
    ).toEqual([110]);
  });

  it('stops when told to', async () => {
    expect(await waits({ stopWhen: async (ctx) => ctx.attempt === 1 })).toEqual(
      [1000],
    );
  });
});
