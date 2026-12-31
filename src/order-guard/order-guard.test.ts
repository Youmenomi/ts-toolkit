import { afterEach, describe, expect, it, vi } from 'vitest';

import { OrderGuard, OriginOrderGuard } from '.';

describe('OrderGuard', () => {
  it('drops packets older than the last applied one', () => {
    const guard = new OrderGuard<string>();
    let balance = 0;
    const apply = (order: number, value: number) =>
      guard.updateValue('balance', order, () => {
        balance = value;
      });
    apply(1, 100);
    apply(3, 70);
    apply(2, 90);
    expect(balance).toBe(70);
  });

  // The guard cannot tell a restarted sequence from a late packet, so it has to be told.
  it('accepts a sequence that starts over only after reset()', () => {
    const guard = new OrderGuard<string>();
    const seen: string[] = [];
    guard.updateValue('k', 1000, () => seen.push('before'));
    guard.updateValue('k', 1, () => seen.push('ignored'));
    guard.reset();
    guard.updateValue('k', 1, () => seen.push('after'));
    expect(seen).toEqual(['before', 'after']);
  });

  it('accepts a sequence that starts at 0', () => {
    const seen: number[] = [];
    new OrderGuard<string>().updateValue('k', 0, () => seen.push(0));
    expect(seen).toEqual([0]);
  });

  it('tracks keys and groups independently, and forgets them on dispose', () => {
    const guard = new OrderGuard<string>();
    const seen: string[] = [];
    guard.updateValue('a', 5, () => seen.push('a'));
    guard.updateValue('b', 1, () => seen.push('b'));
    guard.updateValue('a', 1, () => seen.push('a@room'), 'room');
    guard.dispose();
    guard.updateValue('a', 1, () => seen.push('a again'));
    expect(seen).toEqual(['a', 'b', 'a@room', 'a again']);
  });
});

describe('OriginOrderGuard', () => {
  it('holds updates until the initial value, then applies only the newest', () => {
    const guard = new OriginOrderGuard<string>();
    const seen: number[] = [];
    for (const o of [3, 5, 4]) guard.updateValue('k', o, () => seen.push(o));
    expect(seen).toEqual([]);
    guard.initValue('k', 2, () => seen.push(2));
    expect(seen).toEqual([2, 5]);
    guard.updateValue('k', 4, () => seen.push(4));
    expect(seen).toEqual([2, 5]);
  });

  it('ignores what is older than the initial value or the last update', () => {
    const guard = new OriginOrderGuard<string>();
    const seen: number[] = [];
    guard.updateValue('k', 1, () => seen.push(1));
    guard.initValue('k', 2, () => seen.push(2));
    for (const o of [4, 3, 5]) guard.updateValue('k', o, () => seen.push(o));
    expect(seen).toEqual([2, 4, 5]);
  });

  it('does not let a held update replace a newer one made by the initial value', () => {
    const guard = new OriginOrderGuard<string>();
    const seen: number[] = [];
    guard.updateValue('k', 3, () => seen.push(3));
    guard.initValue('k', 2, () => {
      seen.push(2);
      guard.updateValue('k', 4, () => seen.push(4));
    });
    expect(seen).toEqual([2, 4]);
  });

  describe('when an order is repeated', () => {
    afterEach(() => {
      vi.restoreAllMocks();
    });

    // Not expected to happen, so one of the two may be a different update that is now lost.
    it.each(['before', 'after'])(
      'keeps the first update and warns, %s the initial value',
      (when) => {
        const warn = vi.spyOn(console, 'warn').mockReturnValue();
        const guard = new OriginOrderGuard<string>();
        const seen: string[] = [];
        const init = () => guard.initValue('k', 2, () => seen.push('init'));
        if (when === 'after') init();
        guard.updateValue('k', 5, () => seen.push('first'));
        expect(warn).not.toHaveBeenCalled();
        guard.updateValue('k', 5, () => seen.push('second'));
        if (when === 'before') init();
        expect(seen).toEqual(['init', 'first']);
        expect(warn.mock.calls).toEqual([
          [expect.any(String), { key: 'k', order: 5, group: undefined }],
        ]);
      },
    );

    it('does not warn about late updates, nor about one the initial value already includes', () => {
      const warn = vi.spyOn(console, 'warn').mockReturnValue();
      const guard = new OriginOrderGuard<string>();
      const seen: string[] = [];
      guard.updateValue('early', 5, () => seen.push('update'));
      guard.initValue('early', 5, () => seen.push('init'));
      guard.initValue('late', 5, () => seen.push('init'));
      guard.updateValue('late', 5, () => seen.push('update'));
      guard.updateValue('late', 4, () => seen.push('update'));
      guard.initValue('late', 5, () => seen.push('init again'));
      expect(seen).toEqual(['init', 'init']);
      expect(warn).not.toHaveBeenCalled();
    });
  });

  it('holds an update whose order is 0', () => {
    const guard = new OriginOrderGuard<string>();
    const seen: number[] = [];
    guard.updateValue('k', 0, () => seen.push(0));
    guard.initValue('k', -1, () => seen.push(-1));
    expect(seen).toEqual([-1, 0]);
  });

  it('treats a second init as an ordinary update, and starts over after reset', () => {
    const guard = new OriginOrderGuard<string>();
    const seen: number[] = [];
    guard.initValue('k', 2, () => seen.push(2));
    guard.initValue('k', 1, () => seen.push(1));
    guard.initValue('k', 4, () => seen.push(4));
    guard.updateValue('k', 3, () => seen.push(3));
    guard.dispose();
    guard.initValue('k', 1, () => seen.push(1));
    expect(seen).toEqual([2, 4, 1]);
  });
});
