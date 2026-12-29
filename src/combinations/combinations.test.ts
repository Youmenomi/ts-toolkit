import { describe, expect, it } from 'vitest';

import {
  combinations,
  countCombinations,
  countPermutations,
  permutations,
} from '.';

const range = (length: number) => Array.from({ length }, (_, i) => i + 1);

describe('combinations', () => {
  it('lists every pick once, in the order of the items', () => {
    expect(combinations([1, 2, 4], 2)).toEqual([
      [1, 2],
      [1, 4],
      [2, 4],
    ]);
    expect(combinations([4, 1, 2], 2)).toEqual([
      [4, 1],
      [4, 2],
      [1, 2],
    ]);
  });

  it('puts the fixed items first, and does not pick them again', () => {
    const expected = [
      [3, 1],
      [3, 2],
    ];
    expect(combinations([1, 2], 2, [3])).toEqual(expected);
    expect(combinations([1, 2, 3], 2, [3])).toEqual(expected);
  });
});

describe('permutations', () => {
  it('lists every order', () => {
    expect(permutations([1, 2, 4], 2)).toEqual([
      [1, 2],
      [1, 4],
      [2, 1],
      [2, 4],
      [4, 1],
      [4, 2],
    ]);
  });

  it('keeps the fixed items in the first places', () => {
    expect(permutations([1, 2, 3], 3, [3])).toEqual([
      [3, 1, 2],
      [3, 2, 1],
    ]);
  });
});

describe.each([
  { list: combinations, count: countCombinations },
  { list: permutations, count: countPermutations },
])('$list.name and $count.name', ({ list, count }) => {
  it('agree, and nothing is listed twice', () => {
    for (let total = 0; total <= 7; total++) {
      for (let size = 0; size <= 8; size++) {
        const results = list(range(total), size);
        expect(results).toHaveLength(count(total, size));
        expect(new Set(results.map(String)).size).toBe(results.length);
        for (const result of results) {
          expect(new Set(result).size).toBe(size);
        }
      }
    }
  });

  it('give nothing when there are too few or too many items', () => {
    expect(list([1, 2], 3)).toEqual([]);
    expect(list([1, 2], 1, [3, 4])).toEqual([]);
    expect(list([1], 3, [3])).toEqual([]);
  });

  it('leave the given arrays alone, and share nothing between results', () => {
    const items = [1, 2, 3];
    const fixed = [3];
    const [first, second] = list(items, 2, fixed);
    first.push(9);
    expect(second).toEqual([3, 2]);
    expect([items, fixed]).toEqual([[1, 2, 3], [3]]);
  });

  it.each([-1, 1.5, NaN])('reject a size of %d', (size) => {
    expect(() => list([1, 2], size)).toThrow(RangeError);
    expect(() => count(2, size)).toThrow(RangeError);
  });
});

describe('counting', () => {
  it('is exact where listing would be out of the question', () => {
    expect(countCombinations(49, 6)).toBe(13983816);
    expect(countCombinations(52, 5)).toBe(2598960);
    expect(countCombinations(50, 47)).toBe(19600);
    expect(countPermutations(10, 3)).toBe(720);
  });
});
