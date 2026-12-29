# memo

記住算過的結果，下次直接使用。

## 為什麼需要

重複的計算或查詢，通常會用一個 `Map` 存起來，再自己處理「有沒有存過」「key 怎麼決定」「什麼時候清掉」。存的是 Promise 時，還要記得把失敗的移除，否則之後每次都會拿到同一個錯誤。

`memo` 把這些變成一行，失敗的結果也會自動移除。

## 用法

```ts
import {
  clearMemoCache,
  memo,
  memoize,
} from '@youmenomi/ts-toolkit/decorate-kit/memo';

class UserApi {
  @memo()
  async profile(id: number) {
    return fetch(`/api/users/${id}`);
  }
}

const api = new UserApi();
api.profile(1);
api.profile(1); // 直接使用快取
clearMemoCache(api, 'profile', [1]); // 只清除 id 為 1 的快取

const area = memoize((width: number, height: number) => width * height, {
  keygen: ([width, height]) => `${width}x${height}`,
});
area(3, 4); // 12
```

Promise 失敗時會移出快取，並以 `console.error` 記錄，下次呼叫會重新執行。

## API

### `@memo(options?)`、`memoize(fn, options?)`

用在 class 的方法上時選裝飾器，用在一般函式時選包裝函式。不需要設定時，`@memo()` 可以寫成 `@memo`。

| 選項          | 說明                                                                                                |
| ------------- | --------------------------------------------------------------------------------------------------- |
| `keygen`      | 收到參數陣列，回傳快取的 key。預設只看第一個參數                                                    |
| `matchKeys`   | 自訂兩個 key 是否相同，例如比較物件內容。每次查詢都會逐筆比對，常被呼叫時建議改用 `keygen` 產生字串 |
| `createCache` | 換成自己的快取，例如有數量上限的快取。需要實作 `ICache`，預設使用 `Map`                             |
| `isolated`    | 只有裝飾器才有。預設 `true`，每個實體各自獨立；`false` 改為整個 class 共用                          |

### 清除快取

| 函式                                      | 說明                                                  |
| ----------------------------------------- | ----------------------------------------------------- |
| `clearMemoCache(instance, method, args?)` | 清除某個方法的快取；傳入 `args` 時只清除那一筆        |
| `clearMemoCache(fn, args?)`               | 清除 `memoize` 函式的快取                             |
| `clearAllMemoCaches(instance)`            | 清除某個實體的全部快取，不含 `isolated: false` 的方法 |

`method` 不是方法的名稱時會丟出錯誤，避免打錯字卻沒有發現。

### 型別

`ICache<K, V>` 是 `createCache` 要回傳的快取。需要 `has`、`get`、`set`、`delete`、`clear`，並且可以用 `for...of` 逐筆取得 `[key, value]`。原生 `Map` 就符合。

## 注意

- 裝飾器需要開啟 TypeScript 的 `experimentalDecorators`，實體不能是凍結的物件。
- 預設只看第一個參數。結果也取決於其他參數時，請用 `keygen` 把它們算進去，否則會拿到錯的結果。
- 快取沒有數量上限，也不會過期。參數種類很多時，請自行清除，或用 `createCache` 換掉。
