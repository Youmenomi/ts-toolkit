# abort

讓執行到一半的非同步函式可以從外部中止，它等待的其他函式也一起停下來。

## 為什麼需要

使用者離開頁面時，「載入資料 → 整理 → 再載入明細」可能才跑到一半。用 `AbortController` 要自己保管 controller、把 `signal` 一層一層傳下去，步驟之間還要檢查是否該停。

這裡只要標記哪些函式可以中止，並用 `guard()` 等待。中止最外層，整串都會停，進行中的請求也會取消。如果只是要取消一個 `fetch`，直接用 `AbortController` 就好。

## 用法

```ts
import {
  abortable,
  abortAllMethods,
  abortScope,
} from '@youmenomi/ts-toolkit/decorate-kit/abort';

class OrderPage {
  @abortable
  async open(id: number) {
    const { guard } = abortScope(); // 在第一行取一次
    await guard(this.load(`/api/orders/${id}`));
    await guard(this.load(`/api/orders/${id}/items`)); // 已中止就不會執行
  }

  @abortable
  async load(url: string) {
    const { guard } = abortScope(); // 每個函式取自己的
    const response = await guard.fetch(url); // 中止時會取消請求
    return guard(response.json());
  }

  dispose() {
    abortAllMethods(this);
  }
}

const page = new OrderPage();
page.open(1);
page.dispose();
```

一般函式改用 `withAbort(fn)` 包裝，用 `abortFunction(fn)` 中止。

## 函式裡要怎麼寫

> **`await` 後面一律是 `guard`，而且要直接包住那個呼叫。**

```ts
import {
  AbortedError,
  abortScope,
  withAbort,
} from '@youmenomi/ts-toolkit/decorate-kit/abort';

const load = withAbort(async (url: string) => {
  const { guard } = abortScope();
  const response = await guard.fetch(url);
  return guard(response.json());
});

export const openOrder = withAbort(async (id: number) => {
  const { guard } = abortScope(); // 1
  try {
    await guard.delay(300);
    const order = await guard(load(`/api/orders/${id}`)); // 2
    const [items, coupons] = await guard.all([
      load(`/api/orders/${id}/items`), // 3
      load(`/api/orders/${id}/coupons`),
    ]);
    console.log(order, items, coupons);
  } catch (error) {
    if (error instanceof AbortedError) throw error; // 4
    console.error('載入失敗', error);
  } finally {
    await fetch('/api/logs', { method: 'POST' }); // 5
  }
});
```

1. **`abortScope()` 只能在第一個 `await` 之前呼叫一次。**
2. **要一起停的每一層都要包**：函式用 `withAbort` 或 `@abortable`，呼叫用 `guard()`。
3. **同時等待好幾個時用 `guard.all()`、`guard.allSettled()` 或 `guard.race()`**，呼叫直接放進去。
4. **`catch` 遇到 `AbortedError` 要再丟出去**，否則函式會繼續往下跑。
5. **`finally` 裡的清理不要用 `guard`**，中止後它會立刻丟出錯誤，不會等清理完成。

請求要用 `guard.fetch(url)`。`guard(fetch(url))` 中止時只是不再等待，請求不會取消。

`guard()` 靠呼叫回傳的 Promise 認出它，先包一層就認不出來。以下 ❌ 的寫法在中止後，`a`、`b` 會繼續跑，而且**不會有警告**：

| 想做的事     | ✅                      | ❌                               |
| ------------ | ----------------------- | -------------------------------- |
| 同時等待     | `guard.all([a(), b()])` | `guard(Promise.all([a(), b()]))` |
| 接著處理結果 | `guard(a()).then(fn)`   | `guard(a().then(fn))`            |
| 處理錯誤     | `guard(a()).catch(fn)`  | `guard(a().catch(fn))`           |
| 多包一層函式 | `guard((() => a())())`  | `guard((async () => a())())`     |

也不要寫 `Promise.allSettled([guard(a()), guard(b())])`，它會把中止當成一種結果，函式會繼續往下執行。

> **漏包的地方，正常執行時看不出來。** 要真的中止、又剛好停在那裡，console 才會出現警告。最好[幫自己的流程寫中止測試](testing.md)。

## 要不要一起中止

**有 `guard()` 就一起中止，沒有就各自獨立。**

```ts
import {
  abortScope,
  withAbort,
} from '@youmenomi/ts-toolkit/decorate-kit/abort';

const loadProfile = withAbort(async () => {});
const pollBalance = withAbort(async () => {});

export const login = withAbort(async () => {
  const { guard } = abortScope();
  await guard(loadProfile()); // login 中止，它也中止
  pollBalance(); // login 中止後仍會繼續，要自己中止
});
```

- **只中止子流程**：等待它的上層會收到 `AbortedError`。
- **同一個呼叫被好幾個流程 `guard()`**：最後一個流程也中止時，它才會中止。
- **`guard.race()` 較慢的呼叫，以及 `guard.all()` 有一個失敗時的其他呼叫**：和原生的一樣會繼續執行。
- **[`retry`](../retry/README.md) 的呼叫**：同樣會一起中止。
- **[`single`](../single/README.md) 的呼叫**：不會一起中止，因為可能還有別人在等結果，只是不再等待。
- **同一個方法疊了兩個裝飾器**，例如 `@retryable(...)` 加上 `@abortable`：自動連在一起。

## 處理中止的錯誤

- **不管結果的呼叫**，例如 `onclick = () => { load(); }`：不用處理，中止時不會報錯。真正的錯誤照常顯示。
- **`await` 它的人**：會收到 `AbortedError`，才有機會收尾。

不報錯的只有被中止的那個呼叫。外面還有一般的 `async` 函式、`.then()`，或沒有一起中止的上層（包括 `retry` 和 `single`）時，最外層要自己接住，否則會出現 `Uncaught (in promise)`：

```ts
import {
  AbortedError,
  abortScope,
  withAbort,
} from '@youmenomi/ts-toolkit/decorate-kit/abort';

const load = withAbort(async () => {
  await abortScope().guard.fetch('/api/data');
});

async function refresh() {
  document.body.classList.add('loading');
  try {
    await load();
  } finally {
    document.body.classList.remove('loading'); // 中止時也會執行
  }
}

refresh().catch((error) => {
  if (!(error instanceof AbortedError)) throw error;
});
```

## 進階

### 把 `guard` 傳給一般函式

抽出來的函式不必自己也包成 `withAbort`：

```ts
import type { AbortScope } from '@youmenomi/ts-toolkit/decorate-kit/abort';

export async function readAll(files: File[], guard: AbortScope['guard']) {
  const texts: string[] = [];
  for (const file of files) texts.push(await guard(file.text()));
  return texts;
}
// 在可中止的函式裡：await guard(readAll(files, guard))
```

### 搭配 `AbortController`

- **其他支援 `signal` 的 API**：傳入 `abortScope()` 的 `signal`，中止時連工作本身也會取消。
- **只取消單一請求**：`guard.fetch(url, { signal: controller.signal })`。這時收到的是原生的 `AbortError`，不是 `AbortedError`。
- **用外部的 `signal` 中止整個流程**：`signal.addEventListener('abort', () => abortFunction(fn), { once: true })`。

### 自己寫裝飾器

疊在 `@abortable` 外面的裝飾器**不要寫成 `async`，要回傳原本的 Promise**，`guard()` 才認得出來：

```ts
import { resolveWith } from '@youmenomi/ts-toolkit/decorate-kit';

export const log = () =>
  resolveWith(({ original, thisArg, args }) => {
    const promise = original.apply(thisArg, args);
    promise.then(
      () => console.log('完成'),
      () => console.log('失敗或中止'),
    );
    return promise;
  });
```

## API

### 設定

| 函式                      | 說明                                           |
| ------------------------- | ---------------------------------------------- |
| `withAbort(fn, options?)` | 包裝函式，回傳可以中止的版本                   |
| `@abortable(options?)`    | 方法裝飾器，作用相同。不需要設定時可以省略括號 |

`options.abortKind` 決定中止時，`await` 的人得到什麼：

| `abortKind`       | 結果                                                                        |
| ----------------- | --------------------------------------------------------------------------- |
| `'throw'`（預設） | 收到 `AbortedError`                                                         |
| `'silent'`        | 永遠停在那個 `await`，後面的程式和 `finally` 都不會執行。需要收尾時不要使用 |

### 中止

| 函式                               | 說明                                  |
| ---------------------------------- | ------------------------------------- |
| `abortFunction(fn, kind?)`         | 中止 `withAbort` 函式所有執行中的呼叫 |
| `abortMethods(instance, methods)`  | 中止某個實體的一個或幾個方法          |
| `abortAllMethods(instance, kind?)` | 中止某個實體的全部 `@abortable` 方法  |

`kind` 是這次改用的 `abortKind`，不填就照原本的設定。中止只影響執行中的呼叫，之後可以再次呼叫。

`methods` 的 key 是方法名稱，例如 `abortMethods(this, { play: true, load: 'silent' })`：

| 值                      | 作用                           |
| ----------------------- | ------------------------------ |
| `true`                  | 中止，照這個方法的 `abortKind` |
| `'throw'` 或 `'silent'` | 中止，這次改用指定的方式       |
| `undefined`             | 不中止，和沒有寫這個 key 一樣  |

`private` 方法不會出現在編輯器提示裡，但可以直接寫。名稱不是方法時會丟出錯誤，而且一個都不會中止。

### `abortScope()`

回傳這次呼叫專用的工具，`await` 之後也能繼續使用。`retry` 和 `single` 包裝的函式裡也能呼叫。

| 欄位                         | 說明                                                                   |
| ---------------------------- | ---------------------------------------------------------------------- |
| `guard(promise)`             | 等待任何 Promise。中止時不再等待；如果它是可中止函式的呼叫，也一起中止 |
| `guard.all(promises)`        | 同時等待好幾個，結果和 `Promise.all()` 相同                            |
| `guard.allSettled(promises)` | 同時等待好幾個，結果和 `Promise.allSettled()` 相同                     |
| `guard.race(promises)`       | 同時等待好幾個，結果和 `Promise.race()` 相同                           |
| `guard.fetch(input, init?)`  | 中止時會取消請求的 `fetch`。`init.signal` 仍然有效                     |
| `guard.delay(ms)`            | 等待一段時間，中止時立刻結束                                           |
| `signal`                     | 這次呼叫的 `AbortSignal`，交給支援它的 API                             |
| `abortSelf()`                | 中止自己和子流程，後面不會執行                                         |

### 偵錯

`onAbortEvent(listener)` 會收到下列警告，並回傳取消監聽的函式。警告也會顯示在 console。

| `event.type`     | 意思                                                                                             |
| ---------------- | ------------------------------------------------------------------------------------------------ |
| `'unguarded'`    | 中止時正在等待沒有包 `guard()` 的 Promise，所以沒有停下來                                        |
| `'swallowed'`    | 接住了自己的 `AbortedError`，沒有再丟出去，並且跑到了結束                                        |
| `'lost-control'` | 函式已經結束，但 `guard()` 包住的子流程還在執行。通常是忘了 `await`，或是 `race`、`all` 沒等到的 |

讀取 `signal` 的函式視為自行處理中止，不會出現 `unguarded`。`retry` 和 `single` 包裝的函式有呼叫 `abortScope()` 時才會檢查。

`event` 另有 `node`（發生警告的流程，`node.name` 是函式名稱）和 `meta`（相關數量）。

### 型別

`AbortScope`、`AbortedError`、`AbortKind`、`AbortOptions`、`AbortEvent`、`AbortEventType`、`AbortEventListener`。

## 注意

裝飾器需要開啟 TypeScript 的 `experimentalDecorators`，實體不能是凍結的物件。
