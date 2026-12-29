import { Big } from 'big.js';

/** 0: toward zero, 1: half away from zero, 2: half to even, 3: away from zero (as in big.js). */
export type RoundingMode = 0 | 1 | 2 | 3;

/** 無條件進位 */
export function roundUp(num: number, digits = 2) {
  return Big(num).round(digits, Big.roundUp).toNumber();
}

/** 無條件捨去 */
export function roundDown(num: number, digits = 2) {
  return Big(num).round(digits, Big.roundDown).toNumber();
}

/** 四捨五入 */
export function round(num: number, digits = 2) {
  return Big(num).round(digits, Big.roundHalfUp).toNumber();
}

/** 乘 */
export function times(
  left: number,
  right: number,
  digits?: number,
  roundMode: RoundingMode = Big.roundHalfUp,
) {
  const result = new Big(left).times(right);
  return (
    digits === undefined ? result : result.round(digits, roundMode)
  ).toNumber();
}

/** 除 */
export function divide(
  left: number,
  right: number,
  digits?: number,
  roundMode: RoundingMode = Big.roundHalfUp,
) {
  const result = new Big(left).div(right);
  return (
    digits === undefined ? result : result.round(digits, roundMode)
  ).toNumber();
}

/** 加 */
export function plus(left: number, right: number) {
  return new Big(left).plus(right).toNumber();
}

/** 減 */
export function minus(left: number, right: number) {
  return new Big(left).minus(right).toNumber();
}

/** 餘數 */
export function mod(left: number, right: number) {
  return new Big(left).mod(right).toNumber();
}

/** 匯率換算 */
export function exchangeCurrency(
  currValue: number,
  currRate: number,
  targetRate: number,
) {
  return new Big(currValue).times(targetRate).div(currRate).toNumber();
}

/** 計算整數部分的位數 */
export function countDigits(value: number) {
  return String(Math.floor(Math.abs(value))).length;
}

/** 保留最大 n 位數其他捨去 */
export function retainTopDigits(n: number, topDigits = 3) {
  if (n === 0) return 0;
  const abs = Math.abs(n);
  const digitCount = Math.floor(Math.log10(abs)) + (abs < 1 ? 2 : 1);
  const base = 10 ** (digitCount - topDigits);
  const result = times(divide(abs, base, 0, Big.roundDown), base);
  return n < 0 ? -result : result;
}
