# safe-catcher

把例外變成回傳值，成功和失敗用同一種方式處理。

## 為什麼需要

用 `try/catch` 時，結果要先宣告在外面才能在後面使用，也容易一次包住太多行，攔到不是你要處理的錯誤。

這裡每個呼叫各有自己的結果，要嘛是 `{ done }`，要嘛是 `{ caught }`。沒有先檢查就取值，TypeScript 會直接報錯，不會忘記處理失敗。

## 用法

```ts
import { isCaught, safeAwait } from '@youmenomi/ts-toolkit/safe-catcher';

const loadUser = async (id: number) => {
  if (id < 0) throw new Error('bad id');
  return { id, name: 'Amy' };
};

const result = await safeAwait(loadUser(1));
if (isCaught(result)) {
  console.error('載入失敗', result.caught);
} else {
  console.log(result.done.name); // Amy
}
```

同步的函式使用 `safeCall`，例如解析可能損壞的 JSON：

```ts
import { isCaught, safeCall } from '@youmenomi/ts-toolkit/safe-catcher';

const saved = safeCall(JSON, JSON.parse, '{"theme":"dark"}');
const settings = isCaught(saved) ? {} : saved.done;
console.log(settings); // { theme: 'dark' }
```

## API

| 函式                                           | 說明                                                             |
| ---------------------------------------------- | ---------------------------------------------------------------- |
| `safeAwait(promise)`                           | 等待 Promise，回傳的 Promise 不會 reject                         |
| `safeCall(thisArg, fn, ...args)`               | 呼叫同步函式，參數順序與 `Function.prototype.call` 相同          |
| `safeApply(thisArg, fn, args?)`                | 作用相同，參數以陣列傳入                                         |
| `isCaught(result)`                             | 判斷是否失敗，之後就能安全取用 `caught` 或 `done`                |
| `formatResult(result, { doneKey, caughtKey })` | 把 `done` 和 `caught` 換成自己的欄位名稱，例如 `data` 和 `error` |

`thisArg` 是執行時的 `this`，函式用不到時傳 `undefined`。

### 型別

| 型別            | 說明                                   |
| --------------- | -------------------------------------- |
| `SafeResult<T>` | `{ done: T }` 或 `{ caught: unknown }` |

## 注意

- 請用 `isCaught()` 判斷，不要用 `if (result.caught)`。程式可以丟出 `undefined`、`0` 這類值，直接判斷會漏掉。
- `safeCall` 和 `safeApply` 不會等待。傳入非同步函式時，`done` 是 Promise，之後的失敗不會被攔下，請改用 `safeAwait(fn())`。
- `safeAwait(fn())` 只處理 Promise 的失敗。`fn` 如果不是 `async` 函式，又在回傳 Promise 之前就丟出錯誤，不會被攔下。
