import {
  afterEach,
  beforeEach,
  describe,
  expect,
  expectTypeOf,
  it,
  vi,
} from 'vitest';

import {
  abortAllSingles,
  abortSingleFunction,
  abortSingles,
  cancelDebounce,
  cancelThrottle,
  clearAllMemoCaches,
  clearMemoCache,
  debounce,
  flushDebounce,
  flushThrottle,
  memo,
  memoize,
  single,
  type SingleMode,
  throttle,
  withSingle,
} from '.';
import {
  abortable,
  abortAllMethods,
  AbortedError,
  abortFunction,
  abortMethods,
  abortScope,
  withAbort,
} from './abort';
import {
  abortRetries,
  abortRetryFunction,
  RETRY_ABORT_EVENT,
  retryable,
  withRetry,
} from './retry';

const unhandled: unknown[] = [];
const onUnhandled = (reason: unknown) => unhandled.push(reason);
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const tick = () => wait(5);

afterEach(() => {
  vi.restoreAllMocks();
  process.off('unhandledRejection', onUnhandled);
  unhandled.length = 0;
});

describe('single', () => {
  it('shares one in-flight call per instance, then releases', async () => {
    let calls = 0;
    class Api {
      @single()
      async load() {
        calls++;
        await tick();
        return calls;
      }
    }
    const api = new Api();
    expect(await Promise.all([api.load(), api.load()])).toEqual([1, 1]);
    expect(await api.load()).toBe(2);
    await Promise.all([new Api().load(), new Api().load()]);
    expect(calls).toBe(4);
  });

  it('can share the lock across the whole class', async () => {
    let calls = 0;
    class Api {
      @single({ isolated: false })
      async load() {
        calls++;
        await tick();
      }
    }
    await Promise.all([new Api().load(), new Api().load()]);
    expect(calls).toBe(1);
  });

  it('shares by key when a keygen is given', async () => {
    const calls: string[] = [];
    class Api {
      @single({ keygen: ([id]) => id })
      async load(id: number) {
        calls.push(`method ${id}`);
        await tick();
        return id;
      }
    }
    const load = withSingle(
      async (id: number) => {
        calls.push(`function ${id}`);
        await tick();
        return id;
      },
      { keygen: ([id]) => id },
    );
    const api = new Api();
    expect(await Promise.all([api.load(1), api.load(2), api.load(1)])).toEqual([
      1, 2, 1,
    ]);
    expect(await Promise.all([load(1), load(2), load(1)])).toEqual([1, 2, 1]);
    expect(calls).toEqual(['method 1', 'method 2', 'function 1', 'function 2']);
  });

  it('releases after a rejection without an unhandled rejection', async () => {
    process.on('unhandledRejection', onUnhandled);
    let calls = 0;
    const load = withSingle(async () => {
      calls++;
      throw new Error('offline');
    });
    class Api {
      @single()
      async load() {
        throw new Error('offline');
      }
    }
    await expect(load()).rejects.toThrow('offline');
    await expect(load()).rejects.toThrow('offline');
    await expect(new Api().load()).rejects.toThrow('offline');
    await tick();
    expect(calls).toBe(2);
    expect(unhandled).toEqual([]);
  });

  it('always returns a promise, but does not share synchronous results', async () => {
    let calls = 0;
    class Calc {
      @single()
      one(): number | Promise<number> {
        return ++calls;
      }
    }
    const calc = new Calc();
    expect(await Promise.all([calc.one(), calc.one()])).toEqual([1, 2]);
    const fail = withSingle((): number => {
      throw new Error('sync');
    });
    await expect(fail()).rejects.toThrow('sync');
    await expect(fail()).rejects.toThrow('sync');
  });

  describe('mode', () => {
    const outcome = (promise: Promise<unknown>) =>
      promise.catch((error) => (error as Error).name);
    const setup = (mode: SingleMode) => {
      const runs: string[] = [];
      const search = withSingle(
        async (text: string) => {
          runs.push(text);
          await tick();
          return text;
        },
        { mode },
      );
      return { runs, search };
    };

    it("'lock' refuses calls while one is running", async () => {
      const { runs, search } = setup('lock');
      const calls = [outcome(search('a')), outcome(search('ab'))];
      expect(await Promise.all(calls)).toEqual(['a', 'LockedError']);
      expect(await search('abc')).toBe('abc');
      expect(runs).toEqual(['a', 'abc']);
    });

    // Not like switchMap: nothing is run again, so the arguments of the later call are ignored.
    it("'switch' hands the running call over to the latest caller", async () => {
      const { runs, search } = setup('switch');
      const calls = [outcome(search('a')), outcome(search('ab'))];
      expect(await Promise.all(calls)).toEqual(['AbortedError', 'a']);
      expect(runs).toEqual(['a']);
    });
  });

  it('compares keys with matchKeys', async () => {
    let calls = 0;
    const load = withSingle(
      async (user: { id: number }) => {
        calls++;
        await tick();
        return user.id;
      },
      { keygen: ([user]) => user, matchKeys: (a, b) => a.id === b.id },
    );
    expect(
      await Promise.all([load({ id: 1 }), load({ id: 1 }), load({ id: 2 })]),
    ).toEqual([1, 1, 2]);
    expect(calls).toBe(2);
  });

  describe('abort', () => {
    const outcome = (promise: Promise<unknown>) =>
      Promise.race([
        promise.catch((error) => (error as Error).name),
        tick()
          .then(tick)
          .then(() => 'pending'),
      ]);

    it('ends the call for everyone, down to the calls it made', async () => {
      const log: string[] = [];
      const child = withAbort(async () => {
        await abortScope().guard.delay(1);
        log.push('child');
      });
      let calls = 0;
      const load = withSingle(async () => {
        const { guard } = abortScope();
        if (++calls === 1) await guard(child());
        return 'ok';
      });
      const both = [outcome(load()), outcome(load())];
      abortSingleFunction(load);
      // The next call starts over at once.
      const next = load();
      expect(await Promise.all(both)).toEqual(['AbortedError', 'AbortedError']);
      expect(await next).toBe('ok');
      await tick();
      expect(log).toEqual([]);
    });

    it('settles as `abortKind` says, unless told otherwise', async () => {
      const load = withSingle(tick, { abortKind: 'silent' });
      const silent = load();
      abortSingleFunction(load);
      expect(await outcome(silent)).toBe('pending');
      const thrown = load();
      abortSingleFunction(load, 'throw');
      expect(await outcome(thrown)).toBe('AbortedError');
    });

    it('only leaves the caller out whose parent was aborted', async () => {
      const load = withSingle(async () => {
        await abortScope().guard.delay(1);
        return 'ok';
      });
      const page = withAbort(() => load());
      const calls = [outcome(page()), outcome(load())];
      abortFunction(page);
      expect(await Promise.all(calls)).toEqual(['AbortedError', 'ok']);
    });

    it('works for methods, one or all, and for a whole class', async () => {
      class Api {
        @single()
        async load() {
          await tick();
        }
        @single()
        async save() {
          await tick();
        }
        @single({ isolated: false })
        async shared() {
          await tick();
        }
      }
      const api = new Api();
      const calls = [api.load(), api.save(), api.shared()].map(outcome);
      abortSingles(api, { load: true });
      abortAllSingles(api);
      expect(await Promise.all(calls)).toEqual([
        'AbortedError',
        'AbortedError',
        undefined,
      ]);
      const shared = outcome(api.shared());
      abortSingles(Api, { shared: true });
      expect(await shared).toBe('AbortedError');
    });
  });

  // The lock is per method, as for connect() or refreshToken(). Use `keygen` to tell calls apart.
  it('ignores the arguments unless there is a keygen', async () => {
    const load = withSingle(async (id: number) => {
      await tick();
      return id;
    });
    class Api {
      @single()
      async load(id: number) {
        await tick();
        return id;
      }
    }
    const api = new Api();
    expect(await Promise.all([load(1), load(2)])).toEqual([1, 1]);
    expect(await Promise.all([api.load(1), api.load(2)])).toEqual([1, 1]);
  });
});

describe('memo', () => {
  it('caches per instance and clears by argument or entirely', () => {
    const calls: number[] = [];
    class Calc {
      @memo()
      square(n: number) {
        calls.push(n);
        return n * n;
      }
    }
    const calc = new Calc();
    clearMemoCache(calc, 'square');
    calc.square(2);
    calc.square(2);
    new Calc().square(2);
    expect(calls).toEqual([2, 2]);
    calc.square(3);
    clearMemoCache(calc, 'square', [2]);
    calc.square(2);
    calc.square(3);
    expect(calls).toEqual([2, 2, 3, 2]);
    clearAllMemoCaches(calc);
    calc.square(3);
    expect(calls).toEqual([2, 2, 3, 2, 3]);
  });

  it('clears a class-wide cache even when the instance has its own caches', () => {
    let calls = 0;
    class Calc {
      @memo()
      own(n: number) {
        return n;
      }
      @memo({ isolated: false })
      shared(n: number) {
        calls++;
        return n;
      }
    }
    const calc = new Calc();
    calc.own(1);
    calc.shared(1);
    clearMemoCache(calc, 'shared');
    calc.shared(1);
    expect(calls).toBe(2);
  });

  it('supports matchKeys for composite keys', () => {
    let calls = 0;
    const sum = memoize(
      (a: number, b: number) => {
        calls++;
        return a + b;
      },
      {
        keygen: (args) => args,
        matchKeys: (x, y) => x[0] === y[0] && x[1] === y[1],
      },
    );
    sum(1, 2);
    sum(1, 2);
    expect(calls).toBe(1);
    clearMemoCache(sum, [1, 2]);
    expect(sum(1, 2)).toBe(3);
    clearMemoCache(sum);
    sum(1, 2);
    expect(calls).toBe(3);
    clearMemoCache(() => 1);
  });

  it('does not cache a rejected promise, nor evict a newer entry', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    let fail!: (e: Error) => void;
    let calls = 0;
    const load = memoize((_id: number) => {
      calls++;
      return calls === 1
        ? new Promise<string>((_, reject) => {
            fail = reject;
          })
        : Promise.resolve('ok');
    });
    const first = load(1);
    clearMemoCache(load);
    const second = load(1);
    fail(new Error('offline'));
    await expect(first).rejects.toThrow('offline');
    await tick();
    expect(await load(1)).toBe('ok');
    expect(load(1)).toBe(second);
    expect(calls).toBe(2);
    expect(error).toHaveBeenCalledTimes(1);
  });

  it('retries after a rejection', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    let calls = 0;
    const load = memoize(async (_id: number) => {
      if (++calls === 1) throw new Error('offline');
      return 'ok';
    });
    await expect(load(1)).rejects.toThrow('offline');
    await tick();
    expect(await load(1)).toBe('ok');
  });

  it('looks at the first argument only unless there is a keygen', () => {
    const add = memoize((a: number, b: number) => a + b);
    expect([add(1, 2), add(1, 5)]).toEqual([3, 3]);
  });

  // memo() handles the rejection, so the runtime no longer reports it. This line is the only trace.
  it('logs a failure that nobody else handles', async () => {
    process.on('unhandledRejection', onUnhandled);
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const reason = new Error('offline');
    void memoize(() => Promise.reject(reason))();
    await tick();
    expect(error).toHaveBeenCalledExactlyOnceWith(reason);
    expect(unhandled).toEqual([]);
  });

  // A subclass can override what the method relies on, so the results of its parent may be wrong.
  it('does not share a class-wide cache with a subclass, whichever is used first', () => {
    for (const parentFirst of [true, false]) {
      let calls = 0;
      class Parent {
        @memo({ isolated: false })
        load(_id: number) {
          return ++calls;
        }
      }
      class Child extends Parent {}
      const [first, second] = parentFirst ? [Parent, Child] : [Child, Parent];
      new first().load(1);
      new second().load(1);
      new first().load(1);
      expect(calls).toBe(2);
    }
  });
});

describe('wrappers and decorators', () => {
  it('keeps `this` when a wrapped function is used as a method', async () => {
    const user = {
      name: 'dean',
      hi: memoize(function (this: { name: string }, _n: number) {
        return this?.name;
      }),
      hey: withSingle(function (this: { name: string }) {
        return this?.name;
      }),
    };
    expect(user.hi(1)).toBe('dean');
    expect(await user.hey()).toBe('dean');
  });

  // The arguments are those TypeScript passes when a decorator is put in each place.
  it.each([
    ['a getter', [{}, 'load', { get: () => 1 }], '"load" is not a method'],
    ['a field', [{}, 'load', undefined], '"load" is not a method'],
    ['a class', [class {}], 'A class is not a method'],
    [
      'a method, without experimentalDecorators',
      [() => {}, { kind: 'method', name: 'load' }],
      'Enable "experimentalDecorators"',
    ],
  ])('explains what is wrong when used on %s', (_place, args, message) => {
    const decorator = single() as (...args: unknown[]) => unknown;
    expect(() => decorator(...args)).toThrow(`[decorate-kit] `);
    expect(() => decorator(...args)).toThrow(message);
  });
});

describe('decorators without parentheses', () => {
  it('work the same when there is nothing to set', async () => {
    const runs = { single: 0, memo: 0, static: 0 };
    class Api {
      @abortable
      async load(id: number) {
        await abortScope().guard.delay(1000);
        return id;
      }
      @single
      async save() {
        runs.single++;
        await tick();
      }
      @memo
      double(n: number) {
        runs.memo++;
        return n * 2;
      }
      @memo
      static triple(n: number) {
        runs.static++;
        return n * 3;
      }
    }
    const api = new Api();
    expectTypeOf<Api['load']>().toEqualTypeOf<
      (id: number) => Promise<number>
    >();
    const load = api.load(1);
    abortAllMethods(api);
    await expect(load).rejects.toThrow(AbortedError);
    await Promise.all([api.save(), api.save()]);
    expect([api.double(2), api.double(2)]).toEqual([4, 4]);
    expect([Api.triple(2), Api.triple(2)]).toEqual([6, 6]);
    expect(runs).toEqual({ single: 1, memo: 1, static: 1 });
  });

  it('can be stacked with others', async () => {
    let finished = false;
    class Api {
      @retryable(() => false)
      @abortable
      async load() {
        await abortScope().guard.delay(5);
        finished = true;
      }
    }
    const api = new Api();
    const load = api.load();
    abortAllMethods(api);
    await expect(load).rejects.toThrow(AbortedError);
    await new Promise((r) => setTimeout(r, 20));
    expect(finished).toBe(false);
  });

  // The arguments are those the runtime passes when a decorator is put in each place.
  it.each([
    ['a field', [{}, 'load', undefined], '"load" is not a method'],
    ['a class', [class {}], 'A class is not a method'],
    [
      'a method, without experimentalDecorators',
      [() => {}, { kind: 'method', name: 'load' }],
      'Enable "experimentalDecorators"',
    ],
  ])('explain what is wrong when used on %s', (_place, args, message) => {
    for (const decorator of [abortable, memo, single] as unknown as ((
      ...args: unknown[]
    ) => unknown)[])
      expect(() => decorator(...args)).toThrow(message);
  });

  it.each([
    ['retryable', retryable],
    ['debounce', debounce],
    ['throttle', throttle],
  ])('throw when an argument is required: %s', (name, decorator) => {
    const use = decorator as unknown as (...args: unknown[]) => unknown;
    const method = { value: () => {} };
    expect(() => use({}, 'load', method)).toThrow(`@${name} needs a `);
    // A static method: the first argument is the class, which is a function as well.
    expect(() => use(class {}, 'load', method)).toThrow(`@${name} needs a `);
    expect(() => use()).toThrow(`@${name} needs a `);
  });
});

describe('functions that take a method name', () => {
  class Api {
    value = 1;
    load() {}
    @abortable()
    private async hidden() {
      await abortScope().guard.delay(1000);
    }
    run() {
      return this.hidden();
    }
    stop() {
      abortMethods(this, { hidden: true });
    }
  }
  const tools: [string, (host: any, name: string) => unknown][] = [
    ['abort', (host, name) => abortMethods(host, { [name]: true })],
    ['retry', (host, name) => abortRetries(host, { [name]: true })],
    ['single', (host, name) => abortSingles(host, { [name]: true })],
    ['memo', clearMemoCache],
    ['debounce', cancelDebounce],
    ['debounce', flushDebounce],
    ['throttle', cancelThrottle],
    ['throttle', flushThrottle],
  ];

  it.each(tools)('throw when it is misspelled: %s, %o', async (tool, fn) => {
    // `async`, because the flush functions reject instead.
    const call = async (name: string) => fn(new Api(), name);
    await expect(call('laod')).rejects.toThrow(
      `[${tool}] "laod" is not a method.`,
    );
    await expect(call('value')).rejects.toThrow('"value" is not a method.');
    // Not running at the moment, which is fine.
    await expect(call('load')).resolves.toBeUndefined();
  });

  it('accept private methods, and a class instead of an instance', async () => {
    const api = new Api();
    const call = api.run().catch((error: Error) => error.name);
    api.stop();
    expect(await call).toBe('AbortedError');
    expect(() => abortSingles(Api, { load: true })).not.toThrow();
    expect(() => abortSingles(Api, { laod: true })).toThrow(
      '"laod" is not a method.',
    );
  });
});

describe('abortRetries() and abortSingles()', () => {
  class Api {
    @retryable(() => false)
    async load() {
      await tick();
      return 'load';
    }
    @retryable(() => false, { abortKind: 'silent' })
    async quiet() {
      await tick();
      return 'quiet';
    }
    @single()
    async submit() {
      await tick();
      return 'submit';
    }
    @single({ abortKind: 'silent' })
    private async hidden() {
      await tick();
      return 'hidden';
    }
    start() {
      return [this.load(), this.quiet(), this.submit(), this.hidden()].map(
        (call) =>
          Promise.race([
            call.catch((error: unknown) =>
              error === RETRY_ABORT_EVENT ? 'retry' : (error as Error).name,
            ),
            wait(40).then(() => 'silent'),
          ]),
      );
    }
    stop() {
      abortRetries(this, { load: true, quiet: true });
      abortSingles(this, { submit: true, hidden: true });
    }
  }

  it('abort several methods, each in its own way', async () => {
    const api = new Api();
    const first = api.start();
    api.stop();
    expect(await Promise.all(first)).toEqual([
      'retry',
      'silent',
      'AbortedError',
      'silent',
    ]);

    const second = api.start();
    abortRetries(api, { load: 'silent', quiet: undefined });
    abortSingles(api, { submit: undefined, hidden: 'throw' });
    expect(await Promise.all(second)).toEqual([
      'silent',
      'quiet',
      'submit',
      'AbortedError',
    ]);
  });

  it('check the kinds', () => {
    const wrongKinds = (api: Api) => {
      abortRetries(api, { load: 'lastResponse' });
      // @ts-expect-error a kind of abortMethods()
      abortRetries(api, { load: 'throw' });
      // @ts-expect-error a kind of abortRetries()
      abortSingles(api, { submit: 'lastResponse' });
    };
    expect(wrongKinds).toBeTypeOf('function');
  });
});

describe('an aborted call nobody waits for', () => {
  beforeEach(() => {
    process.on('unhandledRejection', onUnhandled);
  });
  const never = () => new Promise<never>(() => {});

  it.each<[string, () => void]>([
    [
      'a retry',
      () => {
        const load = withRetry(never, () => false);
        void load();
        abortRetryFunction(load);
      },
    ],
    [
      'a retry that has no last response',
      () => {
        const load = withRetry(never, () => false);
        void load();
        abortRetryFunction(load, 'lastResponse');
      },
    ],
    [
      'a retry that aborts itself',
      () => {
        void withRetry(
          () => abortScope().abortSelf(),
          () => false,
        )();
      },
    ],
    [
      'everyone who waits for a single',
      () => {
        const load = withSingle(never);
        void load();
        void load();
        abortSingleFunction(load);
      },
    ],
    [
      'a call replaced by a newer one',
      () => {
        const load = withSingle(never, { mode: 'switch' });
        void load();
        void load();
      },
    ],
    [
      'a single that aborts itself',
      () => {
        const load = withSingle(async () => {
          const { abortSelf } = abortScope();
          await tick();
          abortSelf();
        });
        void load();
        void load();
      },
    ],
    [
      'a single that aborts itself before it has a promise',
      () => {
        void withSingle(() => abortScope().abortSelf())();
      },
    ],
  ])('is not reported as unhandled: %s', async (_, run) => {
    run();
    await wait(30);
    expect(unhandled).toEqual([]);
  });

  it('still tells the ones who do wait', async () => {
    const retried = withRetry(never, () => false);
    const shared = withSingle(never);
    const calls = [retried(), shared(), shared()];
    abortRetryFunction(retried);
    abortSingleFunction(shared);
    const results = await Promise.allSettled(calls);
    expect(results).toMatchObject([
      { status: 'rejected', reason: RETRY_ABORT_EVENT },
      { status: 'rejected', reason: { name: 'AbortedError' } },
      { status: 'rejected', reason: { name: 'AbortedError' } },
    ]);
  });

  const failure = new Error('offline');
  const fail = () => Promise.reject(failure);
  it.each<[string, () => void]>([
    ['a retry that gives up', () => void withRetry(fail, () => false)()],
    [
      'the last error an aborted retry is asked for',
      () => {
        const load = withRetry(fail, never);
        void load();
        setTimeout(() => {
          abortRetryFunction(load, 'lastResponse');
        }, 5);
      },
    ],
    ['a single that fails', () => void withSingle(fail)()],
    [
      'a single that fails after it has aborted itself',
      () => {
        void withSingle(async () => {
          try {
            abortScope().abortSelf();
          } catch {
            throw failure;
          }
        })();
      },
    ],
  ])('does not hide the error of %s', async (_, run) => {
    run();
    await wait(30);
    expect(unhandled).toEqual([failure]);
  });

  it('does not hide the one of a single whose child alone was aborted', async () => {
    const child = withAbort(() => abortScope().guard.delay(1000));
    void withSingle(() => abortScope().guard(child()))();
    abortFunction(child);
    await wait(30);
    expect(unhandled).toMatchObject([{ name: 'AbortedError' }]);
  });
});
