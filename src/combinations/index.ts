function assertSize(size: number) {
  if (!Number.isInteger(size) || size < 0) {
    throw new RangeError(`Size must be an integer of at least 0, got ${size}`);
  }
}

/**
 * Every way to pick `size` items when the order does not matter.
 *
 * @param fixed Items that are part of every result. They come first and count towards `size`.
 */
export function combinations<T>(
  items: readonly T[],
  size: number,
  fixed: readonly T[] = [],
) {
  assertSize(size);
  const rest = items.filter((item) => !fixed.includes(item));
  const picked = [...fixed];
  const results: T[][] = [];

  const pick = (start: number) => {
    const missing = size - picked.length;
    if (missing === 0) results.push([...picked]);
    // Stops early where too few items are left to fill a result.
    for (let i = start; missing > 0 && i <= rest.length - missing; i++) {
      picked.push(rest[i]);
      pick(i + 1);
      picked.pop();
    }
  };
  pick(0);
  return results;
}

/**
 * Every way to pick `size` items when the order matters.
 *
 * @param fixed Items that take the first places in every result. They count towards `size`.
 */
export function permutations<T>(
  items: readonly T[],
  size: number,
  fixed: readonly T[] = [],
) {
  assertSize(size);
  const rest = items.filter((item) => !fixed.includes(item));
  if (size - fixed.length > rest.length) return [];
  const used = rest.map(() => false);
  const picked = [...fixed];
  const results: T[][] = [];

  const pick = () => {
    const missing = size - picked.length;
    if (missing === 0) results.push([...picked]);
    for (let i = 0; missing > 0 && i < rest.length; i++) {
      if (used[i]) continue;
      used[i] = true;
      picked.push(rest[i]);
      pick();
      picked.pop();
      used[i] = false;
    }
  };
  pick();
  return results;
}

/** How many results `combinations()` gives for `total` items, without listing them. */
export function countCombinations(total: number, size: number) {
  assertSize(total);
  assertSize(size);
  if (size > total) return 0;
  let count = 1;
  // Every step is itself a number of combinations, so the division leaves no remainder.
  for (let i = 1; i <= Math.min(size, total - size); i++) {
    count = (count * (total - i + 1)) / i;
  }
  return count;
}

/** How many results `permutations()` gives for `total` items, without listing them. */
export function countPermutations(total: number, size: number) {
  assertSize(total);
  assertSize(size);
  let count = 1;
  for (let i = 0; i < size; i++) count *= Math.max(0, total - i);
  return count;
}
