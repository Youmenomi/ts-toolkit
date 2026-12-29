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
  single,
  withResolve,
  withSingle,
} from '..';
import {
  abortAllRetries,
  abortRetryFunction,
  retryable,
  withRetry,
} from '../retry';
import {
  abortable,
  abortAllMethods,
  AbortedError,
  abortFunction,
  abortMethods,
  type AbortScope,
  abortScope,
  onAbortEvent,
  withAbort,
} from '.';
import { AbortNode } from './node';

const wait = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });
/** An abortable that only waits. */
const sleep = (ms: number) => abortScope().guard.delay(ms);
const outcome = (promise: Promise<unknown>) =>
  promise.then(
    () => 'done',
    (error) => (error as Error).name ?? String(error),
  );
/** 'pending' if the promise does not settle soon. */
const soon = (promise: Promise<unknown>) =>
  Promise.race([outcome(promise), wait(15).then(() => 'pending')]);

let warnings: string[] = [];
beforeEach(() => {
  warnings = [];
  vi.spyOn(console, 'warn').mockImplementation((message: string) => {
    warnings.push(/\] ([\w-]+):/.exec(message)?.[1] ?? message);
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('withAbort', () => {
  it('passes results, errors, arguments and `this` through', async () => {
    const add = withAbort(async function (this: { base: number }, n: number) {
      return this.base + n;
    });
    expect(await add.call({ base: 1 }, 2)).toBe(3);
    expect(await withAbort(() => 1)()).toBe(1);
    const failing = withAbort((): Promise<number> => {
      throw new Error('sync');
    });
    await expect(failing()).rejects.toThrow('sync');
    await expect(
      withAbort(() => Promise.reject(new Error('async')))(),
    ).rejects.toThrow('async');
  });

  it('aborts every running call, and works again afterwards', async () => {
    const load = withAbort(async (n: number) => {
      const { guard } = abortScope();
      await guard.delay(10);
      return n;
    });
    const calls = [outcome(load(1)), outcome(load(2))];
    abortFunction(load);
    expect(await Promise.all(calls)).toEqual(['AbortedError', 'AbortedError']);
    expect(await load(3)).toBe(3);
    abortFunction(load);
    abortFunction(() => {});
  });

  // In safe-flow, one such failure made cancelAll() stop working.
  it('can still be aborted after a call that threw synchronously', async () => {
    let fail = true;
    const load = withAbort((): Promise<void> => {
      if (fail) throw new Error('sync');
      return abortScope().guard.delay(10);
    });
    expect(await outcome(load())).toBe('Error');
    fail = false;
    const call = outcome(load());
    abortFunction(load);
    expect(await call).toBe('AbortedError');
  });

  it('stops the body at a wrapped promise, not at a plain one', async () => {
    const log: string[] = [];
    const wrapped = withAbort(async () => {
      const { guard } = abortScope();
      await guard.delay(5);
      log.push('wrapped');
    });
    const plain = withAbort(async () => {
      await wait(5);
      log.push('plain');
    });
    const calls = [outcome(wrapped()), outcome(plain())];
    abortFunction(wrapped);
    abortFunction(plain);
    expect(await Promise.all(calls)).toEqual(['AbortedError', 'AbortedError']);
    await wait(10);
    expect(log).toEqual(['plain']);
  });

  it('stops at a wrapped promise that follows a plain one', async () => {
    const steps: string[] = [];
    const fn = withAbort(async () => {
      const { guard } = abortScope();
      await wait(5);
      steps.push('plain');
      await guard.delay(20);
      steps.push('wrapped');
    });
    const call = outcome(fn());
    await wait(15);
    abortFunction(fn);
    expect(await call).toBe('AbortedError');
    await wait(30);
    expect(steps).toEqual(['plain']);
  });

  it('can be aborted by the signal of another controller', async () => {
    const controller = new AbortController();
    let continued = false;
    const fn = withAbort(async () => {
      const { guard } = abortScope();
      await guard.delay(20);
      continued = true;
    });
    controller.signal.addEventListener('abort', () => abortFunction(fn), {
      once: true,
    });
    const call = outcome(fn());
    controller.abort();
    expect(await call).toBe('AbortedError');
    await wait(30);
    expect(continued).toBe(false);
  });

  it('settles as `abortKind` says, unless told otherwise', async () => {
    const run = withAbort(() => sleep(1000), { abortKind: 'silent' });
    const silent = run();
    abortFunction(run);
    expect(await soon(silent)).toBe('pending');
    const thrown = run();
    abortFunction(run, 'throw');
    expect(await soon(thrown)).toBe('AbortedError');
  });

  it('hides the error an abort causes in a native API', async () => {
    const load = withAbort(
      () =>
        new Promise((_, reject) => {
          abortScope().signal.addEventListener('abort', () => {
            reject(new DOMException('', 'AbortError'));
          });
        }),
    );
    const call = outcome(load());
    abortFunction(load);
    expect(await call).toBe('AbortedError');
  });
});

describe('abortable', () => {
  class Page {
    @abortable()
    async load() {
      await sleep(20);
    }
    @abortable()
    async save() {
      await sleep(20);
    }
  }

  it('aborts one method, or all, of one instance', async () => {
    const [page, other] = [new Page(), new Page()];
    const calls = [page.load(), page.save(), other.load()].map(outcome);
    abortMethods(page, { load: true });
    abortMethods(page, { load: true });
    expect(await calls[0]).toBe('AbortedError');
    abortAllMethods(page);
    expect(await Promise.all(calls)).toEqual([
      'AbortedError',
      'AbortedError',
      'done',
    ]);
    abortMethods(new Page(), { load: true });
    abortAllMethods(new Page());
  });

  it('aborts several methods, each in its own way', async () => {
    const symbol = Symbol('symbol');
    class Player {
      @abortable({ abortKind: 'silent' })
      async quiet() {
        await sleep(20);
      }
      @abortable()
      async loud() {
        await sleep(20);
      }
      @abortable()
      async other() {
        await sleep(20);
      }
      @abortable()
      async [symbol]() {
        await sleep(20);
      }
    }
    const settle = (calls: Promise<void>[]) =>
      Promise.all(
        calls.map((call) =>
          Promise.race([outcome(call), wait(40).then(() => 'silent')]),
        ),
      );
    const player = new Player();
    const start = () => [
      player.quiet(),
      player.loud(),
      player.other(),
      player[symbol](),
    ];

    // `true` keeps what the decorator says, and undefined leaves the method alone.
    const first = settle(start());
    abortMethods(player, {
      quiet: true,
      loud: true,
      other: undefined,
      [symbol]: true,
    });
    expect(await first).toEqual([
      'silent',
      'AbortedError',
      'done',
      'AbortedError',
    ]);

    const second = settle(start());
    abortMethods(player, { quiet: 'throw', loud: 'silent' });
    expect(await second).toEqual(['AbortedError', 'silent', 'done', 'done']);

    // Without a kind, abortAllMethods() also keeps what each decorator says.
    const third = settle(start());
    abortAllMethods(player);
    expect(await third).toEqual([
      'silent',
      'AbortedError',
      'AbortedError',
      'AbortedError',
    ]);

    const fourth = settle(start());
    abortAllMethods(player, 'silent');
    expect(await fourth).toEqual(['silent', 'silent', 'silent', 'silent']);

    const fifth = settle(start());
    abortAllMethods(player, 'throw');
    expect(await fifth).toEqual(Array(4).fill('AbortedError'));
  });

  it('aborts nothing when one of the names is wrong', async () => {
    const page = new Page();
    const call = outcome(page.load());
    expect(() => abortMethods(page, { load: true, laod: true })).toThrow(
      '[abort] "laod" is not a method.',
    );
    expect(await call).toBe('done');
  });

  it('takes an object, whose kinds are checked', () => {
    const page = new Page();
    // @ts-expect-error the names go into an object
    expect(() => abortMethods(page, 'load')).toThrow(TypeError);
    const wrongKinds = () => {
      // @ts-expect-error not a kind
      abortMethods(page, { load: 'nope' });
      // @ts-expect-error not a kind either, for a name that may be private
      abortMethods(page, { hidden: 'nope' });
    };
    expect(wrongKinds).toBeTypeOf('function');
  });
});

describe('an aborted call nobody waits for', () => {
  let unhandled: string[] = [];
  const onUnhandled = (reason: unknown) => {
    unhandled.push((reason as Error).name);
  };
  beforeEach(() => {
    unhandled = [];
    process.on('unhandledRejection', onUnhandled);
  });
  afterEach(() => {
    process.off('unhandledRejection', onUnhandled);
  });

  class Player {
    @abortable()
    async play() {
      await sleep(1000);
    }
  }

  it.each<[string, () => void]>([
    [
      'a function',
      () => {
        const load = withAbort(() => sleep(1000));
        void load();
        abortFunction(load);
      },
    ],
    [
      'a method',
      () => {
        const player = new Player();
        void player.play();
        abortMethods(player, { play: true });
      },
    ],
    [
      'a call aborted together with its child',
      () => {
        const child = withAbort(() => sleep(1000));
        const parent = withAbort(() => abortScope().guard(child()));
        void parent();
        abortFunction(parent);
      },
    ],
    [
      'a call that aborts itself',
      () => {
        void withAbort(async () => {
          abortScope().abortSelf();
        })();
      },
    ],
    [
      'a call that aborts itself before it has a promise',
      () => {
        void withAbort(() => abortScope().abortSelf())();
      },
    ],
  ])('is not reported as unhandled: %s', async (_, run) => {
    run();
    await wait(15);
    expect(unhandled).toEqual([]);
  });

  it('still tells the ones who do wait', async () => {
    const early = withAbort(() => abortScope().abortSelf());
    expect(await outcome(early())).toBe('AbortedError');

    const player = new Player();
    const steps: string[] = [];
    const caller = async () => {
      try {
        await player.play();
        steps.push('after');
      } catch (error) {
        steps.push((error as Error).name);
      } finally {
        steps.push('finally');
      }
    };
    const call = caller();
    abortMethods(player, { play: true });
    await call;
    expect(steps).toEqual(['AbortedError', 'finally']);
  });

  it.each<[string, () => void, string]>([
    [
      'its own errors',
      () => {
        void withAbort(() => Promise.reject(new TypeError()))();
      },
      'TypeError',
    ],
    [
      'a plain function that waits for an aborted call',
      () => {
        const player = new Player();
        void (async () => {
          await player.play();
        })();
        abortMethods(player, { play: true });
      },
      'AbortedError',
    ],
    [
      'an abortable that fails because only its child was aborted',
      () => {
        const child = withAbort(() => sleep(1000));
        void withAbort(() => abortScope().guard(child()))();
        abortFunction(child);
      },
      'AbortedError',
    ],
  ])('does not hide %s', async (_, run, name) => {
    run();
    await wait(15);
    expect(unhandled).toEqual([name]);
  });
});

describe('children', () => {
  const kinds = {
    abortable: (body: () => Promise<void>) => withAbort(body),
    retry: (body: () => Promise<void>) => withRetry(body, () => false),
    single: (body: () => Promise<void>) => withSingle(body),
  };
  const names = Object.keys(kinds) as (keyof typeof kinds)[];

  it.each(
    names.flatMap((first) => names.map((next) => [first, next] as const)),
  )('are aborted one after another: %s, then %s', async (first, next) => {
    const log: string[] = [];
    const child = (name: string) => async () => {
      const { guard } = abortScope();
      await guard.delay(5);
      log.push(name);
    };
    const one = kinds[first](child('one'));
    const two = kinds[next](child('two'));
    const parent = withAbort(async () => {
      const { guard } = abortScope();
      await guard(one());
      await guard(two());
      log.push('parent');
    });
    const call = outcome(parent());
    await vi.waitUntil(() => log.length === 1, { interval: 1 });
    abortFunction(parent);
    expect(await call).toBe('AbortedError');
    await wait(10);
    // A shared call goes on: others may be waiting for it.
    expect(log).toEqual(next === 'single' ? ['one', 'two'] : ['one']);
    expect(warnings).toEqual([]);
  });

  it('are aborted across all tools, down to the request', async () => {
    let signal: AbortSignal | null | undefined;
    vi.stubGlobal('fetch', (_url: string, init?: RequestInit) => {
      signal = init?.signal;
      return new Promise(() => {});
    });
    class Api {
      @abortable()
      async open() {
        const { guard } = abortScope();
        await guard(this.load());
      }
      @retryable(() => false)
      async load() {
        await abortScope().guard.fetch('/api');
      }
    }
    const api = new Api();
    const call = outcome(api.open());
    abortMethods(api, { open: true });
    expect(await call).toBe('AbortedError');
    expect(signal?.aborted).toBe(true);
  });

  it('stay linked after a native API that got the current signal', async () => {
    const signals: AbortSignal[] = [];
    const nativeApi = (signal: AbortSignal) => {
      signals.push(signal);
      return wait(5);
    };
    let childFinished = false;
    const child = withAbort(async () => {
      await abortScope().guard.delay(30);
      childFinished = true;
    });
    const parent = withAbort(async () => {
      const { guard, signal } = abortScope();
      await guard(nativeApi(signal));
      await guard(child());
    });
    const call = outcome(parent());
    await wait(15);
    abortFunction(parent);
    expect(await call).toBe('AbortedError');
    await wait(40);
    expect(childFinished).toBe(false);
    expect(signals[0].aborted).toBe(true);
    expect(warnings).toEqual([]);
  });

  it('do not abort their parent', async () => {
    const child = withAbort(() => sleep(1000));
    const next = withAbort(() => sleep(5));
    const parent = withAbort(async () => {
      const { guard } = abortScope();
      const result = await outcome(guard(child()));
      await guard(next());
      return result;
    });
    const call = parent();
    abortFunction(child);
    expect(await call).toBe('AbortedError');
    expect(warnings).toEqual([]);
  });

  it('started side by side are aborted together', async () => {
    const child = withAbort(() => sleep(1000));
    const children: Promise<string>[] = [];
    const parent = withAbort(async () => {
      const { guard } = abortScope();
      const calls = [child(), child()];
      children.push(...calls.map(outcome));
      await Promise.all(calls.map((call) => guard(call)));
    });
    const call = outcome(parent());
    const other = outcome(child());
    abortFunction(parent);
    expect(await call).toBe('AbortedError');
    expect(await Promise.all(children)).toEqual([
      'AbortedError',
      'AbortedError',
    ]);
    expect(await soon(other)).toBe('pending');
    abortFunction(child);
  });

  it('are aborted at any depth, whatever each level did before', async () => {
    let ticks = 0;
    const poll = withAbort(async () => {
      const { guard } = abortScope();
      for (;;) {
        ticks++;
        await guard.delay(1);
      }
    });
    const inside = (next: () => Promise<void>) =>
      withAbort(async () => {
        const { guard } = abortScope();
        await wait(1);
        await Promise.reject(new Error('ignored')).catch(() => {});
        await Promise.all([wait(1), Promise.resolve()]);
        await guard(next());
      });
    const top = inside(inside(inside(poll)));
    const call = outcome(top());
    await vi.waitUntil(() => ticks > 2, { interval: 1 });
    abortFunction(top);
    const ticksBefore = ticks;
    expect(await call).toBe('AbortedError');
    await wait(15);
    expect(ticks).toBe(ticksBefore);
    expect(warnings).toEqual([]);
  });

  it('are linked by a second decorator, without guard()', async () => {
    const signals: AbortSignal[] = [];
    const never = (): Promise<void> => {
      signals.push(abortScope().signal);
      return new Promise(() => {});
    };
    const outers = [
      withAbort(withRetry(never, () => false)),
      withRetry(withAbort(never), () => false),
    ];
    const shared = withSingle(withAbort(never));
    const calls = [...outers.map((run) => run()), shared()].map(outcome);
    abortFunction(outers[0]);
    abortRetryFunction(outers[1]);
    abortSingleFunction(shared);
    await Promise.all(calls);
    expect(signals.map((signal) => signal.aborted)).toEqual([true, true, true]);
  });

  // The README tells to return the original promise from custom decorators.
  it.each([
    ['the original promise', 'AbortedError'],
    ['a promise of its own', 'pending'],
  ])('are recognised below a wrapper that returns %s', async (kind, result) => {
    const child = withAbort(() => sleep(1000));
    let original!: Promise<void>;
    const wrapped = withResolve(child, ({ original: call }) => {
      original = call();
      return kind === 'the original promise'
        ? original
        : (async () => original)();
    });
    const parent = withAbort(() => outcome(abortScope().guard(wrapped())));
    const call = outcome(parent());
    abortFunction(parent);
    expect(await call).toBe('AbortedError');
    expect(await soon(original)).toBe(result);
    abortFunction(child);
  });

  it('are aborted from the start when the parent already is', async () => {
    const child = withAbort(() => sleep(1000));
    let result: unknown;
    const parent = withAbort(async () => {
      const { guard } = abortScope();
      abortFunction(parent);
      const call = child();
      await guard(call).catch(() => {});
      result = await soon(call);
    }) as () => Promise<void>;
    await expect(parent()).rejects.toThrow(AbortedError);
    await vi.waitUntil(() => result, { interval: 1 });
    expect(result).toBe('AbortedError');
  });

  it('go on while another call is guarding them', async () => {
    const child = withAbort(() => sleep(1000));
    const shared = child();
    const make = () => withAbort(() => outcome(abortScope().guard(shared)));
    const [a, b] = [make(), make()];
    const calls = [a(), b()].map(outcome);
    abortFunction(a);
    expect(await soon(shared)).toBe('pending');
    abortFunction(b);
    expect(await soon(shared)).toBe('AbortedError');
    await Promise.all(calls);
  });

  it.each(names)('are let go once they are done: %s', async (kind) => {
    const child = kinds[kind](async () => {});
    const parent = withAbort(async () => {
      const { guard } = abortScope();
      await guard(child());
      const early = child();
      await early;
      await guard(early);
    });
    await parent();
    expect(warnings).toEqual([]);
  });

  it('are not kept alive by a scope whose call has ended', async () => {
    const child = withAbort(() => sleep(1000));
    let ended!: ReturnType<typeof abortScope>;
    await withAbort(async () => {
      ended = abortScope();
    })();
    const shared = child();
    void outcome(ended.guard(shared));
    const page = withAbort(() => abortScope().guard(shared));
    const call = outcome(page());
    abortFunction(page);
    expect(await call).toBe('AbortedError');
    expect(await soon(shared)).toBe('AbortedError');
  });

  // The first one no longer waits for the child, so it must not keep it alive.
  it('do not count a call that has ended as waiting for them', async () => {
    const child = withAbort(() => sleep(1000));
    const shared = child();
    const careless = withAbort(async () => {
      void outcome(abortScope().guard(shared));
    });
    const page = withAbort(() => abortScope().guard(shared));
    const call = outcome(page());
    await careless();
    expect(warnings).toEqual(['lost-control']);
    abortFunction(page);
    expect(await call).toBe('AbortedError');
    expect(await soon(shared)).toBe('AbortedError');
  });
});

describe('guard.all(), guard.allSettled() and guard.race()', () => {
  const combinators = ['all', 'allSettled', 'race'] as const;
  /** The one of `method`, with a type that fits all of them. */
  const pick = (
    guard: AbortScope['guard'],
    method: (typeof combinators)[number],
  ) => guard[method] as (values: Iterable<unknown>) => Promise<unknown>;
  /** Counts how many calls have run to the end. */
  const counted = () => {
    const state = { finished: 0 };
    const task = withAbort(async (ms: number) => {
      await sleep(ms);
      state.finished++;
      return ms;
    });
    return { state, task };
  };

  it('return what the native ones do', async () => {
    const { task } = counted();
    const failing = withAbort(() => Promise.reject(new Error('failed')));
    const page = withAbort(async () => {
      const { guard } = abortScope();
      const [first, second, plain] = await guard.all([
        task(5),
        Promise.resolve('text'),
        true,
      ]);
      expectTypeOf(first).toEqualTypeOf<number>();
      expectTypeOf(second).toEqualTypeOf<string>();
      expectTypeOf(plain).toEqualTypeOf<boolean>();
      return {
        all: [first, second, plain],
        fromIterable: await guard.all(new Set([task(1), task(2)])),
        empty: await guard.all([]),
        allSettled: await guard.allSettled([task(1), failing()]),
        race: await guard.race([task(1), new Promise(() => {})]),
        failedRace: await outcome(guard.race([failing(), task(1)])),
        failure: await outcome(guard.all([failing()])),
      };
    });
    expect(await page()).toEqual({
      all: [5, 'text', true],
      fromIterable: [1, 2],
      empty: [],
      allSettled: [
        { status: 'fulfilled', value: 1 },
        { status: 'rejected', reason: new Error('failed') },
      ],
      race: 1,
      failedRace: 'Error',
      failure: 'Error',
    });
    // From the race that failed.
    expect(warnings).toEqual(['lost-control']);
  });

  it.each(combinators)(
    '%s: aborts every call, and goes no further',
    async (method) => {
      const { state, task } = counted();
      let wentOn = false;
      const page = withAbort(async () => {
        const { guard } = abortScope();
        await pick(guard, method)([task(10), task(10), wait(10)]);
        wentOn = true;
      });
      const call = outcome(page());
      abortFunction(page);
      expect(await call).toBe('AbortedError');
      await wait(25);
      expect(state.finished).toBe(0);
      expect(wentOn).toBe(false);
      expect(warnings).toEqual([]);
    },
  );

  it.each(combinators)(
    '%s: aborts calls that start after the abort',
    async (method) => {
      const { state, task } = counted();
      const page = withAbort(async () => {
        const { guard } = abortScope();
        try {
          await guard.delay(10);
        } finally {
          await pick(guard, method)([task(1), task(1)]);
        }
      });
      const call = outcome(page());
      abortFunction(page);
      expect(await call).toBe('AbortedError');
      await wait(15);
      expect(state.finished).toBe(0);
    },
  );

  it('accept an iterable that can only be read once', async () => {
    const { state, task } = counted();
    function* tasks() {
      yield task(10);
      yield task(10);
    }
    const page = withAbort(() => abortScope().guard.all(tasks()));
    const call = outcome(page());
    abortFunction(page);
    expect(await call).toBe('AbortedError');
    await wait(25);
    expect(state.finished).toBe(0);
  });

  it('accept calls that are guarded already', async () => {
    const { state, task } = counted();
    const page = withAbort(async () => {
      const { guard } = abortScope();
      await guard.all([guard(task(10)), task(10)]);
    });
    const call = outcome(page());
    abortFunction(page);
    expect(await call).toBe('AbortedError');
    await wait(25);
    expect(state.finished).toBe(0);
    expect(warnings).toEqual([]);
  });

  it('cover the calls of retry and single as guard() does', async () => {
    let attempts = 0;
    const retried = withRetry(
      async () => {
        attempts++;
        await sleep(5);
      },
      () => true,
    );
    const shared = withSingle(async () => {
      await sleep(10);
      return 'shared';
    });
    const page = withAbort(() => abortScope().guard.all([retried(), shared()]));
    const other = shared();
    const call = outcome(page());
    abortFunction(page);
    expect(await call).toBe('AbortedError');
    // Someone else is still waiting for it.
    expect(await other).toBe('shared');
    await wait(15);
    expect(attempts).toBe(1);
  });

  // As with the native ones, the calls left behind go on, but they still belong to the function.
  it.each([
    [
      'race: the slower ones',
      (guard: AbortScope['guard'], task: () => Promise<unknown>) =>
        guard.race([task(), wait(1)]),
    ],
    [
      'all: the others after a failure',
      (guard: AbortScope['guard'], task: () => Promise<unknown>) =>
        outcome(guard.all([task(), Promise.reject(new Error('failed'))])),
    ],
  ])('%s are aborted with the function', async (_, combine) => {
    const { state, task } = counted();
    let combined = false;
    const page = withAbort(async () => {
      const { guard } = abortScope();
      await combine(guard, () => task(20));
      combined = true;
      await guard.delay(1000);
    });
    const call = outcome(page());
    await vi.waitUntil(() => combined, { interval: 1 });
    abortFunction(page);
    expect(await call).toBe('AbortedError');
    await wait(30);
    expect(state.finished).toBe(0);
    expect(warnings).toEqual([]);
  });

  it('warn when the function ends before the slower ones', async () => {
    const { state, task } = counted();
    const page = withAbort(() => abortScope().guard.race([task(20), task(1)]));
    expect(await page()).toBe(1);
    expect(warnings).toEqual(['lost-control']);
    await wait(30);
    expect(state.finished).toBe(2);
  });
});

describe('calls without guard()', () => {
  const poller = () => {
    let ticks = 0;
    const poll = withAbort(async () => {
      const { guard } = abortScope();
      for (;;) {
        ticks++;
        await guard.delay(1);
      }
    });
    const isRunning = async () => {
      const before = ticks;
      await wait(15);
      return ticks > before;
    };
    return { poll, isRunning };
  };

  // Such as a poll that a listener starts while a login is running.
  it.each(['before', 'after'])(
    'are on their own when a listener starts them, %s the first await',
    async (when) => {
      const { poll, isRunning } = poller();
      const bus = new EventTarget();
      let polling: Promise<unknown> | undefined;
      bus.addEventListener('logged-in', () => {
        polling = outcome(poll());
      });
      const login = withAbort(async () => {
        const { guard } = abortScope();
        if (when === 'after') await guard.delay(1);
        bus.dispatchEvent(new Event('logged-in'));
        await guard.delay(1000);
      });
      const call = outcome(login());
      await vi.waitUntil(() => polling !== undefined, { interval: 1 });
      abortFunction(login);
      expect(await call).toBe('AbortedError');
      expect(await isRunning()).toBe(true);
      abortFunction(poll);
      expect(await polling).toBe('AbortedError');
      expect(await isRunning()).toBe(false);
      expect(warnings).toEqual([]);
    },
  );

  it('are on their own when made by someone waiting for what an abortable settles', async () => {
    const { poll, isRunning } = poller();
    let settle = () => {};
    const shared = new Promise<void>((resolve) => {
      settle = resolve;
    });
    const polling = shared.then(() => outcome(poll()));
    const page = withAbort(async () => {
      const { guard } = abortScope();
      await guard.delay(1);
      settle();
      await guard.delay(1000);
    });
    const call = outcome(page());
    await vi.waitUntil(isRunning, { interval: 1 });
    abortFunction(page);
    expect(await call).toBe('AbortedError');
    expect(await isRunning()).toBe(true);
    abortFunction(poll);
    await polling;
  });

  // Such as two pages waiting for the same token: both continue at the same moment.
  it('leave two calls that waited for the same promise apart', async () => {
    const shared = wait(1);
    const pollers = [poller(), poller()];
    const pages = pollers.map(({ poll }) =>
      withAbort(async () => {
        const { guard } = abortScope();
        await guard(shared);
        await guard(poll());
      }),
    );
    const calls = pages.map((page) => outcome(page()));
    await vi.waitUntil(() => pollers[1].isRunning(), { interval: 1 });
    abortFunction(pages[0]);
    expect(await calls[0]).toBe('AbortedError');
    expect(await pollers[0].isRunning()).toBe(false);
    expect(await pollers[1].isRunning()).toBe(true);
    abortFunction(pages[1]);
    await calls[1];
  });
});

describe('abortScope', () => {
  it('refuses to be called where its call is not known for sure', async () => {
    expect(() => abortScope()).toThrow('must be called inside an abortable');
    const late = withAbort(async () => {
      await Promise.resolve();
      abortScope();
    });
    await expect(late()).rejects.toThrow('before its first await');
  });

  it('is not handed to a plain function called by the abortable', async () => {
    const helper = async () => {
      abortScope();
    };
    const run = withAbort(async () => {
      abortScope();
      await helper();
    });
    await expect(run()).rejects.toThrow('already called by this abortable');
  });

  it('is a new one for every attempt of a retry', async () => {
    let attempts = 0;
    const load = withRetry(
      async () => {
        await abortScope().guard.delay(1);
        return ++attempts;
      },
      (ctx) => ctx.attempt < 2,
    );
    expect(await load()).toBe(3);
  });

  it('is available again after a nested call, also one that threw', async () => {
    const failing = withAbort(() => {
      abortScope();
      throw new Error('sync');
    });
    const run = withAbort(async () => {
      const nested = outcome(failing());
      const { guard } = abortScope();
      return guard(nested);
    });
    expect(await run()).toBe('Error');
    expect(() => abortScope()).toThrow('must be called inside an abortable');
  });
});

describe('abortSelf', () => {
  it('leaves the function and aborts the children', async () => {
    const log: string[] = [];
    const child = withAbort(() => sleep(1000));
    const run = withAbort(async () => {
      const { abortSelf, guard } = abortScope();
      const running = outcome(guard(child())).then((result) =>
        log.push(result),
      );
      abortSelf();
      await running;
      log.push('never');
    });
    expect(await outcome(run())).toBe('AbortedError');
    await wait(1);
    expect(log).toEqual(['AbortedError']);
  });
});

describe('helpers', () => {
  it('pass results and errors on', async () => {
    const fetchMock = vi.fn().mockResolvedValue('response');
    vi.stubGlobal('fetch', fetchMock);
    const run = withAbort(async () => {
      const { guard, signal } = abortScope();
      const response = await guard.fetch('/a', { method: 'POST' });
      expect(fetchMock).toHaveBeenCalledWith('/a', { method: 'POST', signal });
      const error = await outcome(guard(Promise.reject(new TypeError())));
      return [response, error, await guard(Promise.resolve(1))];
    });
    expect(await run()).toEqual(['response', 'TypeError', 1]);
  });

  it('stop when the abort comes right after the promise has settled', async () => {
    let settle = () => {};
    const promise = new Promise<void>((resolve) => {
      settle = resolve;
    });
    let continued = false;
    const run = withAbort(async () => {
      await abortScope().guard(promise);
      continued = true;
    });
    const call = outcome(run());
    settle();
    abortFunction(run);
    expect(await call).toBe('AbortedError');
    await wait(1);
    expect(continued).toBe(false);
  });

  it('guard.delay() clears its timer when aborted', async () => {
    vi.useFakeTimers();
    try {
      const run = withAbort(() => sleep(1000));
      const call = outcome(run());
      expect(vi.getTimerCount()).toBe(1);
      abortFunction(run);
      await call;
      await Promise.resolve();
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  // A poll may go on for hours.
  it('leave nothing behind in a call that goes on', async () => {
    const onAbort = vi.spyOn(AbortNode.prototype, 'onAbort');
    const link = vi.spyOn(AbortNode.prototype, 'link');
    const child = withAbort(async () => {});
    let sizes: number[] = [];
    const run = withAbort(async () => {
      const { guard } = abortScope();
      const node = onAbort.mock.contexts[0] as any;
      const count = () => [node.abortCallbacks.size, node.children.size];
      const before = count();
      for (let i = 0; i < 10; i++) await guard(child());
      sizes = [...before, ...count()];
    });
    await run();
    expect(link).toHaveBeenCalledTimes(10);
    expect(sizes.slice(2)).toEqual(sizes.slice(0, 2));
  });

  it.each(['native', 'fallback'])(
    'guard.fetch() also respects your own signal: %s',
    async (kind) => {
      if (kind === 'fallback')
        vi.stubGlobal('AbortSignal', { ...AbortSignal, any: undefined });
      const signals: AbortSignal[] = [];
      vi.stubGlobal('fetch', (_url: string, init: RequestInit) => {
        signals.push(init.signal!);
        return new Promise(() => {});
      });
      const load = withAbort((signal: AbortSignal) =>
        abortScope().guard.fetch('/a', { signal }),
      );
      const own = new AbortController();
      const calls = [
        outcome(load(own.signal)),
        outcome(load(new AbortController().signal)),
        outcome(load(abortedSignal())),
      ];
      own.abort();
      expect(signals.map((s) => s.aborted)).toEqual([true, false, true]);
      abortFunction(load);
      expect(signals[1].aborted).toBe(true);
      await Promise.all(calls);
    },
  );

  it('gives a signal that is already aborted when asked too late', async () => {
    let signal: AbortSignal | undefined;
    const run = withAbort(async () => {
      const scope = abortScope();
      abortFunction(run);
      signal = scope.signal;
    }) as () => Promise<void>;
    await outcome(run());
    expect(signal?.aborted).toBe(true);
  });
});

function abortedSignal() {
  const controller = new AbortController();
  controller.abort();
  return controller.signal;
}

describe('warnings', () => {
  it('tell about a guarded child that was not awaited', async () => {
    const child = withAbort(() => sleep(5));
    const parent = withAbort(async () => {
      void abortScope().guard(child());
    });
    await parent();
    expect(warnings).toEqual(['lost-control']);
    await wait(10);
  });

  it('also cover @single() calls', async () => {
    const child = withAbort(() => sleep(5));
    const shared = withSingle(async () => {
      void abortScope().guard(child());
    });
    await shared();
    expect(warnings).toEqual(['lost-control']);
    await wait(10);
  });

  it('do not appear for a child that was meant to go on', async () => {
    const child = withAbort(() => sleep(5));
    const parent = withAbort(async () => {
      void child();
    });
    await parent();
    expect(warnings).toEqual([]);
    await wait(10);
  });

  describe('about a body that does not stop', () => {
    const child = withAbort(() => sleep(20));
    const poll = withAbort(async () => {
      const { guard } = abortScope();
      for (let i = 0; i < 10; i++) await guard.delay(5);
    });
    /** Aborts `body` while it waits, and lets everything come to an end. */
    // With a fake clock: on a busy machine, the body could finish before it is aborted.
    const abortWhileWaiting = async (run: () => Promise<unknown>) => {
      vi.useFakeTimers();
      try {
        const call = outcome(run());
        await vi.advanceTimersByTimeAsync(5);
        abortFunction(run);
        expect(await call).toBe('AbortedError');
        await vi.advanceTimersByTimeAsync(60);
        return warnings;
      } finally {
        vi.useRealTimers();
      }
    };

    it.each<[string, () => Promise<unknown>]>([
      ['a child', () => child()],
      ['an endless child', () => poll()],
      ['a plain promise', () => wait(20)],
    ])('appear when guard() is missing: %s', async (_name, start) => {
      const run = withAbort(async () => {
        const { guard } = abortScope();
        await start();
        await guard(wait(1));
      });
      expect(await abortWhileWaiting(run)).toEqual(['unguarded']);
    });

    it('appear when only a layer in between has forgotten it', async () => {
      const middle = withAbort(async () => {
        await child();
      });
      const run = withAbort(() => abortScope().guard(middle()));
      expect(await abortWhileWaiting(run)).toEqual(['unguarded']);
    });

    it('appear when it has caught the abort and went on', async () => {
      const run = withAbort(async () => {
        await abortScope()
          .guard(child())
          .catch(() => {});
        await wait(1);
      });
      expect(await abortWhileWaiting(run)).toEqual(['swallowed']);
    });

    it('appear when it has caught abortSelf()', async () => {
      const run = withAbort(async () => {
        const { abortSelf } = abortScope();
        try {
          abortSelf();
        } catch {
          await wait(1);
        }
      });
      await outcome(run());
      await wait(5);
      expect(warnings).toEqual(['swallowed']);
    });

    it.each<[string, () => Promise<unknown>]>([
      ['guard()', () => abortScope().guard(child())],
      [
        'a guarded promise awaited later',
        async () => {
          const guarded = abortScope().guard(child());
          await guarded;
        },
      ],
      [
        'several guards side by side',
        async () => {
          const { guard } = abortScope();
          await Promise.all([guard(child()), guard(wait(20))]);
        },
      ],
      [
        'cleaning up in finally',
        async () => {
          try {
            await abortScope().guard(child());
          } finally {
            await wait(20);
          }
        },
      ],
      [
        'throwing the error again',
        async () => {
          try {
            await abortScope().guard(child());
          } catch (error) {
            await wait(20);
            throw error;
          }
        },
      ],
      [
        'an independent call next to it',
        async () => {
          const { guard } = abortScope();
          void poll();
          await guard(wait(20));
        },
      ],
      [
        'handling the abort with the signal',
        () => {
          const { signal } = abortScope();
          return new Promise<void>((resolve) => {
            signal.addEventListener('abort', () => setTimeout(resolve, 20));
          });
        },
      ],
      [
        'another tool below it',
        withRetry(
          () => sleep(20),
          () => false,
        ),
      ],
    ])('do not appear for %s', async (_name, body) => {
      expect(await abortWhileWaiting(withAbort(body))).toEqual([]);
    });

    it('appear for a plain promise that follows a guarded one', async () => {
      const run = withAbort(async () => {
        await abortScope().guard(Promise.resolve());
        await wait(20);
      });
      expect(await abortWhileWaiting(run)).toEqual(['unguarded']);
    });

    it('do not appear when a tool below it never settles', async () => {
      const run = withAbort(
        withRetry(
          () => sleep(20),
          () => false,
          { abortKind: 'silent' },
        ),
      );
      expect(await abortWhileWaiting(run)).toEqual([]);
    });

    // It is running at that moment, not waiting.
    it.each<[string, () => unknown]>([
      ['reaches a guard()', () => 'guard'],
      ['returns', () => 'return'],
      [
        'throws',
        () => {
          throw new Error('own');
        },
      ],
    ])('do not appear when it causes the abort and %s', async (_name, next) => {
      const run = withAbort(async () => {
        const { guard } = abortScope();
        await guard(wait(1));
        abortFunction(run);
        if (next() === 'guard') await guard(wait(1));
      }) as () => Promise<void>;
      expect(await outcome(run())).toBe('AbortedError');
      await wait(5);
      expect(warnings).toEqual([]);
    });

    it('do not appear when only the child was aborted', async () => {
      const run = withAbort(async () => {
        await outcome(abortScope().guard(child()));
        await wait(1);
      });
      const call = run();
      abortFunction(child);
      await call;
      expect(warnings).toEqual([]);
    });

    // Aborting a retry has always left a plain request alone.
    it('only appear for a retry that uses abortScope()', async () => {
      const plain = withRetry(
        () => wait(20),
        () => false,
      );
      const scoped = withRetry(
        async () => {
          abortScope();
          await wait(20);
        },
        () => false,
      );
      const calls = [outcome(plain()), outcome(scoped())];
      abortRetryFunction(plain);
      await wait(5);
      expect(warnings).toEqual([]);
      abortRetryFunction(scoped);
      await wait(5);
      expect(warnings).toEqual(['unguarded']);
      await Promise.all(calls);
    });

    it('name the function', async () => {
      const messages: string[] = [];
      vi.spyOn(console, 'warn').mockImplementation((message: string) => {
        messages.push(message.slice(0, message.indexOf(' was')));
      });
      class Page {
        @abortable()
        async open() {
          await wait(5);
        }
        @single()
        async load() {
          abortScope();
          await wait(5);
        }
        @retryable(() => false)
        async save() {
          abortScope();
          await wait(5);
        }
      }
      const page = new Page();
      const named = withAbort(async function refresh() {
        await wait(5);
      });
      const unnamed = withAbort(async () => {
        await wait(5);
      });
      const calls = [
        page.open(),
        page.load(),
        page.save(),
        named(),
        unnamed(),
      ].map(outcome);
      abortAllMethods(page);
      abortAllSingles(page);
      abortAllRetries(page);
      abortFunction(named);
      abortFunction(unnamed);
      await Promise.all(calls);
      await wait(15);
      expect(messages).toEqual([
        '[abort] unguarded: "open"',
        '[abort] unguarded: "load"',
        '[abort] unguarded: "save"',
        '[abort] unguarded: "refresh"',
        '[abort] unguarded: An unnamed function',
      ]);
    });
  });

  it('are also sent to onAbortEvent(), whose errors do no harm', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const types: string[] = [];
    const stops = [
      onAbortEvent(() => {
        throw new Error('broken');
      }),
      onAbortEvent((event) => types.push(event.type)),
    ];
    const child = withAbort(() => sleep(1));
    const parent = withAbort(async () => {
      void abortScope().guard(child());
    });
    await parent();
    await wait(5);
    stops.forEach((stop) => {
      stop();
    });
    await parent();
    await wait(5);
    expect(types).toEqual(['lost-control']);
    expect(error).toHaveBeenCalledOnce();
  });
});

it('keeps the state of `@single` methods apart from that of abortables', async () => {
  class Api {
    @single()
    async load() {
      await sleep(5);
    }
  }
  const api = new Api();
  const call = outcome(api.load());
  abortAllMethods(api);
  expect(await call).toBe('done');
});
