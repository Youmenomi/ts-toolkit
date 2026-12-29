# single

同一個操作還在執行時，不會再執行一次。

## 為什麼需要

畫面上好幾個地方同時要求更新資料，或使用者連按兩次送出，同一個請求就會送出好幾次。通常會在每個方法裡放一個 `isLoading` 旗標來擋，但被擋下的呼叫拿不到結果，失敗時也常忘了把旗標改回來。

`single` 讓後面的呼叫一起等待，共用同一個結果，也可以改成直接拒絕。

## 用法

```ts
import { single, withSingle } from '@youmenomi/ts-toolkit/decorate-kit/single';

class UserApi {
  // 執行中再次呼叫，會拿到同一個 Promise，不會再送一次
  @single()
  async refresh() {
    return fetch('/api/me');
  }

  // 依參數區分：同一個 id 才共用
  @single({ keygen: ([id]) => id })
  async profile(id: number) {
    return fetch(`/api/users/${id}`);
  }
}

const api = new UserApi();
api.refresh();
api.refresh(); // 與上一個共用結果

const refresh = withSingle(() => fetch('/api/me'));
refresh();
```

後面的呼叫不是被忽略，而是一起拿到結果。成功或失敗後自動解除，下次呼叫會重新執行。

不該重複觸發的操作，例如送出訂單，可以改成拒絕後面的呼叫：

```ts
import { LockedError, single } from '@youmenomi/ts-toolkit/decorate-kit/single';

class OrderForm {
  @single({ mode: 'lock' })
  async submit() {
    return fetch('/api/orders', { method: 'POST' });
  }
}

const form = new OrderForm();
form.submit();
form.submit().catch((error) => {
  if (error instanceof LockedError) console.log('正在送出');
});
```

離開畫面時，用 `abortSingles()` 或 `abortAllSingles()` 讓所有等待的人收到 [`AbortedError`](../abort/README.md)。方法裡用 `abortScope().guard.fetch()` 發出的請求也會一起取消。

## API

### `@single(options?)`、`withSingle(fn, options?)`

用在 class 的方法上時選裝飾器，用在一般函式時選包裝函式。不需要設定時，`@single()` 可以寫成 `@single`。

| 選項        | 說明                                                                                       |
| ----------- | ------------------------------------------------------------------------------------------ |
| `mode`      | 執行中再次呼叫時怎麼處理，見下表。預設 `'coalesce'`                                        |
| `keygen`    | 收到參數陣列，回傳用來區分呼叫的 key。預設不看參數，所有呼叫都視為相同                     |
| `matchKeys` | 自訂兩個 key 是否相同，例如比較物件內容                                                    |
| `abortKind` | 中止時呼叫端得到的結果：`'throw'`（預設）以 `AbortedError` reject，`'silent'` 永遠不會完成 |
| `isolated`  | 只有裝飾器才有。預設 `true`，每個實體各自獨立；`false` 改為整個 class 共用                 |

| `mode`       | 執行中再次呼叫                                                                                                                       |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| `'coalesce'` | 一起等待，共用結果                                                                                                                   |
| `'lock'`     | 立刻以 `LockedError` reject                                                                                                          |
| `'switch'`   | 由最新的呼叫接手等待，先前等待的以 `AbortedError` reject。**函式不會重新執行**，拿到的是第一次呼叫的參數算出的結果，因此不適合搜尋框 |

### 中止

| 函式                               | 說明                                                           |
| ---------------------------------- | -------------------------------------------------------------- |
| `abortSingleFunction(fn, kind?)`   | 中止 `withSingle` 函式，所有等待的呼叫都會結束                 |
| `abortSingles(instance, methods)`  | 中止某個實體的一個或幾個方法。`isolated: false` 時請傳入 class |
| `abortAllSingles(instance, kind?)` | 中止某個實體的全部 `@single()` 方法                            |

中止後的下一次呼叫會重新執行，不必等舊的結束。沒有人接的呼叫被中止，或被 `'switch'` 換掉時，不會報錯。

`methods` 的 key 是方法名稱，例如 `abortSingles(this, { load: true, submit: 'silent' })`。填 `true` 照這個方法的 `abortKind`，`undefined` 則不中止。名稱不是方法時會丟出錯誤，而且一個都不會中止。

### 型別

| 型別                | 說明                |
| ------------------- | ------------------- |
| `SingleMode`        | `mode` 的三種值     |
| `SingleOptions`     | `@single` 的選項    |
| `WithSingleOptions` | `withSingle` 的選項 |

## 注意

- 裝飾器需要開啟 TypeScript 的 `experimentalDecorators`，實體不能是凍結的物件。
- 一律回傳 Promise，即使原本的函式是同步的。
- 執行中的呼叫一直沒有回應時，後面的呼叫也會一直等。請替請求設定逾時，例如 `fetch(url, { signal: AbortSignal.timeout(10_000) })`。
