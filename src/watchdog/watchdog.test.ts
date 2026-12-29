import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { Watchdog } from '.';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

function setup() {
  const log: string[] = [];
  const hooks = { onWarn: () => {}, onDead: () => {} };
  const dog = new Watchdog({
    warnline: 100,
    deadline: 20,
    onWarn: () => {
      log.push('warn');
      hooks.onWarn();
    },
    onDead: () => {
      log.push('dead');
      hooks.onDead();
    },
  });
  return { dog, log, hooks };
}

it('stays quiet as long as it is kicked', () => {
  const { dog, log } = setup();
  dog.start();
  for (let i = 0; i < 5; i++) {
    vi.advanceTimersByTime(99);
    dog.kick();
  }
  expect(log).toEqual([]);
  expect(dog.status).toBe('watching');
});

it('warns, then gives up and stops by itself', () => {
  const { dog, log } = setup();
  dog.start();
  vi.advanceTimersByTime(100);
  expect([log, dog.status]).toEqual([['warn'], 'warned']);
  vi.advanceTimersByTime(20);
  expect([log, dog.status]).toEqual([['warn', 'dead'], 'stopped']);
  dog.kick();
  vi.advanceTimersByTime(500);
  expect(log).toEqual(['warn', 'dead']);
  dog.start();
  vi.advanceTimersByTime(100);
  expect(log).toEqual(['warn', 'dead', 'warn']);
});

it('goes back to watching when kicked after the warning', () => {
  const { dog, log } = setup();
  dog.start();
  vi.advanceTimersByTime(119);
  dog.kick();
  vi.advanceTimersByTime(99);
  expect([log, dog.status]).toEqual([['warn'], 'watching']);
  vi.advanceTimersByTime(1);
  expect(log).toEqual(['warn', 'warn']);
});

it('can be stopped at any time', () => {
  const { dog, log } = setup();
  dog.stop();
  dog.kick();
  dog.start();
  dog.stop();
  dog.start();
  vi.advanceTimersByTime(100);
  dog.stop();
  dog.stop();
  vi.advanceTimersByTime(500);
  expect(log).toEqual(['warn']);
});

it('can be kicked or stopped from its own callbacks', () => {
  const { dog, log, hooks } = setup();
  hooks.onWarn = () => {
    dog.kick();
  };
  dog.start();
  vi.advanceTimersByTime(200);
  expect([log, dog.status]).toEqual([['warn', 'warn'], 'watching']);
  hooks.onWarn = () => {
    dog.stop();
  };
  vi.advanceTimersByTime(500);
  expect([log.length, dog.status]).toEqual([3, 'stopped']);
  // Such as after reconnecting at once.
  hooks.onWarn = () => {};
  hooks.onDead = () => {
    dog.start();
  };
  dog.start();
  vi.advanceTimersByTime(120);
  expect([log.at(-1), dog.status]).toEqual(['dead', 'watching']);
});

it('still gives up when onWarn throws', () => {
  const { dog, log, hooks } = setup();
  hooks.onWarn = () => {
    throw new Error('ping failed');
  };
  dog.start();
  expect(() => vi.advanceTimersByTime(100)).toThrow('ping failed');
  vi.advanceTimersByTime(20);
  expect(log).toEqual(['warn', 'dead']);
});

it('refuses to start twice', () => {
  const { dog } = setup();
  dog.start();
  expect(() => {
    dog.start();
  }).toThrow("already 'watching'");
});
