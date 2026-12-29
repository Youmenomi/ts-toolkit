import { memoize } from '../decorate-kit/memo/wrapper';

export type NumberRoundingMode =
  | 'ceil'
  | 'floor'
  | 'expand'
  | 'trunc'
  | 'halfCeil'
  | 'halfFloor'
  | 'halfExpand'
  | 'halfTrunc'
  | 'halfEven';

export interface NumberFormatOptions {
  locale: string;
  roundingMode?: NumberRoundingMode;
  fractionDigits?: number;
  /** Keep trailing zeros up to `fractionDigits`. */
  padFractionZeros?: boolean;
  integerDigits?: number;
  /** Shorten with the units of the locale, such as `1.2M` or `123.5萬`. */
  compact?: boolean;
  currency?: string;
}

// Creating an Intl.NumberFormat is far more expensive than using one, so formatters are reused.
const getNumberFormat = memoize(
  (options: NumberFormatOptions) => {
    const {
      locale,
      roundingMode,
      fractionDigits,
      padFractionZeros = false,
      integerDigits,
      compact = false,
      currency,
    } = options;

    const intlOptions: Intl.NumberFormatOptions & {
      roundingMode?: NumberRoundingMode;
    } = {};

    if (roundingMode) intlOptions.roundingMode = roundingMode;

    if (fractionDigits !== undefined) {
      intlOptions.minimumFractionDigits = padFractionZeros ? fractionDigits : 0;
      intlOptions.maximumFractionDigits = fractionDigits;
    } else if (!padFractionZeros) {
      intlOptions.minimumSignificantDigits = 1;
      intlOptions.maximumSignificantDigits = 21;
    }

    if (integerDigits !== undefined) {
      intlOptions.minimumIntegerDigits = integerDigits;
    }

    if (compact) {
      intlOptions.notation = 'compact';
      intlOptions.compactDisplay = 'short';
    }

    if (currency) {
      intlOptions.style = 'currency';
      intlOptions.currency = currency;
    }

    return new Intl.NumberFormat(locale, intlOptions);
  },
  { keygen: ([options]) => JSON.stringify(options) },
);

export function numberFormat(value: number, options: NumberFormatOptions) {
  return getNumberFormat(options).format(value);
}

const PLACEHOLDER = '{0}';

/** Keep what two formatted amounts have in common, and put a placeholder where they differ. */
function createCurrencyTemplate(a: string, b: string) {
  let start = 0;
  while (start < a.length && a[start] === b[start]) start++;
  let end = 0;
  while (end < a.length - start && a.at(-1 - end) === b.at(-1 - end)) end++;
  return a.slice(0, start) + PLACEHOLDER + a.slice(a.length - end);
}

export type CurrencyFormatOptions = {
  currency: string;
  /** What to put between the symbol and the amount. Defaults to what the locale uses. */
  spacing?: 'nbsp' | 'space' | 'none';
  locale?: string;
};

// Some locales use U+2212 instead of a hyphen, or add invisible marks for the text direction.
const LEADING_MINUS = /^[\u061C\u200E\u200F]*[-\u2212][\u061C\u200E\u200F]*/;
const TRAILING_MINUS = /[-\u2212\u061C\u200E\u200F]*$/;

/** Change the space between the symbol and the amount. A minus stays next to the amount. */
function setSpacing(template: string, space: string) {
  const [prefix, suffix] = template.replace(/\s/g, '').split(PLACEHOLDER);
  const symbol = prefix.replace(TRAILING_MINUS, '');
  const minus = prefix.slice(symbol.length);
  return (
    (symbol && symbol + space) +
    minus +
    PLACEHOLDER +
    (suffix && space + suffix)
  );
}

const SPACES = { nbsp: '\u00A0', space: '\u0020', none: '' };

/**
 * Get a function that adds the currency symbol to an amount that is already formatted, which
 * `Intl.NumberFormat` cannot do because it only takes numbers.
 */
export const getCurrencyFormat = memoize(
  (options: CurrencyFormatOptions) => {
    const { currency, spacing, locale = 'en-US' } = options;
    const formatter = new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    });
    const getTemplate = (a: number, b: number) => {
      const template = createCurrencyTemplate(
        formatter.format(a),
        formatter.format(b),
      );
      return spacing ? setSpacing(template, SPACES[spacing]) : template;
    };
    const positive = getTemplate(0, 1);
    const negative = getTemplate(-1, -2);
    return (value: string) => {
      const amount = value.replace(LEADING_MINUS, '');
      const template = amount === value ? positive : negative;
      return template.replace(PLACEHOLDER, amount);
    };
  },
  { keygen: ([options]) => JSON.stringify(options) },
);

const COMPACT_UNITS = [
  { value: 1e12, symbol: 'T' },
  { value: 1e9, symbol: 'B' },
  { value: 1e6, symbol: 'M' },
  { value: 1e3, symbol: 'K' },
];

/** Shorten with K, M, B and T whatever the locale is. */
export function formatEnCompactNumber(
  num: number,
  format: (value: number) => string,
) {
  const index = COMPACT_UNITS.findIndex(({ value }) => Math.abs(num) >= value);
  const unit = COMPACT_UNITS[index];
  const text = format(unit ? num / unit.value : num);
  // `format` may round up to 1000, such as 999,999 to `1,000K`. That is one of the next unit: `1M`.
  const nextUnit = unit ? COMPACT_UNITS[index - 1] : COMPACT_UNITS.at(-1);
  if (nextUnit && text === format(Math.sign(num) * 1000))
    return format(Math.sign(num)) + nextUnit.symbol;
  return unit ? text + unit.symbol : text;
}
