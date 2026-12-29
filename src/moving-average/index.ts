/** The average of the latest values, to smooth out numbers that jump around. */
export class MovingAverage {
  protected values: number[] = [];

  /**
   * @param size How many of the latest values count.
   * @param initial Values to start with, so that the first few pushed ones do not weigh too much.
   */
  constructor(
    protected size = 10,
    protected initial: readonly number[] = [],
  ) {
    this.reset();
  }

  /** Adds a value and returns the average, including that value. */
  push(value: number) {
    this.values.push(value);
    if (this.values.length > this.size) this.values.shift();
    return this.values.reduce((sum, v) => sum + v, 0) / this.values.length;
  }

  /** Starts over with the given values, or else with those given to the constructor. */
  reset(initial: readonly number[] = this.initial) {
    this.values = initial.slice(-this.size);
  }

  /** Forgets every value, including the initial ones. */
  flush() {
    this.values = [];
  }

  dispose() {
    this.flush();
  }
}
