export interface SelectionLimit<T> {
  /** The options that count together. */
  options: readonly T[];
  /** How many of them may be selected, 1 by default: they exclude each other. */
  max?: number;
}

type OptionOf<TLimit extends SelectionLimit<unknown>> =
  TLimit['options'][number];

/**
 * The first limit that would be exceeded by adding options to a selection, or `undefined` when they
 * can be added. Only looks at limits that the added options are part of.
 *
 * @param selected What is selected now.
 * @param adding What is about to be selected. Options that are selected already do not count twice.
 */
export function findExceededLimit<const TLimit extends SelectionLimit<unknown>>(
  limits: readonly TLimit[],
  selected: readonly OptionOf<TLimit>[] | ReadonlySet<OptionOf<TLimit>>,
  adding: readonly OptionOf<TLimit>[] | ReadonlySet<OptionOf<TLimit>>,
) {
  const added = new Set<unknown>(adding);
  const all = new Set<unknown>([...selected, ...added]);
  return limits.find(({ options, max = 1 }) => {
    const group = [...new Set(options)];
    return (
      group.some((option) => added.has(option)) &&
      group.filter((option) => all.has(option)).length > max
    );
  });
}
