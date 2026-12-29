import { describe, expect, it } from 'vitest';

import { MovingAverage } from '../moving-average';
import { TriggerGate } from '.';

/** `1` for a match and `0` for a miss. Returns the same for open and closed. */
const push = (gate: TriggerGate, matches: string) =>
  [...matches].map((match) => (gate.push(match === '1') ? 1 : 0)).join('');

describe('TriggerGate', () => {
  it('opens once there are enough points', () => {
    expect(push(new TriggerGate(3), '111')).toBe('001');
  });

  it('needs 10 points by default', () => {
    expect(push(new TriggerGate(), '1111111111')).toBe('0000000001');
  });

  it('loses a point on a miss instead of starting over', () => {
    expect(push(new TriggerGate(3), '11011')).toBe('00001');
  });

  it('does not open when matches and misses alternate', () => {
    expect(push(new TriggerGate(3), '10'.repeat(20))).not.toContain('1');
  });

  it('takes away as many points as asked, but never goes below 0', () => {
    const gate = new TriggerGate(3, 5);
    expect(push(gate, '110111')).toBe('000001');
  });

  it('stays open while the condition holds, and closes on the first miss', () => {
    expect(push(new TriggerGate(3), '11111101')).toBe('00111101');
  });

  it('starts over after reset()', () => {
    const gate = new TriggerGate(2);
    push(gate, '11');
    gate.reset();
    expect(push(gate, '11')).toBe('01');
  });

  // The way a video player picks its quality, see the README.
  it('ignores a short drop of a smoothed value, but not a lasting one', () => {
    const secondsUntilSwitch = (fps: number[]) => {
      const average = new MovingAverage(10, Array<number>(10).fill(30));
      const gate = new TriggerGate(10);
      const index = fps.findIndex((v) => gate.push(average.push(v) < 25.5));
      return index < 0 ? null : index + 1;
    };
    const steady = Array<number>(30).fill(30);
    expect(secondsUntilSwitch([5, 5, ...steady])).toBeNull();
    expect(secondsUntilSwitch(Array<number>(30).fill(10))).toBe(12);
  });
});
