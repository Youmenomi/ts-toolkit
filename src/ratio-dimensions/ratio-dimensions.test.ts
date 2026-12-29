import { describe, expect, it } from 'vitest';

import { calculateDimensionsByRatios } from '.';

const atLeast40 = (value: number) => Math.max(value, 40);

describe('calculateDimensionsByRatios', () => {
  it('enlarges small parts and takes the difference from the larger ones', () => {
    expect(
      calculateDimensionsByRatios([0.02, 0.03, 0.95], 300, atLeast40),
    ).toEqual([40, 40, 220]);
  });

  it('shares the difference among the other parts by their ratio', () => {
    const parts = calculateDimensionsByRatios(
      [0.57, 0.38, 0.05],
      300,
      atLeast40,
    );
    expect(parts.map((value) => Math.round(value * 1e6) / 1e6)).toEqual([
      156, 104, 40,
    ]);
  });

  it('follows the ratios when every part is large enough', () => {
    const parts = calculateDimensionsByRatios(
      [0.5, 0.25, 0.25],
      400,
      atLeast40,
    );
    expect(parts).toEqual([200, 100, 100]);
  });

  it('lets adjustMinimum hide empty parts', () => {
    const parts = calculateDimensionsByRatios([0.99, 0.01, 0], 300, (value) =>
      value === 0 ? 0 : atLeast40(value),
    );
    expect(parts).toEqual([260, 40, 0]);
  });

  it('leaves the largest part whatever remains when there is not enough room', () => {
    expect(
      calculateDimensionsByRatios([0.3, 0.3, 0.4], 100, atLeast40),
    ).toEqual([40, 40, 20]);
  });

  it('has nothing to give the last part when every ratio is 0', () => {
    expect(calculateDimensionsByRatios([0, 0, 0], 300, atLeast40)).toEqual([
      40, 40, 0,
    ]);
    expect(
      calculateDimensionsByRatios([0, 0, 0], 300, (value) =>
        value === 0 ? 0 : atLeast40(value),
      ),
    ).toEqual([0, 0, 0]);
    expect(calculateDimensionsByRatios([], 300, atLeast40)).toEqual([]);
  });
});
