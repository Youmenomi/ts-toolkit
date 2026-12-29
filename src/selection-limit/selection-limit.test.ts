import { describe, expect, it } from 'vitest';

import { findExceededLimit } from '.';

const size = { options: ['big', 'small'], message: 'big or small' } as const;
const winner = {
  options: ['no1', 'no2', 'no3', 'no4'],
  max: 3,
  message: 'at most 3',
} as const;
const limits = [size, winner];

describe('findExceededLimit', () => {
  it('lets only one of the options be selected by default', () => {
    expect(findExceededLimit(limits, ['big'], ['small'])).toBe(size);
    expect(findExceededLimit(limits, [], ['small'])).toBeUndefined();
  });

  it('allows up to `max` options', () => {
    expect(findExceededLimit(limits, ['no1', 'no2'], ['no3'])).toBeUndefined();
    expect(findExceededLimit(limits, ['no1', 'no2', 'no3'], ['no4'])).toBe(
      winner,
    );
  });

  it('does not count an option that is selected already', () => {
    expect(findExceededLimit(limits, ['big'], ['big'])).toBeUndefined();
    expect(
      findExceededLimit(limits, ['no1', 'no2', 'no3'], ['no3']),
    ).toBeUndefined();
  });

  it('checks options that are added together against each other', () => {
    expect(findExceededLimit(limits, [], ['big', 'small'])).toBe(size);
    expect(findExceededLimit(limits, ['no1', 'no2'], ['no3', 'no4'])).toBe(
      winner,
    );
  });

  it('does not let one group count towards another', () => {
    expect(
      findExceededLimit(limits, ['big', 'no1', 'no2'], ['no3']),
    ).toBeUndefined();
  });

  it('ignores limits that the added options have nothing to do with', () => {
    expect(
      findExceededLimit(limits, ['big', 'small'], ['no1']),
    ).toBeUndefined();
  });

  it('returns the first of several exceeded limits', () => {
    expect(
      findExceededLimit(limits, ['no1', 'no2', 'no3', 'big'], ['no4', 'small']),
    ).toBe(size);
  });

  it('accepts sets, and options listed twice', () => {
    const twice = { options: ['a', 'a', 'b'] };
    expect(
      findExceededLimit([twice], new Set<string>(), new Set(['a'])),
    ).toBeUndefined();
    expect(findExceededLimit([twice], new Set(['a']), new Set(['b']))).toBe(
      twice,
    );
  });

  it('knows the options and the extra fields of the limits', () => {
    // @ts-expect-error A misspelled option.
    expect(findExceededLimit(limits, ['big'], ['smal'])).toBeUndefined();
    expect(findExceededLimit(limits, ['big'], ['small'])?.message).toBe(
      'big or small',
    );
  });
});
