/**
 * Split `total` by `ratios`, letting `adjustMinimum` enlarge the parts that would be too small. The
 * larger parts give up the difference, so the parts still add up to `total`.
 *
 * The smallest part is settled first and the largest takes whatever is left, so the largest can end
 * up below the minimum when `total` is too small for every part.
 */
export function calculateDimensionsByRatios(
  ratios: number[],
  total: number,
  adjustMinimum: (value: number) => number,
): number[] {
  const dimensions = ratios.map((ratio) => total * ratio);
  if (dimensions.length <= 1) return dimensions;

  const index = dimensions.indexOf(Math.min(...dimensions));
  const smallest = adjustMinimum(dimensions[index]);
  dimensions.splice(index, 1);

  const rest = calculateDimensionsByRatios(
    getRatiosByDimensions(dimensions),
    total - smallest,
    adjustMinimum,
  );
  rest.splice(index, 0, smallest);
  return rest;
}

function getRatiosByDimensions(dimensions: number[]) {
  const total = dimensions.reduce((sum, value) => sum + value, 0);
  return dimensions.map((value) => (total > 0 ? value / total : 0));
}
