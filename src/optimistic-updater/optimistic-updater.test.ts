import { describe, expect, it, vi } from 'vitest';

import { plus } from '../decimal-math';
import { PassQueue } from '../pass-queue';
import { OptimisticUpdater } from '.';

type Cart = Readonly<Record<string, number>>;
type Action =
  | { type: 'add'; item: string; count: number }
  | { type: 'clear' }
  | { type: 'replace'; item: string; count: number };

const reduce = (cart: Cart, action: Action): Cart => {
  switch (action.type) {
    case 'add':
      return {
        ...cart,
        [action.item]: (cart[action.item] ?? 0) + action.count,
      };
    case 'clear':
      return {};
    case 'replace':
      return { [action.item]: action.count };
  }
};
const add = (count: number): Action => ({ type: 'add', item: 'tea', count });

describe('OptimisticUpdater', () => {
  it('shows staged actions at once and keeps them after confirmation', () => {
    const onChange = vi.fn();
    const cart = new OptimisticUpdater({
      initial: {},
      reduce,
      onChange,
    });
    const a = cart.stage(add(1));
    expect(cart.state).toEqual({ tea: 1 });
    expect(cart.confirmed).toEqual({});
    expect(cart.isPending).toBe(true);
    expect(onChange).toHaveBeenLastCalledWith({ tea: 1 });
    expect(cart.confirm(a)).toBe(true);
    expect(cart.confirmed).toEqual({ tea: 1 });
    expect(cart.isPending).toBe(false);
  });

  it('reverts one of several rapid actions without disturbing the others', () => {
    const cart = new OptimisticUpdater({
      initial: { tea: 10 },
      reduce,
    });
    const [a, b, c] = [1, 2, 4].map((n) => cart.stage(add(n)));
    cart.confirm(c);
    cart.revert(b);
    expect(cart.state).toEqual({ tea: 15 });
    cart.confirm(a);
    expect(cart.state).toEqual({ tea: 15 });
    expect(cart.confirmed).toEqual({ tea: 15 });
  });

  it('keeps later actions when an earlier one only partly succeeded', () => {
    const cart = new OptimisticUpdater({ initial: { tea: 5 }, reduce });
    const swap = cart.stage({ type: 'replace', item: 'coffee', count: 1 });
    cart.stage(add(2));
    expect(cart.state).toEqual({ coffee: 1, tea: 2 });
    cart.revert(swap, { type: 'clear' });
    expect(cart.confirmed).toEqual({});
    expect(cart.state).toEqual({ tea: 2 });
  });

  it('always ends up showing the confirmed state, also when answers arrive out of order', () => {
    const cart = new OptimisticUpdater({ initial: { tea: 5 }, reduce });
    const clear = cart.stage({ type: 'clear' });
    const a = cart.stage(add(2));
    cart.confirm(a);
    cart.confirm(clear);
    expect(cart.state).toEqual(cart.confirmed);
  });

  // reset() starts over, as for a new round. To keep the actions in flight there is sync().
  it('ignores answers that arrive after a reset', () => {
    const cart = new OptimisticUpdater({ initial: {}, reduce });
    const a = cart.stage(add(1));
    const b = cart.stage(add(1));
    cart.reset({ tea: 9 });
    expect(cart.isPending).toBe(false);
    expect(cart.confirm(a)).toBe(false);
    expect(cart.revert(b)).toBe(false);
    expect(cart.state).toEqual({ tea: 9 });
    cart.reset();
    expect(cart.state).toEqual({});
  });

  it('does no extra work when actions are confirmed in order', () => {
    let reduces = 0;
    const onChange = vi.fn();
    const cart = new OptimisticUpdater({
      initial: {},
      reduce: (state: Cart, action: Action) => {
        reduces++;
        return reduce(state, action);
      },
      onChange,
    });
    const actions = [1, 2, 3, 4].map((n) => cart.stage(add(n)));
    expect([reduces, onChange.mock.calls.length]).toEqual([4, 4]);
    for (const action of actions) cart.confirm(action);
    // One reduce per confirmation, and no notification: the displayed state did not change.
    expect([reduces, onChange.mock.calls.length]).toEqual([8, 4]);
    expect(cart.state).toEqual({ tea: 10 });
    expect(cart.confirmed).toEqual({ tea: 10 });
  });

  it('shows the same state in whatever order additions are confirmed', () => {
    const run = (order: number[]) => {
      const cart = new OptimisticUpdater({
        initial: { tea: 1 },
        reduce,
      });
      const actions = [add(1), add(2), add(4), add(8)].map((a) =>
        cart.stage(a),
      );
      const seen: Cart[] = [];
      for (const i of order) {
        cart.confirm(actions[i]);
        seen.push(cart.state);
      }
      return seen;
    };
    expect(run([3, 1, 0, 2])).toEqual(run([0, 1, 2, 3]));
  });

  it('needs a PassQueue when the order of the actions matters', async () => {
    const run = async (settle: (task: Promise<void>) => Promise<void>) => {
      const cart = new OptimisticUpdater({ initial: { tea: 1 }, reduce });
      const send = async (action: Action, answer: Promise<void>) => {
        const staged = cart.stage(action);
        await settle(answer);
        cart.confirm(staged);
      };
      let answerClear!: () => void;
      const late = new Promise<void>((resolve) => {
        answerClear = resolve;
      });
      const clear = send({ type: 'clear' }, late);
      const added = send(add(2), Promise.resolve());
      await new Promise((resolve) => setTimeout(resolve));
      answerClear();
      await Promise.all([clear, added]);
      return cart.state;
    };
    const queue = new PassQueue();
    expect(await run((answer) => queue.run(() => answer))).toEqual({ tea: 2 });
    // Without it, the clear is confirmed last and takes the added tea with it.
    expect(await run((answer) => answer)).toEqual({});
  });

  describe('with the rules of a betting table', () => {
    type Bets = Readonly<Record<string, number>>;
    type BetItem = { area: string; amount: number };
    type BetAction =
      | { type: 'bet'; items: BetItem[] }
      | { type: 'cancel'; areas: string[] }
      | { type: 'change'; cancelAreas: string[]; items: BetItem[] };

    const addBets = (bets: Bets, items: BetItem[]) => {
      const next = { ...bets };
      for (const { area, amount } of items)
        next[area] = plus(next[area] ?? 0, amount);
      return next;
    };
    const clearAreas = (bets: Bets, areas: string[]) => {
      const next = { ...bets };
      for (const area of areas) next[area] = 0;
      return next;
    };
    const reduceBets = (bets: Bets, action: BetAction): Bets => {
      switch (action.type) {
        case 'bet':
          return addBets(bets, action.items);
        case 'cancel':
          return clearAreas(bets, action.areas);
        case 'change':
          return addBets(clearAreas(bets, action.cancelAreas), action.items);
      }
    };
    const createTable = () =>
      new OptimisticUpdater({
        initial: { banker: 100, player: 0 },
        reduce: reduceBets,
      });

    it('adds, cancels and moves bets', () => {
      const table = createTable();
      table.stage({ type: 'bet', items: [{ area: 'banker', amount: 0.1 }] });
      table.stage({ type: 'bet', items: [{ area: 'banker', amount: 0.2 }] });
      expect(table.state).toEqual({ banker: 100.3, player: 0 });
      table.stage({
        type: 'change',
        cancelAreas: ['banker'],
        items: [{ area: 'player', amount: 50 }],
      });
      expect(table.state).toEqual({ banker: 0, player: 50 });
      table.stage({ type: 'cancel', areas: ['player'] });
      expect(table.state).toEqual({ banker: 0, player: 0 });
    });

    // A cancelled amount cannot be worked out from the action, so undoing it needs a replay.
    it('brings back a cancelled bet, including bets placed after it', () => {
      const table = createTable();
      const cancel = table.stage({ type: 'cancel', areas: ['banker'] });
      table.stage({ type: 'bet', items: [{ area: 'banker', amount: 20 }] });
      expect(table.state.banker).toBe(20);
      table.revert(cancel);
      expect(table.state.banker).toBe(120);
    });

    it('keeps the cancellation when only the new bet of a change failed', () => {
      const table = createTable();
      const change = table.stage({
        type: 'change',
        cancelAreas: ['banker'],
        items: [{ area: 'player', amount: 50 }],
      });
      table.revert(change, { type: 'cancel', areas: ['banker'] });
      expect(table.state).toEqual({ banker: 0, player: 0 });
      expect(table.confirmed).toEqual({ banker: 0, player: 0 });
    });
  });

  const createPoints = () =>
    new OptimisticUpdater({
      initial: 100,
      reduce: (total: number, change: number) => total + change,
    });

  it('tells two equal actions apart', () => {
    const points = createPoints();
    const old = points.stage(-10);
    points.reset(50);
    points.stage(-10);
    expect(points.revert(old)).toBe(false);
    expect(points.state).toBe(40);
  });

  it('sync() takes over a state from the server and keeps the actions in flight', () => {
    const points = createPoints();
    const bet = points.stage(-20);
    points.sync(150);
    expect([points.confirmed, points.state]).toEqual([150, 130]);
    points.confirm(bet);
    expect([points.confirmed, points.state]).toEqual([130, 130]);
  });

  it('confirm() can take the state the server answered with', () => {
    const points = createPoints();
    const bet = points.stage(-20);
    points.stage(-5);
    expect(points.confirm(bet, 0)).toBe(true);
    expect([points.confirmed, points.state]).toEqual([0, -5]);
  });

  it('does not notify when nothing changed', () => {
    const onChange = vi.fn();
    const counter = new OptimisticUpdater({
      initial: 0,
      reduce: (n: number, d: number) => n + d,
      onChange,
    });
    expect(onChange).not.toHaveBeenCalled();
    const one = counter.stage(1);
    counter.confirm(one);
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});
