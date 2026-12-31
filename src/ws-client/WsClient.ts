import { Pichu } from 'pichu';

import { abortScope } from '../decorate-kit/abort';
import {
  abortRetryFunction,
  type BackoffOptions,
  exponentialBackoffDecider,
  hasError,
  RETRY_ABORT_EVENT,
  withRetry,
} from '../decorate-kit/retry';
import { untilAborted, waitForOpen } from './promises';
import type {
  ConnectFailure,
  ConnectionState,
  ConnectResult,
  SendResult,
  WsBackoff,
  WsClientOptions,
} from './types';

type AttemptResult =
  { ok: true; ws: WebSocket } | ({ ok: false } & ConnectFailure);

type WsEvents<In> = {
  state: (state: ConnectionState) => void;
  message: (message: In) => void;
};

/** Opens a WebSocket, keeps it open, and sends messages in order. Knows nothing about their content. */
export class WsClient<Out, In, Wire = string> {
  private _state: ConnectionState = { state: 'IDLE' };
  private ws?: WebSocket;
  /** Closed on purpose: whatever still arrives there is ignored. */
  private readonly discarded = new WeakSet<WebSocket>();
  private readonly bus = new Pichu<WsEvents<In>>();
  private attempts?: () => Promise<AttemptResult>;
  private reconnectBackoff?: BackoffOptions;
  /** Since the last stable connection. */
  private attemptCount = 0;
  private openedAt = 0;
  /** Shared by all messages of a connection, as they all end with it. */
  private encoding = new AbortController();
  private lastSend: Promise<unknown> = Promise.resolve();

  constructor(private readonly options: WsClientOptions<Out, In, Wire>) {}

  get state(): ConnectionState {
    return this._state;
  }

  /** Returns a function that removes the listener. */
  onStateChange(listener: (state: ConnectionState) => void): () => void {
    this.bus.on('state', listener);
    return () => {
      this.bus.off('state', listener);
    };
  }

  /** Returns a function that removes the listener. */
  onMessage(listener: (message: In) => void): () => void {
    this.bus.on('message', listener);
    return () => {
      this.bus.off('message', listener);
    };
  }

  /** `override.backoff` replaces single values of the options, until the next `connect()`. */
  async connect(override?: { backoff?: WsBackoff }): Promise<ConnectResult> {
    const { state } = this._state;
    if (state === 'CONNECTING' || state === 'CONNECTED')
      throw new Error(`[ws-client] connect() called while ${state}`);
    const { backoff } = this.options;
    this.reconnectBackoff = {
      ...backoff?.reconnect,
      ...override?.backoff?.reconnect,
    };
    this.attemptCount = 0;
    const result = await this.open({
      ...backoff?.connect,
      ...override?.backoff?.connect,
    });
    // Reconnecting has values of its own, so it does not go on counting from here.
    if (result.ok) this.attemptCount = 0;
    return result;
  }

  /** Replaces the connection by a new one, for example when it no longer responds. */
  reconnect() {
    if (this._state.state !== 'CONNECTED') return;
    this.dropEncoding();
    this.discard();
    this.attemptCount = 0;
    void this.open(this.reconnectBackoff);
  }

  /** Ends everything that is going on. `connect()` can be used again afterwards. */
  stop(reason?: string) {
    if (this._state.state === 'DISCONNECTED') return;
    if (this.attempts) abortRetryFunction(this.attempts);
    this.dropEncoding();
    this.discard();
    this.setState({ state: 'DISCONNECTED', type: 'client_stopped', reason });
  }

  /** Sends in the order of the calls, however long each message takes to encode. */
  send(message: Out): Promise<SendResult> {
    const sent = this.lastSend.then(() => this.sendBypass(message));
    this.lastSend = sent;
    return sent;
  }

  /** Sends without waiting for the messages before it, such as a ping. */
  async sendBypass(message: Out): Promise<SendResult> {
    if (!this.openWs) return this.notSendable();
    const { signal } = this.encoding;
    try {
      const raw = await untilAborted(signal, () =>
        this.options.codec.encode(message, signal),
      );
      // The connection may have started to close in the meantime.
      const ws = this.openWs;
      if (!ws) return this.notSendable();
      ws.send(raw as Parameters<WebSocket['send']>[0]);
      return { ok: true };
    } catch (cause) {
      if (signal.aborted) return this.notSendable();
      return { ok: false, reason: 'send_failed', cause };
    }
  }

  private get openWs() {
    return this.ws?.readyState === WebSocket.OPEN ? this.ws : undefined;
  }

  private notSendable(): SendResult {
    const connecting = this._state.state === 'CONNECTING';
    return { ok: false, reason: connecting ? 'connecting' : 'disconnected' };
  }

  /** Returns false if a listener has changed the state again, such as by calling stop(). */
  private setState(state: ConnectionState): boolean {
    this._state = state;
    this.bus.emit('state', state);
    return this._state === state;
  }

  /** `lost` is the end of a connection that did not last, and is retried like a failed attempt. */
  private async open(
    backoff: BackoffOptions = {},
    lost?: CloseEvent,
  ): Promise<ConnectResult> {
    if (!this.setState({ state: 'CONNECTING' }))
      return { ok: false, type: 'client_stopped' };

    const decide = exponentialBackoffDecider<AttemptResult>({
      ...backoff,
      maxAttempts: backoff.maxAttempts ?? 1,
      stopWhen: (ctx) =>
        hasError(ctx) ||
        ctx.response.ok ||
        ctx.response.type !== 'connect_failed',
    });
    this.attempts = withRetry(
      (): AttemptResult | Promise<AttemptResult> => {
        if (lost) {
          const cause = lost;
          lost = undefined;
          return { ok: false, type: 'connect_failed', cause };
        }
        this.attemptCount++;
        return this.attempt();
      },
      (ctx) => decide({ ...ctx, attempt: this.attemptCount - 1 }),
    );
    let result: AttemptResult;
    try {
      result = await this.attempts();
    } catch (error) {
      if (error === RETRY_ABORT_EVENT)
        return { ok: false, type: 'client_stopped' };
      throw error;
    }
    if (!result.ok) {
      const { ok: _ok, ...failure } = result;
      this.setState({ state: 'DISCONNECTED', ...failure });
      return result;
    }

    const { ws } = result;
    this.ws = ws;
    this.openedAt = performance.now();
    ws.addEventListener('close', (event) => {
      if (this.ws === ws) this.handleClose(event);
    });
    return this.setState({ state: 'CONNECTED' })
      ? { ok: true }
      : { ok: false, type: 'client_stopped' };
  }

  private async attempt(): Promise<AttemptResult> {
    const { signal } = abortScope();
    const { urlProvider, binaryType, logger } = this.options;
    let url: string;
    try {
      url = await urlProvider(signal);
      signal.throwIfAborted();
    } catch (cause) {
      if (!signal.aborted) this.logError('urlProvider failed', cause);
      return { ok: false, type: 'url_failed', cause };
    }

    let ws: WebSocket;
    try {
      ws = new WebSocket(url);
    } catch (cause) {
      this.logError('invalid url', cause);
      return { ok: false, type: 'invalid_url', cause };
    }
    if (binaryType) ws.binaryType = binaryType;
    ws.addEventListener('message', (event) => {
      void this.receive(ws, event.data as Wire);
    });
    // Stays after opening: until `open()` takes over, no one else could close it.
    signal.addEventListener('abort', () => {
      ws.close();
    });
    // Without the query, which often contains a token.
    logger?.info?.('[ws-client] connecting', url.split('?')[0]);
    try {
      await waitForOpen(ws);
      logger?.info?.('[ws-client] connected');
      return { ok: true, ws };
    } catch (cause) {
      return { ok: false, type: 'connect_failed', cause };
    }
  }

  /** Messages are decoded side by side, so a slow one may be delivered after a later one. */
  private async receive(ws: WebSocket, raw: Wire) {
    let message: In;
    try {
      message = await this.options.codec.decode(raw);
    } catch (cause) {
      this.logError('message could not be decoded', cause);
      return;
    }
    if (!this.discarded.has(ws)) this.bus.emit('message', message);
  }

  private logError(message: string, cause: unknown) {
    const { logger } = this.options;
    const error = logger ? logger.error : console.error;
    error?.(`[ws-client] ${message}`, cause);
  }

  private handleClose(event: CloseEvent) {
    this.ws = undefined;
    this.dropEncoding();
    if (this.options.reconnectOnClose?.(event)) {
      this.options.logger?.info?.('[ws-client] lost, reconnecting', event.code);
      const { minUptime = 5000 } = this.options;
      if (performance.now() - this.openedAt >= minUptime) this.attemptCount = 0;
      // At once the first time, as most connections are lost only once.
      void this.open(
        this.reconnectBackoff,
        this.attemptCount > 0 ? event : undefined,
      );
    } else {
      this.setState({ state: 'DISCONNECTED', type: 'closed', cause: event });
    }
  }

  /** Ends the messages of the old connection, queued ones included, so none is sent on the next. */
  private dropEncoding() {
    this.encoding.abort();
    this.encoding = new AbortController();
  }

  private discard() {
    const { ws } = this;
    if (!ws) return;
    this.ws = undefined;
    this.discarded.add(ws);
    ws.close();
  }
}
