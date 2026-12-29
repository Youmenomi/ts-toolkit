import { describe, expect, it } from 'vitest';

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
  });

  it("replays every newer update in order in 'multi' mode", () => {
    const guard = new OriginOrderGuard<string>('multi');
    const seen: number[] = [];
    for (const o of [5, 1, 3]) guard.updateValue('k', o, () => seen.push(o));
    guard.initValue('k', 2, () => seen.push(2));
    expect(seen).toEqual([2, 3, 5]);
    guard.updateValue('k', 4, () => seen.push(4));
    guard.updateValue('k', 6, () => seen.push(6));
    expect(seen).toEqual([2, 3, 5, 6]);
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
    guard.dispose();
    guard.initValue('k', 1, () => seen.push(1));
    expect(seen).toEqual([2, 1]);
  });
});
