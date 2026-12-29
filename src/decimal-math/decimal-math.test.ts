import { describe, expect, it } from 'vitest';

import {
  countDigits,
  divide,
  exchangeCurrency,
  minus,
  mod,
  plus,
  retainTopDigits,
  round,
  roundDown,
  roundUp,
  times,
} from '.';

describe('decimal-math', () => {
  it('does not leak binary floating point errors', () => {
    expect(plus(0.1, 0.2)).toBe(0.3);
    expect(minus(0.3, 0.1)).toBe(0.2);
    expect(times(1.1, 3)).toBe(3.3);
    expect(divide(0.3, 0.1)).toBe(3);
    expect(mod(0.3, 0.1)).toBe(0);
    expect(exchangeCurrency(100, 1, 32.15)).toBe(3215);
  });

  it('rounds decimals as written', () => {
    expect(round(1.005)).toBe(1.01);
    expect(roundDown(4.35)).toBe(4.35);
    expect(roundDown(-1.239)).toBe(-1.23);
    expect(roundUp(1.231)).toBe(1.24);
    expect(roundUp(1.2, 0)).toBe(2);
  });

  it('rounds products and quotients half up unless told otherwise', () => {
    expect(times(1.5, 0.35, 2)).toBe(0.53);
    expect(times(1.5, 0.35, 2, 0)).toBe(0.52);
    expect(divide(2, 3, 2)).toBe(0.67);
    expect(divide(2, 3, 2, 0)).toBe(0.66);
  });

  it('counts the digits of the integer part', () => {
    expect([0, 0.5, 12.9, -120].map(countDigits)).toEqual([1, 1, 2, 3]);
  });

  it('keeps the leading digits and drops the rest', () => {
    expect(retainTopDigits(12345)).toBe(12300);
    expect(retainTopDigits(-12345)).toBe(-12300);
    expect(retainTopDigits(12345, 1)).toBe(10000);
    expect(retainTopDigits(999)).toBe(999);
    expect(retainTopDigits(0.5)).toBe(0.5);
    expect(retainTopDigits(0)).toBe(0);
  });
});
