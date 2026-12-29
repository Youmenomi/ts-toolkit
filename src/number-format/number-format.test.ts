import { describe, expect, it } from 'vitest';

import { formatEnCompactNumber, getCurrencyFormat, numberFormat } from '.';

const MONEY = {
  locale: 'en-US',
  roundingMode: 'trunc',
  fractionDigits: 2,
} as const;
const money = (value: number) => numberFormat(value, MONEY);

describe('numberFormat', () => {
  it('truncates every amount from 0.00 to 100.00 without losing a cent', () => {
    for (let cents = 0; cents <= 10000; cents++) {
      expect(money(cents / 100)).toBe(String(cents / 100));
    }
    expect(money(-1.239)).toBe('-1.23');
    expect(money(1234567.891)).toBe('1,234,567.89');
  });

  it('pads fractions and integers on request', () => {
    expect(numberFormat(5, { ...MONEY, padFractionZeros: true })).toBe('5.00');
    expect(numberFormat(7, { locale: 'en-US', integerDigits: 3 })).toBe('007');
  });

  it('keeps every digit when no fraction limit is given', () => {
    expect(numberFormat(0.123456789, { locale: 'en-US' })).toBe('0.123456789');
    expect(
      numberFormat(0.123456789, { locale: 'en-US', padFractionZeros: true }),
    ).toBe('0.123');
  });

  it('shortens with the units of the locale', () => {
    const options = { compact: true, fractionDigits: 1 };
    expect(numberFormat(1234567, { ...options, locale: 'en-US' })).toBe('1.2M');
    expect(numberFormat(1234567, { ...options, locale: 'zh-TW' })).toBe(
      '123.5萬',
    );
  });

  it('shows the currency', () => {
    expect(numberFormat(5.5, { ...MONEY, currency: 'USD' })).toBe('$5.5');
  });
});

describe('getCurrencyFormat', () => {
  it('adds the symbol where the locale puts it', () => {
    expect(getCurrencyFormat({ currency: 'TWD' })('1.2K')).toBe('NT$1.2K');
    expect(getCurrencyFormat({ currency: 'EUR', locale: 'de-DE' })('1,2')).toBe(
      '1,2\u00A0€',
    );
  });

  it('lets the spacing be chosen', () => {
    const format = (spacing: 'nbsp' | 'space' | 'none', locale?: string) =>
      getCurrencyFormat({ currency: 'EUR', spacing, locale })('5');
    expect(format('space')).toBe('€ 5');
    expect(format('nbsp')).toBe('€\u00A05');
    expect(format('none', 'de-DE')).toBe('5€');
  });

  // en-US: -$5, nl-NL: $ -5, de-CH: $-5, de-DE: -5 $, sv-SE has its own minus sign.
  it.each(['en-US', 'zh-TW', 'nl-NL', 'de-CH', 'de-DE', 'sv-SE', 'fa-IR'])(
    'puts the minus sign where %s does',
    (locale) => {
      const options = { locale, fractionDigits: 2 };
      for (const currency of ['USD', 'TWD'])
        expect(
          getCurrencyFormat({ currency, locale })(numberFormat(-5.5, options)),
        ).toBe(numberFormat(-5.5, { ...options, currency }));
    },
  );

  it('keeps the minus sign in place when the spacing is changed', () => {
    const format = (locale: string) =>
      getCurrencyFormat({ currency: 'EUR', spacing: 'space', locale })('-5');
    expect(['en-US', 'nl-NL', 'de-DE'].map(format)).toEqual([
      '-€ 5',
      '€ -5',
      '-5 €',
    ]);
  });
});

describe('formatEnCompactNumber', () => {
  it.each([
    [0.5, '0.5'],
    [999, '999'],
    [1000, '1K'],
    [1150, '1.15K'],
    [2.5e6, '2.5M'],
    [3e9, '3B'],
    [1e12, '1T'],
    [5e15, '5,000T'],
    [-999, '-999'],
    [-1000, '-1K'],
    [-1500, '-1.5K'],
    [-2e6, '-2M'],
  ])('formats %d as %s', (value, text) => {
    expect(formatEnCompactNumber(value, money)).toBe(text);
  });

  it('moves on to the next unit when rounding reaches 1000', () => {
    const round = (value: number) =>
      numberFormat(value, { locale: 'en-US', fractionDigits: 1 });
    const texts = [999.99, 999_949, 999_999, -999_999, 999_999_999, 999.99e12];
    expect(texts.map((n) => formatEnCompactNumber(n, round))).toEqual([
      '1K',
      '999.9K',
      '1M',
      '-1M',
      '1B',
      '1,000T',
    ]);
    // Truncating never reaches 1000, so nothing changes there.
    expect(formatEnCompactNumber(999_999, money)).toBe('999.99K');
  });
});
