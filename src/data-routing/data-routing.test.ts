import {
  autorun,
  computed,
  configure,
  isObservable,
  makeObservable,
} from 'mobx';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { DataRoutingStore, defineRouteDataKey, isCaught } from '.';

configure({ enforceActions: 'always' });
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const TEXT = defineRouteDataKey<string>('text');
const COUNT = defineRouteDataKey<number>('count');

afterEach(() => vi.restoreAllMocks());

describe('DataRoutingStore', () => {
  it('reruns every loader on change and notifies observers, without MobX warnings', async () => {
    const warn = vi.spyOn(console, 'warn');
    const store = new DataRoutingStore<string>();
    store.set(TEXT, async (lang) => `hello ${lang}`).set(COUNT, async () => 0);
    const seen: unknown[] = [];
    const stop = autorun(() =>
      seen.push(store.hasData(TEXT) ? store.get(TEXT) : null),
    );
    const states: unknown[] = [];
    const stop2 = autorun(() => states.push(store.currState));
    expect(await store.change('en')).toEqual([
      { done: 'hello en' },
      { done: 0 },
    ]);
    await store.change('zh');
    stop();
    stop2();
    expect(seen).toEqual([null, 'hello en', 'hello zh']);
    expect(states).toEqual([undefined, 'en', 'zh']);
    expect(warn).not.toHaveBeenCalled();
  });

  it('returns falsy data instead of treating it as missing', async () => {
    const store = new DataRoutingStore<string>();
    await store.append(COUNT, async () => 0);
    expect(store.get(COUNT)).toBe(0);
  });

  it('makes loaded data deeply observable by default', async () => {
    const DICT = defineRouteDataKey<{ nested: { hello: string } }>('dict');
    const data = { nested: { hello: 'hi' } };
    const store = new DataRoutingStore<string>();
    await store.append(DICT, async () => data);
    expect(isObservable(store.get(DICT).nested)).toBe(true);
    expect(store.get(DICT)).not.toBe(data);
  });

  it('stores loaded data as is with { deep: false }, and still notifies when it is replaced', async () => {
    const DICT = defineRouteDataKey<{ nested: { hello: string } }>('dict');
    const en = { nested: { hello: 'hi' } };
    const zh = { nested: { hello: '你好' } };
    const store = new DataRoutingStore<string>({ deep: false });
    store.set(DICT, async (lang) => (lang === 'zh' ? zh : en));
    const seen: string[] = [];
    const stop = autorun(() => {
      if (store.hasData(DICT)) seen.push(store.get(DICT).nested.hello);
    });
    await store.change('en');
    expect(store.get(DICT)).toBe(en);
    expect(isObservable(store.get(DICT).nested)).toBe(false);
    await store.change('zh');
    stop();
    expect(seen).toEqual(['hi', '你好']);
  });

  it('can be subclassed with its own observables, as the i18n store does', async () => {
    class I18n extends DataRoutingStore<string> {
      constructor() {
        super();
        makeObservable(this);
      }
      @computed
      get greeting() {
        return this.hasData(TEXT) ? this.get(TEXT).toUpperCase() : '';
      }
    }
    const store = new I18n();
    store.set(TEXT, async (lang) => `hello ${lang}`);
    const seen: string[] = [];
    const stop = autorun(() => seen.push(store.greeting));
    await store.change('en');
    stop();
    expect(seen).toEqual(['', 'HELLO EN']);
  });

  it('accepts any value as a key', async () => {
    const store = new DataRoutingStore<string>();
    await store.append('plain', async () => 1);
    expect(store.get('plain')).toBe(1);
    expect(store.hasLoader('plain')).toBe(true);
  });

  it('never lets a slow old response overwrite a newer one', async () => {
    const store = new DataRoutingStore<string>();
    store.set(TEXT, async (lang) => {
      await wait(lang === 'en' ? 20 : 1);
      return lang as string;
    });
    await Promise.all([store.change('en'), store.change('zh')]);
    expect(store.get(TEXT)).toBe('zh');
    expect(store.currState).toBe('zh');
  });

  // One missing item should not undo the whole switch, so the state changes even then.
  it('reports failures, keeps the previous data and stays usable', async () => {
    const store = new DataRoutingStore<string>();
    let fail = false;
    store.set(TEXT, async (lang) => {
      if (fail) throw new Error('offline');
      return lang as string;
    });
    await store.change('en');
    fail = true;
    const results = await store.change('zh');
    expect(results.map(isCaught)).toEqual([true]);
    expect(store.currState).toBe('zh');
    expect(store.get(TEXT)).toBe('en');
    fail = false;
    expect(await store.reload()).toEqual([{ done: 'zh' }]);
    expect(store.get(TEXT)).toBe('zh');
  });

  it('keeps loading after a loader threw synchronously', async () => {
    const store = new DataRoutingStore<string>();
    const broken = (() => {
      throw new Error('sync');
    }) as unknown as () => Promise<string>;
    expect(isCaught(await store.append(TEXT, broken))).toBe(true);
    expect(await store.append(COUNT, async () => 1)).toEqual({ done: 1 });
  });

  it('append() loads for the current state', async () => {
    const store = new DataRoutingStore<string>();
    await store.change('en');
    expect(await store.append(TEXT, async (lang) => `hi ${lang}`)).toEqual({
      done: 'hi en',
    });
    expect(store.get(TEXT)).toBe('hi en');
  });

  it('drops the result of a loader that was removed while running', async () => {
    const store = new DataRoutingStore<string>();
    const loading = store.append(TEXT, async () => {
      await wait(5);
      return 'late';
    });
    store.unset(TEXT);
    await loading;
    expect(store.hasData(TEXT)).toBe(false);
    expect(store.hasLoader(TEXT)).toBe(false);
  });

  it('unset() can keep the data, clearAllData() and dispose() remove it', async () => {
    const store = new DataRoutingStore<string>();
    await store.append(TEXT, async () => 'a');
    store.unset(TEXT, false);
    expect(store.get(TEXT)).toBe('a');
    expect(store.clearAllData().hasData(TEXT)).toBe(false);
    await store.append(TEXT, async () => 'b');
    store.dispose();
    expect(() => store.get(TEXT)).toThrow('No data found');
    await expect(store.load(TEXT)).rejects.toThrow("This shouldn't happen");
  });

  describe('while a change is running', () => {
    /** Loaders finish only when told to, so the order of events is exact. */
    function setup(
      options?: ConstructorParameters<typeof DataRoutingStore>[0],
    ) {
      const store = new DataRoutingStore<string>(options);
      const calls: string[] = [];
      const pending = new Map<string, () => void>();
      const loader = (name: string) => (lang?: string) => {
        const call = `${name}:${lang}`;
        calls.push(call);
        return new Promise<string>((resolve) =>
          pending.set(call, () => resolve(call)),
        );
      };
      const finish = async (call: string) => {
        pending.get(call)!();
        await wait(0);
      };
      const seen: unknown[] = [];
      autorun(() => seen.push(store.hasData('x') ? store.get('x') : null));
      return { store, calls, loader, finish, seen };
    }

    it('loads only the first and the last of ten changes, and never shows the first', async () => {
      const { store, calls, loader, finish, seen } = setup();
      store.set('x', loader('x'));
      const states: unknown[] = [];
      autorun(() => states.push(store.currState));
      const changes = [...'abcdefghij'].map((lang) => store.change(lang));
      await finish('x:a');
      await finish('x:j');
      const results = await Promise.all(changes);
      expect(calls).toEqual(['x:a', 'x:j']);
      expect(seen).toEqual([null, 'x:j']);
      expect(states).toEqual([undefined, 'j']);
      expect(results).toEqual(Array(10).fill([{ done: 'x:j' }]));
    });

    it('does not load again when switched back to the state being loaded', async () => {
      const { store, calls, loader, finish, seen } = setup();
      store.set('x', loader('x')).set('y', loader('y'));
      const changes = [store.change('a'), store.change('b')];
      await finish('x:a');
      expect(seen).toEqual([null]);
      changes.push(store.change('a'));
      expect(seen).toEqual([null, 'x:a']);
      await finish('y:a');
      await Promise.all(changes);
      expect(calls).toEqual(['x:a', 'y:a']);
      expect(store.currState).toBe('a');
    });

    it('writes a fast item without waiting for a slow one', async () => {
      const { store, loader, finish, seen } = setup();
      store.set('slow', loader('slow')).set('x', loader('x'));
      const change = store.change('a');
      await finish('x:a');
      expect(seen).toEqual([null, 'x:a']);
      expect(store.currState).toBeUndefined();
      await finish('slow:a');
      await change;
      expect(store.currState).toBe('a');
    });

    it('loads an appended item for the new state and waits for it', async () => {
      const { store, loader, finish } = setup();
      store.set('x', loader('x'));
      const change = store.change('a');
      const append = store.append('late', loader('late'));
      await finish('x:a');
      expect(store.currState).toBeUndefined();
      await finish('late:a');
      expect(await append).toEqual({ done: 'late:a' });
      expect(await change).toEqual([{ done: 'x:a' }, { done: 'late:a' }]);
      expect(store.currState).toBe('a');
    });

    it('loads an item appended while another change is waiting only for that one', async () => {
      const { store, calls, loader, finish } = setup();
      store.set('x', loader('x'));
      const changes = [store.change('a'), store.change('b')];
      const append = store.append('late', loader('late'));
      await finish('x:a');
      await finish('x:b');
      await finish('late:b');
      expect(await append).toEqual({ done: 'late:b' });
      await Promise.all(changes);
      expect(calls).toEqual(['x:a', 'x:b', 'late:b']);
    });

    it('still loads an item appended meanwhile when the waiting change is withdrawn', async () => {
      const { store, calls, loader, finish } = setup();
      store.set('x', loader('x'));
      const changes = [store.change('a'), store.change('b')];
      const append = store.append('late', loader('late'));
      const removed = store.append('removed', loader('removed'));
      store.unset('removed');
      changes.push(store.change('a'));
      await finish('x:a');
      await finish('late:a');
      expect(await append).toEqual({ done: 'late:a' });
      expect(isCaught(await removed)).toBe(true);
      await Promise.all(changes);
      expect(calls).toEqual(['x:a', 'late:a']);
    });

    it('does not let a load from before the change overwrite the new data', async () => {
      const { store, loader, finish } = setup();
      const before = store.append('x', loader('x'));
      const change = store.change('a');
      await finish('x:a');
      await finish('x:undefined');
      await Promise.all([before, change]);
      expect(store.get('x')).toBe('x:a');
    });

    it('moves on after the timeout when a loader never answers', async () => {
      const { store, loader, finish } = setup({ timeout: 20 });
      store.set('x', loader('x'));
      const changes = [store.change('a'), store.change('b')];
      await wait(30);
      await finish('x:b');
      expect(await changes[1]).toEqual([{ done: 'x:b' }]);
      // An answer after the timeout is ignored.
      await finish('x:a');
      expect(store.get('x')).toBe('x:b');
      expect(store.currState).toBe('b');
    });

    it('reports a timeout as a failure', async () => {
      const { store, loader } = setup({ timeout: 5 });
      expect(await store.append('x', loader('x'))).toEqual({
        caught: new Error('Loader timed out after 5 ms'),
      });
    });

    it('can be disposed and used again without waiting for the old change', async () => {
      const { store, calls, loader, finish } = setup();
      store.set('x', loader('x'));
      const old = store.change('a');
      void store.change('b');
      store.dispose();
      store.set('x', loader('x'));
      const change = store.change('c');
      await finish('x:c');
      await change;
      await finish('x:a');
      await old;
      expect(calls).toEqual(['x:a', 'x:c']);
      expect(store.get('x')).toBe('x:c');
      expect(store.currState).toBe('c');
    });
  });

  // A sensible limit depends on the project, so there is none unless `timeout` is set.
  it('waits for a loader that does not answer when there is no timeout', async () => {
    const store = new DataRoutingStore<string>();
    const calls: unknown[] = [];
    store.set(TEXT, (lang) => {
      calls.push(lang);
      return new Promise(() => {});
    });
    void store.change('en');
    void store.change('zh');
    await wait(20);
    expect(calls).toEqual(['en']);
  });

  // Whether data may be reused is for the loader to know.
  it('does not cache: going back loads again', async () => {
    const store = new DataRoutingStore<string>();
    const loader = vi.fn(async () => 'text');
    store.set(TEXT, loader);
    for (const lang of ['en', 'zh', 'en']) await store.change(lang);
    expect(loader).toHaveBeenCalledTimes(3);
  });
});
