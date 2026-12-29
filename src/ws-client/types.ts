import type { BackoffOptions } from '../decorate-kit/retry';
import type { Awaitable } from './promises';

export type ConnectFailure =
  /** The connection could not be opened, not even after the last retry. */
  | { type: 'connect_failed'; cause: unknown }
  /** `urlProvider` threw. */
  | { type: 'url_failed'; cause: unknown }
  /** `new WebSocket()` threw. */
  | { type: 'invalid_url'; cause: unknown }
  /** `stop()` was called. */
  | { type: 'client_stopped'; reason?: string };

export type DisconnectType =
  | ConnectFailure
  /** Closed after having been open, without reconnecting. */
  | { type: 'closed'; cause: CloseEvent };

export type ConnectionState =
  | { state: 'IDLE' }
  /** Also while reconnecting. */
  | { state: 'CONNECTING' }
  | { state: 'CONNECTED' }
  /** Final: nothing happens until `connect()` is called again. */
  | ({ state: 'DISCONNECTED' } & DisconnectType);

export type ConnectResult = { ok: true } | ({ ok: false } & ConnectFailure);

export type SendResult =
  | { ok: true }
  | { ok: false; reason: 'connecting' | 'disconnected' }
  | { ok: false; reason: 'send_failed'; cause: unknown };

export type WsBackoff = {
  /** For `connect()`. Tries once by default. */
  connect?: BackoffOptions;
  /** For lost connections. Tries once by default. */
  reconnect?: BackoffOptions;
};

/** Converts messages. `Wire` is what is sent: a string, or for example an ArrayBuffer. */
export type Codec<Out, In, Wire = string> = {
  /** `signal` is aborted by `stop()`. Slow encoders may use it to end early. */
  encode: (message: Out, signal: AbortSignal) => Awaitable<Wire>;
  decode: (raw: Wire) => Awaitable<In>;
};

export type WsClientOptions<Out, In, Wire = string> = {
  /** Called before every attempt. Throwing ends the attempts: retry inside if needed. */
  urlProvider: (signal: AbortSignal) => Awaitable<string>;
  codec: Codec<Out, In, Wire>;
  binaryType?: BinaryType;
  backoff?: WsBackoff;
  /** Whether to reconnect after the connection was closed. Defaults to never. */
  reconnectOnClose?: (event: CloseEvent) => boolean;
  /** A new connection lost sooner than this, in ms, counts as a failed attempt. Defaults to 5000. */
  minUptime?: number;
  /** Defaults to reporting errors with `console.error`. */
  logger?: {
    info?: (message: string, detail?: unknown) => void;
    error?: (message: string, detail?: unknown) => void;
  };
};
