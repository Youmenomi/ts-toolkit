/**
 * Opens once a condition has held often enough. Every match adds a point and every miss takes some
 * away, so a short interruption does not start the count over.
 */
export class TriggerGate {
  protected points = 0;

  /**
   * @param full Points needed to open.
   * @param decay Points taken away by a miss.
   */
  constructor(
    protected full = 10,
    protected decay = 1,
  ) {}

  /** Reports whether the condition holds this time. Returns whether the gate is open. */
  push(matched: boolean) {
    // Limited to `full`, so that a miss closes the gate however long it has been open.
    this.points = matched
      ? Math.min(this.full, this.points + 1)
      : Math.max(0, this.points - this.decay);
    return this.points >= this.full;
  }

  /** Back to no points. Call this after acting on an open gate. */
  reset() {
    this.points = 0;
  }
}
