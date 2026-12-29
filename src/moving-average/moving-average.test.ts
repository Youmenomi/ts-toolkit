import { describe, expect, it } from 'vitest';

import { MovingAverage } from '.';

const pushAll = (average: MovingAverage, values: number[]) =>
  values.map((value) => average.push(value));

describe('MovingAverage', () => {
  it('averages the latest values only', () => {
    expect(pushAll(new MovingAverage(3), [60, 60, 30, 30, 30])).toEqual([
      60, 60, 50, 40, 30,
    ]);
  });

  it('looks at 10 values by default', () => {
    const average = new MovingAverage();
    pushAll(average, [1000, ...Array<number>(9).fill(1)]);
    expect(average.push(1)).toBe(1);
  });

  it('starts from the initial values, without changing the given array', () => {
    const initial = [0, 0, 0];
    const average = new MovingAverage(4, initial);
    expect(pushAll(average, [4, 4])).toEqual([1, 2]);
    expect(initial).toEqual([0, 0, 0]);
  });

  it('uses only the latest initial values when there are too many', () => {
    expect(new MovingAverage(2, [100, 100, 100, 4]).push(6)).toBe(5);
  });

  it('reset() goes back to the initial values, or to the given ones', () => {
    const average = new MovingAverage(2, [0]);
    pushAll(average, [10, 10]);
    average.reset();
    expect(average.push(10)).toBe(5);
    average.reset([20]);
    expect(average.push(10)).toBe(15);
    average.reset();
    expect(average.push(10)).toBe(5);
  });

  // A running total would never recover: NaN - NaN and Infinity - Infinity are both NaN.
  it.each([NaN, Infinity])('recovers once %d is out of range', (bad) => {
    const average = new MovingAverage(3);
    expect(pushAll(average, [bad, 1, 1, 1])).toEqual([bad, bad, bad, 1]);
  });

  it('flush() and dispose() forget the initial values too', () => {
    const average = new MovingAverage(5, [0, 0]);
    average.flush();
    expect(average.push(10)).toBe(10);
    average.dispose();
    expect(average.push(4)).toBe(4);
  });
});
