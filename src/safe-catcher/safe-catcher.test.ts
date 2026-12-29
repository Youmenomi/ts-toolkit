import { describe, expect, expectTypeOf, it } from 'vitest';

import {
  formatResult,
  isCaught,
  safeApply,
  safeAwait,
  safeCall,
  type SafeResult,
} from '.';

const error = new Error('offline');

describe('safeAwait', () => {
  it('turns the outcome of a promise into a value', async () => {
    expect(await safeAwait(Promise.resolve(1))).toEqual({ done: 1 });
    expect(await safeAwait(Promise.reject(error))).toEqual({ caught: error });
  });
});

describe('safeCall and safeApply', () => {
  const counter = {
    base: 1,
    add(a: number, b: number) {
      return this.base + a + b;
    },
    fail() {
      throw error;
    },
  };

  /* eslint-disable @typescript-eslint/unbound-method -- `this` is passed separately */
  it('call the function with `this` and its arguments', () => {
    expect(safeCall(counter, counter.add, 2, 3)).toEqual({ done: 6 });
    expect(safeApply(counter, counter.add, [2, 3])).toEqual({ done: 6 });
    expect(safeApply(undefined, () => 1)).toEqual({ done: 1 });
  });

  it('catch what the function throws', () => {
    expect(safeCall(counter, counter.fail)).toEqual({ caught: error });
    expect(safeApply(counter, counter.fail)).toEqual({ caught: error });
  });
  /* eslint-enable @typescript-eslint/unbound-method */
});

describe('isCaught', () => {
  // Anything can be thrown, and `if (error)` would miss these.
  it.each([undefined, null, 0, '', false])(
    'recognises a thrown %j, and a returned one as success',
    async (value) => {
      // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- the point of the test
      expect(isCaught(await safeAwait(Promise.reject(value)))).toBe(true);
      expect(isCaught(await safeAwait(Promise.resolve(value)))).toBe(false);
    },
  );

  it('tells the type of the value', () => {
    const read = (result: SafeResult<number>) => {
      if (isCaught(result)) {
        expectTypeOf(result.caught).toEqualTypeOf<unknown>();
        return undefined;
      }
      expectTypeOf(result.done).toEqualTypeOf<number>();
      return result.done;
    };
    expect(read({ done: 1 })).toBe(1);
    expect(read({ caught: error })).toBeUndefined();
  });
});

it('formatResult() renames the fields', () => {
  const keys = { doneKey: 'data', caughtKey: 'error' } as const;
  expect(formatResult({ done: 1 }, keys)).toEqual({ data: 1 });
  expect(formatResult({ caught: error }, keys)).toEqual({ error });
});
