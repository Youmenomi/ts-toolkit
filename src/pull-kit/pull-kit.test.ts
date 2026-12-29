import { describe, expect, it, vi } from 'vitest';

import * as kit from '.';

describe('pull-kit', () => {
  it('creates each collection once per owner and key', () => {
    const owner = {};
    const key = kit.definePullMapKey<string, number>('k');
    expect(kit.hasMap(owner, key)).toBe(false);
    expect(kit.pullMap(owner, key)).toBe(kit.pullMap(owner, key));
    expect(kit.pullMap(owner)).not.toBe(kit.pullMap(owner, key));
    expect(kit.hasMap(owner, key)).toBe(true);
    expect(kit.hasSet(owner)).toBe(false);
    expect(kit.pullSet(owner, kit.definePullSetKey())).toBeInstanceOf(Set);
    expect(kit.hasSet(owner)).toBe(false);
    expect(kit.hasWeakMap(owner)).toBe(false);
    expect(kit.pullWeakMap(owner, kit.definePullWeakMapKey())).toBeInstanceOf(
      WeakMap,
    );
    expect(kit.hasWeakMap(owner)).toBe(false);
    expect(kit.hasWeakSet(owner)).toBe(false);
    expect(kit.pullWeakSet(owner, kit.definePullWeakSetKey())).toBeInstanceOf(
      WeakSet,
    );
    expect(kit.hasWeakSet(owner)).toBe(false);
  });

  it('collects disposers and cleans them up once, even when reused', () => {
    const DISPOSERS = kit.definePullSetKey<() => void>('disposers');
    class Player {
      add(...disposers: (() => void)[]) {
        for (const fn of disposers) kit.pullSet(this, DISPOSERS).add(fn);
      }
      dispose() {
        kit.pullSet(this, DISPOSERS).forEach((dispose) => dispose());
        kit.pullSet(this, DISPOSERS).clear();
      }
    }
    const [first, second, third, others] = [vi.fn(), vi.fn(), vi.fn(), vi.fn()];
    const player = new Player();
    const other = new Player();
    other.add(others);
    player.add(first, second);
    player.dispose();
    player.add(third);
    player.dispose();
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
    expect(third).toHaveBeenCalledTimes(1);
    expect(others).not.toHaveBeenCalled();
  });

  it('stores and deletes a single prop', () => {
    const owner = {};
    const key = kit.definePullPropKey<number>();
    expect(kit.hasProp(owner, key)).toBe(false);
    kit.pushProp(owner, 1, key);
    expect(kit.pullProp(owner, key)).toBe(1);
    kit.deleteProp(owner, key);
    expect(kit.hasProp(owner, key)).toBe(false);
  });

  it('does not share data with a spread copy or a subclass', () => {
    const owner = { a: 1 };
    const map = kit.pullMap(owner);
    expect(kit.pullMap({ ...owner })).not.toBe(map);
    class Parent {}
    class Child extends Parent {}
    const parentMap = kit.pullMap(Parent);
    expect(kit.hasMap(Child)).toBe(false);
    expect(kit.pullMap(Child)).not.toBe(parentMap);
  });

  it('rejects owners that are not objects', () => {
    expect(() => kit.pullMap(1)).toThrow('Failed to pull kit');
    expect(() => kit.pullMap(null)).toThrow('Failed to pull kit');
  });
});
