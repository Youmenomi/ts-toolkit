# data-routing

一個狀態改變時，相關的資料一起重新載入（MobX）。

## 為什麼需要

切換語系時，文字、公告、圖片設定都要跟著重抓。如果每個地方各自監聽、各自載入，就要各自處理快速切換的問題：連點十次就下載十次，舊語系的資料晚到還會蓋掉新的。

`DataRoutingStore` 把「狀態」和「依賴它的資料」集中登記，切換時統一重跑。

## 用法

```ts
import {
  DataRoutingStore,
  defineRouteDataKey,
} from '@youmenomi/ts-toolkit/data-routing';

type Messages = { hello: string };
// key 帶著資料型別，之後取用不必再轉型
const COMMON = defineRouteDataKey<Messages>('common');

const i18n = new DataRoutingStore<'en' | 'zh'>({ timeout: 10_000 });
// 登記載入方式，切換語系時會以新的語系呼叫
i18n.set(COMMON, async (lang) => (await fetch(`/i18n/${lang}.json`)).json());

async function main() {
  await i18n.change('zh');
  console.log(i18n.get(COMMON).hello); // 型別為 string，可被 MobX 追蹤
}
main();
```

## 連續切換時

正在載入時只記住最後一次要求，等當前這次跑完再載入它，中間的全部略過。例如下載要 300 毫秒，每 50 毫秒切換一次、連切 10 次，每項資料只下載 3 次。

- 已經有下一個要載入時，當前的結果不再寫入，因此畫面不會閃過舊語系。
- 切回正在載入的語系時，直接沿用，不重新下載。
- 被略過的 `change()` 會等到最後一次載入完成，並拿到最後一次的結果。
- 切換途中用 `append()` 新增的資料，會用最後的語系載入。

## API

### `new DataRoutingStore<TState>(options?)`

| 參數      | 型別                   | 說明                                                                                               |
| --------- | ---------------------- | -------------------------------------------------------------------------------------------------- |
| `timeout` | `number`，選填         | 每項載入最多等待幾毫秒，逾時視為失敗。預設不限時                                                   |
| `deep`    | `boolean`，預設 `true` | 載入的資料是否轉為 MobX 深層可觀察物件。資料只會整份替換時設為 `false`，大型資料的載入成本會低很多 |

### 登記與載入

| 方法                  | 說明                                                      |
| --------------------- | --------------------------------------------------------- |
| `set(id, loader)`     | 登記載入函式，不會立刻載入。`loader` 會收到目前的狀態     |
| `append(id, loader)`  | 登記並立刻以目前的狀態載入                                |
| `unset(id, isClear?)` | 移除載入函式，預設一併清除資料；傳入 `false` 可以保留資料 |
| `change(state)`       | 切換狀態，重新載入全部資料                                |
| `load(id)`            | 以目前的狀態重新載入一項                                  |
| `reload()`            | 以目前的狀態重新載入全部                                  |

`change()` 和 `reload()` 回傳全部的載入結果，`append()` 和 `load()` 回傳單項結果。

### 讀取與清除

| 成員                              | 說明                               |
| --------------------------------- | ---------------------------------- |
| `get(id)`                         | 取得資料，還沒載入過會丟出錯誤     |
| `hasData(id)`                     | 是否已有資料                       |
| `hasLoader(id)`                   | 是否已登記載入函式                 |
| `currState`                       | 目前的狀態，在全部載入結束後才更新 |
| `clearData(id)`、`clearAllData()` | 清除資料，保留載入函式             |
| `dispose()`                       | 清除全部資料和載入函式             |

### 輔助函式

| 函式                                  | 說明                                                                   |
| ------------------------------------- | ---------------------------------------------------------------------- |
| `defineRouteDataKey<T>(description?)` | 建立帶有資料型別的 key。key 也可以是任意值，但取得的型別會是 `unknown` |
| `isCaught(result)`                    | 判斷載入結果是否失敗，來自 [`safe-catcher`](../safe-catcher/README.md) |

載入結果成功時為 `{ done: 資料 }`，失敗時為 `{ caught: 錯誤 }`。一項失敗不會中斷其他項，也會保留原本的資料：

```ts
import { DataRoutingStore, isCaught } from '@youmenomi/ts-toolkit/data-routing';

const store = new DataRoutingStore<string>();
store.set('news', () => Promise.reject(new Error('offline')));

async function main() {
  const results = await store.change('zh');
  const failed = results.filter(isCaught);
  console.log(failed.length); // 1
}
main();
```

### 型別

| 型別                 | 說明                            |
| -------------------- | ------------------------------- |
| `DataRoutingOptions` | 建構參數                        |
| `RouteDataKey<T>`    | `defineRouteDataKey` 建立的 key |
| `SafeResult<T>`      | 單項載入結果                    |

## 注意

- 需要安裝 `mobx` 6。
- 各項資料載入完就寫入，不是同一瞬間一起換掉，切換期間可能新舊並存。
- 切換途中再次切換，要等當前這次載入結束才會開始。載入可能一直沒有回應時，請設定 `timeout`，否則後面的切換會一直等待。
- `timeout` 只是不再等待，並不會取消已經送出的請求。
- 不含快取，切回以前看過的語系會重新下載。需要時可以在 `loader` 裡用 [`memoize`](../decorate-kit/memo/README.md)。
