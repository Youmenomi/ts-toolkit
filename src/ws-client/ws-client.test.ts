import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { abortFunction, withAbort } from '../decorate-kit/abort';
import { WsClient, type WsClientOptions } from '.';

class FakeWebSocket extends EventTarget {
  static OPEN = 1;
  static all: FakeWebSocket[] = [];
  static get last() {
    return FakeWebSocket.all.at(-1)!;
  }
  readyState = 0;
  binaryType = 'blob';
  sent: unknown[] = [];

  constructor(readonly url: string) {
    super();
    if (url === 'bad') throw new SyntaxError('bad url');
    FakeWebSocket.all.push(this);
  }
  send(data: unknown) {
    if (data === 'refused') throw new Error('refused');
    this.sent.push(data);
  }
  close() {
    this.readyState = 2;
  }
  open() {
    this.readyState = 1;
    this.dispatchEvent(new Event('open'));
  }
  receive(data: unknown) {
    this.dispatchEvent(new MessageEvent('message', { data }));
  }
  lose(code = 1006, reason = '') {
    this.readyState = 3;
    this.dispatchEvent(Object.assign(new Event('close'), { code, reason }));
  }
}

const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers();
  FakeWebSocket.all = [];
  vi.stubGlobal('WebSocket', FakeWebSocket);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function setup(options: Partial<WsClientOptions<string, string>> = {}) {
  const client = new WsClient<string, string>({
    urlProvider: () => 'ws://test',
    codec: { encode: (text) => text, decode: (raw) => raw },
    ...options,
  });
  const states: string[] = [];
  const messages: string[] = [];
  client.onStateChange((state) => {
    states.push(state.state);
  });
  client.onMessage((message) => {
    messages.push(message);
  });
  const connect = async () => {
    const result = client.connect();
    await wait(0);
    FakeWebSocket.last.open();
    return result;
  };
  return { client, states, messages, connect };
}

describe('connect()', () => {
  it('opens a connection', async () => {
    const { client, states, connect } = setup({ binaryType: 'arraybuffer' });
    expect(client.state).toEqual({ state: 'IDLE' });
    expect(await connect()).toEqual({ ok: true });
    expect(states).toEqual(['CONNECTING', 'CONNECTED']);
    expect(FakeWebSocket.last.binaryType).toBe('arraybuffer');
  });

  it('refuses to connect twice', async () => {
    const { client, connect } = setup();
    const first = connect();
    await expect(client.connect()).rejects.toThrow('while CONNECTING');
    await first;
    await expect(client.connect()).rejects.toThrow('while CONNECTED');
  });

  it('tries once by default, and can be used again after failing', async () => {
    const { client, connect } = setup();
    const result = client.connect();
    await wait(0);
    FakeWebSocket.last.lose(1006, 'busy');
    expect(await result).toMatchObject({ ok: false, type: 'connect_failed' });
    expect(client.state).toMatchObject({
      state: 'DISCONNECTED',
      type: 'connect_failed',
      cause: { message: '[ws-client] closed while opening: busy (code 1006)' },
    });
    expect(await connect()).toEqual({ ok: true });
  });

  it('retries with a growing wait, asking for the url every time', async () => {
    const urlProvider = vi.fn(() => 'ws://test');
    const { client } = setup({
      urlProvider,
      backoff: { connect: { maxAttempts: 3, baseDelay: 100 } },
    });
    const result = client.connect();
    const attempts: number[] = [];
    for (const ms of [0, 99, 1, 199, 1]) {
      await wait(ms);
      attempts.push(FakeWebSocket.all.length);
      if (ms < 2) FakeWebSocket.last.lose();
    }
    expect(attempts).toEqual([1, 1, 2, 2, 3]);
    expect(await result).toMatchObject({ type: 'connect_failed' });
    expect(urlProvider).toHaveBeenCalledTimes(3);
  });

  // Without a default wait, a client that never gives up would flood the server.
  it('waits a second by default when only maxAttempts is given', async () => {
    const { client } = setup({
      backoff: { connect: { maxAttempts: Infinity } },
    });
    void client.connect();
    await wait(0);
    FakeWebSocket.last.lose();
    await wait(999);
    expect(FakeWebSocket.all).toHaveLength(1);
    await wait(1);
    expect(FakeWebSocket.all).toHaveLength(2);
    client.stop();
  });

  it('lets a single call override single values', async () => {
    const { client } = setup({
      backoff: { connect: { maxAttempts: 1, baseDelay: 50 } },
    });
    void client.connect({ backoff: { connect: { maxAttempts: 2 } } });
    await wait(0);
    FakeWebSocket.last.lose();
    await wait(50);
    expect(FakeWebSocket.all).toHaveLength(2);
    client.stop();
  });

  it('does not retry without a usable url', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const cause = new Error('no ticket');
    const backoff = { connect: { maxAttempts: 3 } };
    const failing = setup({
      backoff,
      urlProvider: () => Promise.reject(cause),
    });
    expect(await failing.client.connect()).toEqual({
      ok: false,
      type: 'url_failed',
      cause,
    });
    const bad = setup({ backoff, urlProvider: () => 'bad' });
    expect(await bad.client.connect()).toMatchObject({ type: 'invalid_url' });
    expect(error).toHaveBeenCalledTimes(2);
  });

  it('does not depend on the abortable it was called in', async () => {
    const { client } = setup();
    const page = withAbort(() => client.connect());
    const call = page().catch(() => 'aborted');
    await wait(0);
    abortFunction(page);
    expect(await call).toBe('aborted');
    FakeWebSocket.last.open();
    await wait(0);
    expect(client.state).toEqual({ state: 'CONNECTED' });
  });
});

describe('a lost connection', () => {
  it('ends the client by default', async () => {
    const { client, connect } = setup();
    await connect();
    FakeWebSocket.last.lose(4001);
    expect(client.state).toMatchObject({
      state: 'DISCONNECTED',
      type: 'closed',
      cause: { code: 4001 },
    });
  });

  it('is replaced if reconnectOnClose() says so', async () => {
    const { client, states, connect } = setup({
      reconnectOnClose: ({ code }) => code !== 1000,
      backoff: { reconnect: { maxAttempts: 2, baseDelay: 100 } },
    });
    await connect();
    FakeWebSocket.last.lose();
    await wait(0);
    FakeWebSocket.last.lose();
    await wait(100);
    FakeWebSocket.last.open();
    await wait(0);
    expect(FakeWebSocket.all).toHaveLength(3);
    expect(states.slice(2)).toEqual(['CONNECTING', 'CONNECTED']);
    FakeWebSocket.last.lose(1000);
    expect(client.state.state).toBe('DISCONNECTED');
  });
});

// A server that accepts and closes at once must not be flooded with connections.
describe('a connection lost soon after opening', () => {
  const count = () => FakeWebSocket.all.length;
  const openAndLose = async (uptime = 0) => {
    FakeWebSocket.last.open();
    await wait(uptime);
    FakeWebSocket.last.lose();
    await wait(0);
  };

  it('is replaced at once the first time, then after a growing wait', async () => {
    const { client, connect } = setup({
      reconnectOnClose: () => true,
      backoff: { reconnect: { maxAttempts: Infinity, baseDelay: 100 } },
    });
    await connect();
    await wait(0);
    FakeWebSocket.last.lose();
    await wait(0);
    expect(count()).toBe(2);
    for (const [index, delay] of [100, 200, 400].entries()) {
      await openAndLose();
      await wait(delay - 1);
      expect(count()).toBe(index + 2);
      await wait(1);
      expect(count()).toBe(index + 3);
    }
    client.stop();
  });

  it('counts together with the attempts that could not connect', async () => {
    const { client, states, connect } = setup({
      reconnectOnClose: () => true,
      backoff: { reconnect: { maxAttempts: 3, baseDelay: 100 } },
    });
    await connect();
    await wait(0);
    FakeWebSocket.last.lose();
    await wait(0);
    await openAndLose();
    await wait(100);
    FakeWebSocket.last.lose();
    await wait(200);
    await openAndLose();
    expect(client.state).toMatchObject({
      state: 'DISCONNECTED',
      type: 'connect_failed',
      cause: { code: 1006 },
    });
    await wait(60_000);
    expect(count()).toBe(4);
    expect(states.at(-1)).toBe('DISCONNECTED');
  });

  it('starts over once a connection has lasted 5 seconds', async () => {
    const { client, connect } = setup({
      reconnectOnClose: () => true,
      backoff: { reconnect: { maxAttempts: 2, baseDelay: 100 } },
    });
    await connect();
    await wait(0);
    FakeWebSocket.last.lose();
    await wait(0);
    await openAndLose(4999);
    expect(count()).toBe(2);
    await wait(100);
    expect(count()).toBe(3);
    await openAndLose(5000);
    expect(count()).toBe(4);
    await openAndLose();
    await wait(99);
    expect(count()).toBe(4);
    await wait(1);
    expect(count()).toBe(5);
    client.stop();
  });

  it('uses minUptime instead of the 5 seconds', async () => {
    const { client, connect } = setup({
      reconnectOnClose: () => true,
      minUptime: 200,
      backoff: { reconnect: { maxAttempts: 2, baseDelay: 100 } },
    });
    await connect();
    await wait(0);
    FakeWebSocket.last.lose();
    await wait(0);
    await openAndLose(199);
    expect(count()).toBe(2);
    await wait(100);
    expect(count()).toBe(3);
    await openAndLose(200);
    expect(count()).toBe(4);
    client.stop();
  });

  it('starts over with reconnect() and connect()', async () => {
    const { client, connect } = setup({
      reconnectOnClose: () => true,
      backoff: {
        connect: { maxAttempts: 2, baseDelay: 100 },
        reconnect: { maxAttempts: 2, baseDelay: 100 },
      },
    });
    await connect();
    await wait(0);
    FakeWebSocket.last.lose();
    await wait(0);
    FakeWebSocket.last.open();
    await wait(0);

    client.reconnect();
    await wait(0);
    expect(count()).toBe(3);
    await openAndLose();
    await wait(100);
    expect(count()).toBe(4);
    await openAndLose();
    expect(client.state.state).toBe('DISCONNECTED');

    const result = client.connect();
    await wait(0);
    FakeWebSocket.last.lose();
    await wait(100);
    expect(count()).toBe(6);
    FakeWebSocket.last.open();
    expect(await result).toEqual({ ok: true });
    FakeWebSocket.last.lose();
    await wait(0);
    expect(count()).toBe(7);
    client.stop();
  });

  it('is not replaced any more after stop()', async () => {
    const { client, connect } = setup({
      reconnectOnClose: () => true,
      backoff: { reconnect: { maxAttempts: Infinity, baseDelay: 100 } },
    });
    await connect();
    await wait(0);
    FakeWebSocket.last.lose();
    await wait(0);
    await openAndLose();
    expect(client.state).toEqual({ state: 'CONNECTING' });
    client.stop();
    await wait(60_000);
    expect(count()).toBe(2);
    expect(client.state).toMatchObject({ type: 'client_stopped' });
  });
});

describe('reconnect()', () => {
  it('uses the reconnect values given to connect()', async () => {
    const { client } = setup({
      backoff: { reconnect: { maxAttempts: 1, baseDelay: 50 } },
    });
    void client.connect({ backoff: { reconnect: { maxAttempts: 2 } } });
    await wait(0);
    FakeWebSocket.last.open();
    await wait(0);
    client.reconnect();
    await wait(0);
    FakeWebSocket.last.lose();
    await wait(50);
    expect(FakeWebSocket.all).toHaveLength(3);
    client.stop();
  });

  it('replaces the connection without appearing disconnected', async () => {
    const { client, states, messages, connect } = setup();
    client.reconnect();
    await connect();
    const old = FakeWebSocket.last;
    client.reconnect();
    expect(old.readyState).toBe(2);
    await wait(0);
    FakeWebSocket.last.open();
    await wait(0);
    old.receive('late');
    old.lose();
    FakeWebSocket.last.receive('new');
    await wait(0);
    expect(messages).toEqual(['new']);
    expect(states).toEqual([
      'CONNECTING',
      'CONNECTED',
      'CONNECTING',
      'CONNECTED',
    ]);
  });
});

describe('stop()', () => {
  it('closes the connection, once, and ignores what still arrives', async () => {
    const { client, states, messages, connect } = setup({
      codec: {
        encode: (text) => text,
        decode: (raw) =>
          new Promise((resolve) => {
            setTimeout(resolve, 10, raw);
          }),
      },
    });
    await connect();
    FakeWebSocket.last.receive('being decoded');
    client.stop('bye');
    client.stop('again');
    FakeWebSocket.last.receive('late');
    await wait(20);
    expect(messages).toEqual([]);
    expect(states).toEqual(['CONNECTING', 'CONNECTED', 'DISCONNECTED']);
    expect(FakeWebSocket.last.readyState).toBe(2);
    expect(client.state).toEqual({
      state: 'DISCONNECTED',
      type: 'client_stopped',
      reason: 'bye',
    });
  });

  it.each([
    ['getting the url', 5, 0],
    ['opening', 15, 1],
    ['waiting to retry', 25, 1],
  ])('ends connect() while %s', async (_, ms, sockets) => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { client } = setup({
      urlProvider: () =>
        new Promise((resolve) => {
          setTimeout(resolve, 10, 'ws://test');
        }),
      backoff: { connect: { maxAttempts: 5 } },
    });
    const result = client.connect();
    setTimeout(() => FakeWebSocket.all[0]?.lose(), 20);
    await wait(ms);
    client.stop();
    expect(await result).toEqual({ ok: false, type: 'client_stopped' });
    await wait(60_000);
    expect(FakeWebSocket.all).toHaveLength(sockets);
    expect(FakeWebSocket.all.filter((ws) => ws.readyState < 2)).toEqual([]);
    expect(client.state.state).toBe('DISCONNECTED');
    expect(error).not.toHaveBeenCalled();
  });

  it('closes a connection that has just been opened', async () => {
    const { client } = setup();
    const result = client.connect();
    await wait(0);
    FakeWebSocket.last.open();
    client.stop();
    expect(await result).toMatchObject({ type: 'client_stopped' });
    expect(FakeWebSocket.last.readyState).toBe(2);
  });

  it.each(['CONNECTING', 'CONNECTED'])(
    'works in a listener for %s',
    async (target) => {
      const { client, states } = setup();
      client.onStateChange(({ state }) => {
        if (state === target) client.stop();
      });
      const result = client.connect();
      await wait(0);
      FakeWebSocket.all.at(-1)?.open();
      expect(await result).toEqual({ ok: false, type: 'client_stopped' });
      expect(states.at(-1)).toBe('DISCONNECTED');
    },
  );
});

describe('send()', () => {
  const slow = (ms: Record<string, number>) => ({
    encode: (text: string) =>
      new Promise<string>((resolve) => {
        setTimeout(resolve, ms[text] ?? 0, text);
      }),
    decode: (raw: string) => raw,
  });

  it('keeps the order, unlike sendBypass()', async () => {
    const { client, connect } = setup({ codec: slow({ a: 30 }) });
    await connect();
    const results = [
      client.send('a'),
      client.send('b'),
      client.sendBypass('ping'),
    ];
    await wait(31);
    expect(await Promise.all(results)).toEqual(Array(3).fill({ ok: true }));
    expect(FakeWebSocket.last.sent).toEqual(['ping', 'a', 'b']);
  });

  it('tells why it could not send, and goes on with the next message', async () => {
    const { client, connect } = setup({
      codec: {
        encode: (text) => {
          if (text === 'broken') throw new Error('broken');
          return text;
        },
        decode: (raw) => raw,
      },
    });
    expect(await client.send('a')).toEqual({
      ok: false,
      reason: 'disconnected',
    });
    const connecting = connect();
    expect(await client.send('a')).toEqual({ ok: false, reason: 'connecting' });
    await connecting;
    for (const text of ['broken', 'refused'])
      expect(await client.send(text)).toMatchObject({
        reason: 'send_failed',
        cause: { message: text },
      });
    expect(await client.send('ok')).toEqual({ ok: true });
    expect(FakeWebSocket.last.sent).toEqual(['ok']);
  });

  it('ends at once on stop(), even if the encoder does not care', async () => {
    const signals: AbortSignal[] = [];
    const { client, connect } = setup({
      codec: {
        encode: (text, signal) => {
          signals.push(signal);
          return text === 'stuck' ? new Promise(() => {}) : text;
        },
        decode: (raw) => raw,
      },
    });
    await connect();
    const result = client.send('stuck');
    await wait(0);
    client.stop();
    expect(await result).toEqual({ ok: false, reason: 'disconnected' });
    expect(signals[0].aborted).toBe(true);
    await connect();
    expect(await client.send('next')).toEqual({ ok: true });
    expect(signals[1].aborted).toBe(false);
  });

  it('does not send on a connection that is closing', async () => {
    const { client, connect } = setup({ codec: slow({ a: 10 }) });
    await connect();
    const result = client.send('a');
    await wait(5);
    FakeWebSocket.last.close();
    await wait(5);
    expect(await result).toMatchObject({ ok: false });
    expect(FakeWebSocket.last.sent).toEqual([]);
  });

  // Otherwise a bet placed on the old connection could still reach the server on the new one.
  it.each([
    ['reconnect()', (client: WsClient<string, string>) => client.reconnect()],
    ['a lost connection', () => FakeWebSocket.last.lose()],
  ])(
    'does not carry messages over to the next connection after %s',
    async (_, replace) => {
      const { client, connect } = setup({
        codec: slow({ bet: 500, ping: 500 }),
        reconnectOnClose: () => true,
      });
      await connect();
      const results = Promise.all([
        client.send('bet'),
        client.send('queued'),
        client.sendBypass('ping'),
      ]);
      await wait(100);
      replace(client);
      // Told at once, not when the encoder is done.
      expect(await results).toEqual(
        Array(3).fill({ ok: false, reason: 'connecting' }),
      );
      await wait(0);
      FakeWebSocket.last.open();
      await wait(0);
      const next = client.send('next');
      await wait(1000);
      expect(await next).toEqual({ ok: true });
      expect(FakeWebSocket.all.map(({ sent }) => sent)).toEqual([[], ['next']]);
    },
  );

  it('leaves no listener on the shared signal', async () => {
    const add = vi.spyOn(AbortSignal.prototype, 'addEventListener');
    const remove = vi.spyOn(AbortSignal.prototype, 'removeEventListener');
    const { client, connect } = setup();
    await connect();
    add.mockClear();
    await client.send('a');
    await client.send('b');
    expect(remove).toHaveBeenCalledTimes(2);
    expect(add).toHaveBeenCalledTimes(2);
  });
});

describe('onMessage()', () => {
  it('skips what cannot be decoded', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { messages, connect } = setup({
      codec: {
        encode: (text) => text,
        decode: (raw) => JSON.parse(raw) as string,
      },
    });
    await connect();
    FakeWebSocket.last.receive('{');
    FakeWebSocket.last.receive('"ok"');
    await wait(0);
    expect(messages).toEqual(['ok']);
    expect(error).toHaveBeenCalledOnce();
  });

  it('delivers in the order of decoding, not of arrival', async () => {
    const { messages, connect } = setup({
      codec: {
        encode: (text) => text,
        decode: (raw) =>
          new Promise((resolve) => {
            setTimeout(resolve, Number(raw), raw);
          }),
      },
    });
    await connect();
    FakeWebSocket.last.receive('20');
    FakeWebSocket.last.receive('10');
    await wait(20);
    expect(messages).toEqual(['10', '20']);
  });
});

it('removes listeners', async () => {
  const { client, connect } = setup();
  const listener = vi.fn();
  client.onStateChange(listener)();
  client.onMessage(listener)();
  await connect();
  FakeWebSocket.last.receive('a');
  await wait(0);
  expect(listener).not.toHaveBeenCalled();
});

it('logs to the given logger, without the query of the url', async () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  const info = vi.fn();
  const { connect } = setup({
    logger: { info },
    urlProvider: () => 'ws://test/chat?token=secret',
    reconnectOnClose: () => true,
    codec: {
      encode: (text) => text,
      decode: () => {
        throw new Error('ignored');
      },
    },
  });
  await connect();
  FakeWebSocket.last.receive('a');
  FakeWebSocket.last.lose();
  await wait(0);
  expect(info.mock.calls.slice(0, 3)).toEqual([
    ['[ws-client] connecting', 'ws://test/chat'],
    ['[ws-client] connected'],
    ['[ws-client] lost, reconnecting', 1006],
  ]);
  expect(error).not.toHaveBeenCalled();
});
