import { describe, expect, it } from 'vitest';

import { type Pass, PassKind, PassQueue } from '.';

const tick = () => new Promise((r) => setTimeout(r, 1));

function setup() {
  const queue = new PassQueue();
  const out: string[] = [];
  const check = (name: string, pass: Pass) => {
    void queue.checkPass(pass).then(() => out.push(name));
    return tick();
  };
  return { queue, out, check };
}

describe('PassQueue', () => {
  it('releases Law passes in request order, whatever order they arrive in', async () => {
    const { queue, out, check } = setup();
    const [a, b, c] = [queue.askPass(), queue.askPass(), queue.askPass()];
    await check('c', c);
    await check('b', b);
    expect(out).toEqual([]);
    expect(queue.isIdle).toBe(false);
    await check('a', a);
    expect(out).toEqual(['a', 'b', 'c']);
    expect(queue.isIdle).toBe(true);
  });

  it('releases Chaos passes in arrival order, but keeps them behind earlier passes', async () => {
    const { queue, out, check } = setup();
    const law = queue.askPass();
    const [a, b] = [
      queue.askPass(PassKind.Chaos),
      queue.askPass(PassKind.Chaos),
    ];
    const last = queue.askPass();
    await check('last', last);
    await check('b', b);
    await check('a', a);
    expect(out).toEqual([]);
    await check('law', law);
    expect(out).toEqual(['law', 'b', 'a', 'last']);
  });

  it('advances only once when Chaos passes arrive at the same moment', async () => {
    const { queue, out, check } = setup();
    const [a, b] = [
      queue.askPass(PassKind.Chaos),
      queue.askPass(PassKind.Chaos),
    ];
    const [c, d] = [queue.askPass(), queue.askPass()];
    await Promise.all([check('a', a), check('b', b)]);
    await check('d', d);
    expect(out).toEqual(['a', 'b']);
    await check('c', c);
    expect(out).toEqual(['a', 'b', 'c', 'd']);
  });

  it('tolerates checking the same pass twice', async () => {
    const { queue, out, check } = setup();
    const [a, b, c] = [queue.askPass(), queue.askPass(), queue.askPass()];
    await Promise.all([check('a', a), check('a2', a)]);
    await check('c', c);
    await check('b', b);
    expect(out).toEqual(['a', 'a2', 'b', 'c']);
  });

  // Releasing them instead would let answers from before the flush, such as the previous game
  // round, run on.
  it('drops every pass asked before a flush, without disturbing the new queue', async () => {
    const { queue, out, check } = setup();
    const old = queue.askPass();
    await check('waiting', queue.askPass());
    const running = queue.run(() => 'run').then((v) => out.push(v));
    queue.dispose();
    expect(queue.isIdle).toBe(true);
    const [c, d] = [queue.askPass(), queue.askPass()];
    await check('old', old);
    await check('d', d);
    expect(out).toEqual([]);
    await check('c', c);
    await Promise.race([running, tick()]);
    expect(out).toEqual(['c', 'd']);
  });

  it('handles a long backlog without recursion or quadratic work', async () => {
    const queue = new PassQueue();
    const passes = Array.from({ length: 100_000 }, () => queue.askPass());
    let released = 0;
    for (const pass of [...passes].reverse())
      void queue.checkPass(pass).then(() => released++);
    const started = performance.now();
    await queue.checkPass(passes[0]);
    await tick();
    expect(released).toBe(passes.length);
    expect(queue.isIdle).toBe(true);
    // Far above what it takes, even on a busy machine, and far below what quadratic work takes.
    expect(performance.now() - started).toBeLessThan(5000);
  });

  it('does not keep finished groups forever under constant load', async () => {
    class Inspectable extends PassQueue {
      get length() {
        return this.groups.length;
      }
    }
    const queue = new Inspectable();
    let previous = queue.askPass();
    for (let i = 0; i < 20_000; i++) {
      const next = queue.askPass();
      await queue.checkPass(previous);
      previous = next;
    }
    expect(queue.isIdle).toBe(false);
    expect(queue.length).toBeLessThan(4096);
  });

  it('run() keeps the order and does not block the queue on failure', async () => {
    const queue = new PassQueue();
    const out: string[] = [];
    const slow = queue
      .run(async () => {
        await tick();
        throw new Error('offline');
      })
      .catch(() => out.push('slow failed'));
    const broken = queue
      .run(() => {
        throw new Error('sync');
      })
      .catch(() => out.push('broken'));
    const fast = queue.run(() => 'fast').then((v) => out.push(v));
    await Promise.all([slow, broken, fast]);
    expect(out).toEqual(['slow failed', 'broken', 'fast']);
  });

  // Skipping it would break the order. Time limits belong to the request itself.
  it('waits for the first request, and moves on once that times out', async () => {
    const queue = new PassQueue();
    const out: string[] = [];
    let timeOut!: () => void;
    const slow = queue
      .run(
        () =>
          new Promise<never>((_, reject) => {
            timeOut = () => reject(new Error('timeout'));
          }),
      )
      .catch(() => out.push('timed out'));
    const next = queue.run(() => 'next').then((v) => out.push(v));
    await tick();
    expect(out).toEqual([]);
    timeOut();
    await Promise.all([slow, next]);
    expect(out).toEqual(['timed out', 'next']);
  });
});
