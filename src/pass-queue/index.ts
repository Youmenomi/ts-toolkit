export enum PassKind {
  /** Released strictly in the order the passes were asked for. */
  Law,
  /** Consecutive Chaos passes form one group and may be released in any order within it. */
  Chaos,
}

type PassGroup = {
  kind: PassKind;
  pending: Set<Pass>;
  /** In arrival order. */
  arrived: Set<Pass>;
};

export type Pass = {
  readonly group: PassGroup;
  readonly released: Promise<void>;
  readonly release: () => void;
};

/**
 * Lets requests run concurrently while their results are handled in request order.
 *
 * Every pass must be checked eventually, also when the request fails; otherwise everything behind
 * it keeps waiting. `run()` takes care of that.
 */
export class PassQueue {
  protected groups: PassGroup[] = [];
  /** Index of the group whose turn it is. Moving an index is O(1); shifting the array is not. */
  protected head = 0;

  /** Take a place in the queue. Call this when sending the request. */
  askPass(kind = PassKind.Law): Pass {
    let group = this.groups.at(-1);
    if (!group || kind === PassKind.Law || group.kind === PassKind.Law) {
      group = { kind, pending: new Set(), arrived: new Set() };
      this.groups.push(group);
    }
    let release!: () => void;
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    const pass: Pass = { group, released, release };
    group.pending.add(pass);
    return pass;
  }

  /** Wait for your turn. Call this when the response has arrived. */
  checkPass(pass: Pass): Promise<void> {
    const { group } = pass;
    if (group.pending.has(pass) && !group.arrived.has(pass)) {
      group.arrived.add(pass);
      // Deferred so the caller can attach to `released` first. Otherwise passes that were already
      // waiting would run their continuation before this one.
      queueMicrotask(() => this.advance());
    }
    return pass.released;
  }

  /**
   * Run a task right away, and settle with its outcome once it is this task's turn.
   * Never settles if the queue is flushed first.
   */
  async run<T>(task: () => T | Promise<T>, kind?: PassKind): Promise<T> {
    const pass = this.askPass(kind);
    try {
      return await task();
    } finally {
      await this.checkPass(pass);
    }
  }

  get isIdle() {
    return this.head >= this.groups.length;
  }

  /**
   * Drop everything asked for so far. Those passes are never released, so whatever was waiting
   * for them (including `run()`) never settles and their late results are discarded.
   */
  flush() {
    this.groups = [];
    this.head = 0;
  }

  dispose() {
    this.flush();
  }

  protected advance() {
    while (this.head < this.groups.length) {
      const group = this.groups[this.head];
      for (const pass of group.arrived) {
        group.pending.delete(pass);
        pass.release();
      }
      group.arrived.clear();
      if (group.pending.size > 0) break;
      this.head++;
    }
    if (this.head >= this.groups.length) {
      this.groups = [];
      this.head = 0;
    } else if (this.head >= 1024 && this.head * 2 >= this.groups.length) {
      // Under constant load the queue never empties; drop the finished half now and then.
      this.groups.splice(0, this.head);
      this.head = 0;
    }
  }
}
