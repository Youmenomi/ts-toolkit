# decorate-kit

用裝飾器或包裝函式處理重複請求、快取、執行頻率、中止和重試，也能用來寫自己的裝飾器。

## 為什麼需要

「執行中就不要再送一次」和「算過就不要再算」通常會在每個方法裡各寫一組旗標、暫存變數和清除邏輯，也常漏掉失敗時的處理。

這裡把它們變成一行裝飾器，方法本身只留下真正要做的事。

## 內建工具

點名稱可以看用法和完整 API。

| 工具                     | 裝飾器         | 包裝函式         | 作用                                           |
| ------------------------ | -------------- | ---------------- | ---------------------------------------------- |
| [`abort`](./abort)       | `@abortable()` | `withAbort()`    | 離開畫面時停下整串流程，連同它呼叫的函式和請求 |
| [`retry`](./retry)       | `@retryable()` | `withRetry()`    | 自己決定何時重試、等多久，也能隨時中止         |
| [`memo`](./memo)         | `@memo()`      | `memoize()`      | 記住算過的結果，下次直接使用                   |
| [`single`](./single)     | `@single()`    | `withSingle()`   | 執行中再次呼叫時共用結果，或直接拒絕           |
| [`debounce`](./debounce) | `@debounce()`  | `withDebounce()` | 停止呼叫一段時間後才執行，例如搜尋框           |
| [`throttle`](./throttle) | `@throttle()`  | `withThrottle()` | 每段時間最多執行一次，例如捲動                 |

用在 class 的方法上時選裝飾器，用在一般函式時選包裝函式。

`@abortable`、`@memo` 和 `@single` 不需要設定時可以省略括號，兩種寫法相同。`@retryable`、`@debounce` 和 `@throttle` 一定要給參數，少寫括號會直接丟出錯誤。

每個工具都從自己的路徑匯入，例如 `decorate-kit/abort`。`memo`、`single`、`debounce`、`throttle` 也可以一起從 `decorate-kit` 匯入。

## 寫自己的裝飾器：`resolveWith`

上面的工具都是用 `resolveWith` 和 `withResolve` 寫成的。例如記錄每次呼叫：

```ts
import { resolveWith } from '@youmenomi/ts-toolkit/decorate-kit';

const log = resolveWith(({ propertyKey, original, thisArg, args }) => {
  console.log(String(propertyKey), args);
  return original.apply(thisArg, args);
});

class Cart {
  @log
  add(item: string) {
    return item;
  }
}

new Cart().add('tea'); // add ['tea']
```

### API

| 函式                        | 說明                                            |
| --------------------------- | ----------------------------------------------- |
| `resolveWith(resolver)`     | 建立裝飾器，每次呼叫方法時改為執行 `resolver`   |
| `withResolve(fn, resolver)` | `resolveWith` 的包裝函式版本                    |
| `decorateWith(factory)`     | 較底層的寫法，由 `factory` 回傳取代原方法的函式 |
| `withWrapper(fn, factory)`  | `decorateWith` 的包裝函式版本                   |

`resolver` 會收到 `original`（原函式）、`thisArg`、`args`、`wrapper`（包裝後的函式），裝飾器還會有 `propertyKey`。

## 注意

- 裝飾器需要開啟 TypeScript 的 `experimentalDecorators`，實體不能是凍結的物件。
