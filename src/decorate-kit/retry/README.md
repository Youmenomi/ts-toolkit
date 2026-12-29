# retry

失敗後要不要重試、等多久，由你決定，而且隨時可以中止。

## 為什麼需要

固定的「重試三次、間隔加倍」常常不夠用：餘額不足不該重試，伺服器忙碌才該重試；HTTP 200 但內容是「處理中」也該再問一次；使用者離開畫面後，則不該在背景繼續重試。

`retry` 只負責重跑，判斷交給一個函式：回傳 `true` 就再試一次。這個函式可以是非同步的，因此等固定時間、等網路恢復，或等使用者按下「重試」，寫法都一樣。

## 用法

```ts
import {
  abortRetryFunction,
  exponentialBackoffDecider,
  hasError,
  withRetry,
} from '@youmenomi/ts-toolkit/decorate-kit/retry';

const load = withRetry(
  () => fetch('/api/table'),
  exponentialBackoffDecider({
    maxAttempts: 4,
    baseDelay: 500, // 等 0.5、1、2 秒
    stopWhen: (ctx) => !hasError(ctx), // 成功就停
  }),
);

load().catch(console.error);

// 離開畫面時
abortRetryFunction(load);
```

判斷函式也拿得到成功的回應，因此可以依內容決定是否重試：

```ts
import { hasError, withRetry } from '@youmenomi/ts-toolkit/decorate-kit/retry';

const query = withRetry(
  async () => ({ status: 'processing' }),
  async (ctx) => {
    if (hasError(ctx) || ctx.response.status !== 'processing') return false;
    await new Promise((resolve) => setTimeout(resolve, 100));
    return ctx.attempt < 5;
  },
);

query();
```

class 的方法使用裝飾器，每個實體各自中止：

```ts
import {
  abortAllRetries,
  hasError,
  retryable,
} from '@youmenomi/ts-toolkit/decorate-kit/retry';

class TableApi {
  @retryable((ctx) => hasError(ctx) && ctx.attempt < 3)
  async load() {
    return fetch('/api/table');
  }

  dispose() {
    abortAllRetries(this);
  }
}

new TableApi().load();
```

## 連同請求一起取消

中止時，呼叫端會立刻得到結果，但進行中的請求預設不會取消。改用 [`abort`](../abort/README.md) 的 `guard.fetch`，請求也會一起取消：

```ts
import { abortScope } from '@youmenomi/ts-toolkit/decorate-kit/abort';
import {
  abortRetryFunction,
  hasError,
  withRetry,
} from '@youmenomi/ts-toolkit/decorate-kit/retry';

const load = withRetry(() => abortScope().guard.fetch('/api/table'), hasError);

load().catch(console.error);
abortRetryFunction(load);
```

在 `@abortable()` 的方法裡用 `await guard(load())` 呼叫時，中止那個方法也會中止重試。

## API

### 設定重試

| 函式                                 | 說明                             |
| ------------------------------------ | -------------------------------- |
| `withRetry(fn, decider, options?)`   | 包裝函式，回傳會自動重試的版本   |
| `@retryable(decider, options?)`      | 方法裝飾器，作用相同             |
| `exponentialBackoffDecider(options)` | 產生等待時間逐次加倍的 `decider` |
| `hasError(ctx)`                      | 判斷這次執行是否失敗             |

`options.abortKind` 是沒有指定 `kind`，或是跟著上層一起中止時採用的方式，預設 `'throwError'`。

### `decider(ctx)`

每次執行結束後呼叫，不論成功或失敗。回傳 `true` 再試一次，`false` 則以這次的結果結束：成功就回傳，失敗就丟出錯誤。

| `ctx` 欄位    | 說明                                       |
| ------------- | ------------------------------------------ |
| `attempt`     | 已經重試幾次，第一次執行後為 `0`           |
| `response`    | 成功時的回應                               |
| `error`       | 失敗時的錯誤                               |
| `args`        | 呼叫時的參數                               |
| `wrapper`     | 會自動重試的函式本身                       |
| `mode`        | `'wrapper'`（`withRetry`）或 `'decorator'` |
| `receiver`    | 呼叫方法的實體，只有裝飾器才有             |
| `propertyKey` | 方法名稱，只有裝飾器才有                   |

### `exponentialBackoffDecider(options)`

| 選項          | 預設    | 說明                                                         |
| ------------- | ------- | ------------------------------------------------------------ |
| `stopWhen`    | 必填    | 收到 `ctx`，回傳 `true` 就不再重試，例如成功或無法挽回的錯誤 |
| `maxAttempts` | `10`    | 最多執行幾次，包含第一次                                     |
| `baseDelay`   | `1000`  | 第一次重試前等待的毫秒數，之後每次加倍                       |
| `maxDelay`    | `30000` | 等待時間的上限                                               |
| `jitter`      | `0`     | 隨機增加的比例，`0.2` 表示最多多等 20%，避免大家同時重試     |

### 中止重試

| 函式                               | 說明                                   |
| ---------------------------------- | -------------------------------------- |
| `abortRetryFunction(fn, kind?)`    | 中止 `withRetry` 函式所有執行中的呼叫  |
| `abortRetries(instance, methods)`  | 中止某個實體的一個或幾個方法           |
| `abortAllRetries(instance, kind?)` | 中止某個實體的全部 `@retryable()` 方法 |

`kind` 決定呼叫端會得到什麼：

| `kind`                 | 結果                                                                            |
| ---------------------- | ------------------------------------------------------------------------------- |
| `'throwError'`（預設） | 以 `RETRY_ABORT_EVENT` reject                                                   |
| `'lastResponse'`       | 回傳或丟出最後一次已結束的結果。第一次還沒結束時，以 `RETRY_ABORT_EVENT` reject |
| `'silent'`             | Promise 永遠不會完成                                                            |

不論正在等待重試還是請求進行中，中止都立刻生效。中止只影響當時執行中的呼叫，之後再次呼叫會正常執行。

沒有人接的呼叫被中止時不會報錯，真正的錯誤仍然照常顯示。

`methods` 的 key 是方法名稱，例如 `abortRetries(this, { load: true, save: 'silent' })`。填 `true` 照這個方法的 `abortKind`，`undefined` 則不中止。名稱不是方法時會丟出錯誤，而且一個都不會中止。

### 型別

`Decider`、`DeciderContext`、`WrapperDeciderContext`、`DecoratorDeciderContext`、`RetryOptions`、`RetryAbortKind`、`BackoffOptions`。

## 注意

- `'silent'` 會讓 Promise 永遠不完成，接在後面的 `finally` 也不會執行。需要收尾（例如關閉載入動畫）時，請用 `'throwError'`。
- 要傳入包裝後的函式才能中止，傳入原函式沒有作用。
- `withRetry` 可以直接包住另一個 `withRetry` 函式。中止外層會連同內層一起中止，中止內層則由外層決定是否再試。
- 裝飾器需要開啟 TypeScript 的 `experimentalDecorators`，實體不能是凍結的物件。
