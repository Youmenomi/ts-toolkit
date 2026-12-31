# ws-client

管理 WebSocket 的連線、重連和送出順序，訊息格式由你決定。

## 為什麼需要

瀏覽器的 `WebSocket` 只負責一條連線。斷線後要不要重連、等多久、重連前要不要先換新的 token、重連時送出的訊息怎麼處理，都要自己寫，而且很容易在「正在重連時又呼叫關閉」這類時機出錯。

`WsClient` 處理這些狀態，並用明確的結果告訴你發生什麼事。它不認得訊息內容，編碼和解碼由你提供，因此 JSON、壓縮過的二進位資料都能用。

## 用法

```ts
import { WsClient } from '@youmenomi/ts-toolkit/ws-client';

type Outgoing = { type: 'join'; room: string } | { type: 'ping' };
type Incoming = { type: 'joined' | 'message' | 'pong'; text?: string };

const client = new WsClient<Outgoing, Incoming>({
  // 每次連線前都會呼叫，因此可以在這裡換新的 token
  urlProvider: async (signal) => {
    const response = await fetch('/api/ticket', { signal });
    return `wss://example.com/chat?ticket=${await response.text()}`;
  },
  codec: {
    encode: (message) => JSON.stringify(message),
    decode: (raw) => JSON.parse(raw),
  },
  reconnectOnClose: (event) => event.code !== 1000, // 不是正常關閉就重連
  backoff: {
    connect: { maxAttempts: 4, baseDelay: 500 },
    reconnect: { maxAttempts: Infinity, jitter: 0.3 },
  },
});

client.onStateChange(({ state }) => console.log(state));
client.onMessage((message) => console.log(message.text));

const result = await client.connect();
if (result.ok) await client.send({ type: 'join', room: 'lobby' });
else console.log('連線失敗', result.type);

// 離開畫面時
client.stop();
```

`connect()` 和 `send()` 失敗時不會丟出錯誤，而是回傳 `{ ok: false }` 和原因。

## 偵測沒有回應的連線

網路中斷時，瀏覽器可能很久以後才發現連線已經失效。搭配 [`watchdog`](../watchdog/README.md) 可以提早重連：

```ts
import { Watchdog } from '@youmenomi/ts-toolkit/watchdog';
import { WsClient } from '@youmenomi/ts-toolkit/ws-client';

const client = new WsClient<string, string>({
  urlProvider: () => 'wss://example.com',
  codec: { encode: (text) => text, decode: (raw) => raw },
  reconnectOnClose: () => true,
});

const dog = new Watchdog({
  warnline: 30_000,
  deadline: 5_000,
  onWarn: () => client.sendBypass('ping'), // 不必排在其他訊息後面
  onDead: () => client.reconnect(),
});

client.onMessage(() => dog.kick());
client.onStateChange(({ state }) => {
  dog.stop();
  if (state === 'CONNECTED') dog.start();
});
```

## 重連的時機

- 穩定的連線中斷後，會立刻重連一次，失敗才依 `backoff.reconnect` 等待。維持 5 秒以上就算穩定，可以用 `minUptime` 調整。
- **重連後還沒穩定又中斷，算一次失敗**，同樣依 `backoff.reconnect` 等待，也計入 `maxAttempts`。伺服器過載或拒絕登入而一直關閉連線時，才不會不停重連。
- 連線穩定後，或呼叫 `connect()`、`reconnect()` 後，次數重新計算。

`maxAttempts` 預設是 `1`，只重連一次。需要持續重連時，請設成較大的值或 `Infinity`。

## 送出順序

- `send()` 依呼叫的順序送出，即使前面的訊息編碼比較久。其中一筆失敗不影響後面的。
- `sendBypass()` 不排隊，編碼完就送，適合 ping 這類與順序無關的訊息。
- 送出前連線就中斷或更換時，編碼中和排隊中的訊息都會立刻回傳失敗，**不會改從新的連線送出**。
- 還沒連上時**不會先存起來**，會直接回傳失敗。要不要在連上後重送由你決定。

收到的訊息各自解碼，因此 `decode` 是非同步時，後到的可能先通知。順序重要時，請使用同步的 `decode`，或依訊息裡的序號處理：餘額這類只看最新值的資料可以用 [`order-guard`](../order-guard/README.md)，聊天訊息這類每筆都要保留的資料則在存放時依序號排序。

## API

### `new WsClient<Out, In, Wire = string>(options)`

`Out` 是送出的型別，`In` 是收到的型別，`Wire` 是實際傳輸的型別。

| 選項                            | 說明                                                                                                      |
| ------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `urlProvider(signal)`           | 必填。回傳網址，可以是非同步的。丟出錯誤時不再重試，要重試請在裡面處理                                    |
| `codec.encode(message, signal)` | 必填。把訊息轉成傳輸格式，可以是非同步的                                                                  |
| `codec.decode(raw)`             | 必填。把收到的資料轉成訊息，可以是非同步的。丟出錯誤時略過那一筆                                          |
| `reconnectOnClose(event)`       | 連線關閉後要不要重連。預設不重連                                                                          |
| `minUptime`                     | 連線維持多少毫秒才算穩定，預設 `5000`。設成 `0` 時，只要連上過就會立刻重連，不等待也不計次數              |
| `backoff.connect`               | `connect()` 的重試方式，見下表                                                                            |
| `backoff.reconnect`             | 重連的重試方式，見下表                                                                                    |
| `binaryType`                    | 收到二進位資料時的格式，例如 `'arraybuffer'`                                                              |
| `logger`                        | `{ info?, error? }`。預設只用 `console.error` 顯示錯誤，傳入 `{}` 完全不顯示。記錄網址時不含 `?` 後的參數 |

`stop()` 會中止兩個 `signal`，連線中斷或更換時也會中止 `encode` 的。可以交給 `fetch` 等 API 提早結束，不理會也沒關係，不會等待它們。

| `backoff` 的選項 | 預設    | 說明                                                   |
| ---------------- | ------- | ------------------------------------------------------ |
| `maxAttempts`    | `1`     | 最多嘗試幾次，包含第一次。`Infinity` 表示不放棄        |
| `baseDelay`      | `1000`  | 第一次重試前等待的毫秒數，之後每次加倍                 |
| `maxDelay`       | `30000` | 等待時間的上限                                         |
| `jitter`         | `0`     | 隨機增加的比例。伺服器重啟時，可以避免所有人同時連回來 |

### 方法

| 名稱                      | 說明                                                                                                                          |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `connect(override?)`      | 開始連線，回傳 `ConnectResult`。`override.backoff` 可以覆蓋個別的重試設定，直到下次 `connect()`。正在連線或已連線時會丟出錯誤 |
| `reconnect()`             | 放棄目前的連線，立刻重連。只有已連線時才有作用                                                                                |
| `stop(reason?)`           | 停止連線、重試和編碼中的訊息，之後不再收到訊息。可以再次 `connect()`                                                          |
| `send(message)`           | 依序送出，回傳 `SendResult`                                                                                                   |
| `sendBypass(message)`     | 不排隊直接送出，回傳 `SendResult`                                                                                             |
| `onStateChange(listener)` | 監聽狀態變化，回傳取消監聽的函式                                                                                              |
| `onMessage(listener)`     | 監聽收到的訊息，回傳取消監聽的函式                                                                                            |
| `state`                   | 目前狀態                                                                                                                      |

### `ConnectionState`

| `state`          | 意思                                    |
| ---------------- | --------------------------------------- |
| `'IDLE'`         | 還沒呼叫過 `connect()`                  |
| `'CONNECTING'`   | 連線中，包含重連和等待重試              |
| `'CONNECTED'`    | 已連線                                  |
| `'DISCONNECTED'` | 已經結束，不會再自動重連。原因見 `type` |

| `type`             | 原因                               | 其他欄位              |
| ------------------ | ---------------------------------- | --------------------- |
| `'connect_failed'` | 重試用完仍連不上，或一直連上就中斷 | `cause`               |
| `'url_failed'`     | `urlProvider` 丟出錯誤             | `cause`：原本的錯誤   |
| `'invalid_url'`    | 網址格式錯誤                       | `cause`               |
| `'closed'`         | 連線關閉，而且沒有要重連           | `cause`：`CloseEvent` |
| `'client_stopped'` | 呼叫了 `stop()`                    | `reason`：傳入的原因  |

`connect()` 失敗時也會回傳相同的 `type`，但沒有 `'closed'`。

### `SendResult`

| 結果                                          | 意思                               |
| --------------------------------------------- | ---------------------------------- |
| `{ ok: true }`                                | 已交給瀏覽器送出，不代表伺服器收到 |
| `{ ok: false, reason: 'connecting' }`         | 正在連線或重連，包含送出前連線中斷 |
| `{ ok: false, reason: 'disconnected' }`       | 沒有連線                           |
| `{ ok: false, reason: 'send_failed', cause }` | 編碼或送出時發生錯誤               |

### 型別

`WsClientOptions`、`Codec`、`WsBackoff`、`ConnectionState`、`ConnectResult`、`ConnectFailure`、`DisconnectType`、`SendResult`。

## 注意

- 需要安裝 [`pichu`](https://github.com/Youmenomi/pichu) 0.4，用來通知事件。
- 連線屬於 client 自己。在 [`abort`](../decorate-kit/abort/README.md) 的流程裡呼叫 `connect()`，中止流程不會關閉連線，請用 `stop()`。
- 伺服器用訊息通知「帳號已在別處登入」這類狀況時，請在 `onMessage` 裡呼叫 `stop('replaced')`，避免又重連回去。
