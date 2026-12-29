# debounce

停止呼叫一段時間後才執行，例如搜尋框。

## 為什麼需要

使用者打字時，每個字都會觸發一次搜尋，但只有最後一次有用。自己用 `setTimeout` 處理，前面的呼叫拿不到結果，離開畫面時也常忘了取消。

這裡每次呼叫都重新計時，停下來才用最後的參數執行，所有等待的呼叫都會拿到那一次的結果。想在持續呼叫的期間也固定執行，請用 [`throttle`](../throttle/README.md)。

## 用法

```ts
import {
  cancelDebounce,
  debounce,
  withDebounce,
} from '@youmenomi/ts-toolkit/decorate-kit/debounce';

class SearchBox {
  @debounce(300)
  async search(text: string) {
    return fetch(`/api/search?q=${text}`);
  }

  dispose() {
    cancelDebounce(this, 'search');
  }
}

const box = new SearchBox();
box.search('t');
box.search('tea'); // 只送出這一次，兩個呼叫都拿到它的結果

const save = withDebounce((text: string) => console.log('已儲存', text), 1000);
save('草稿');
save.flush(); // 不等了，立刻儲存
```

瀏覽器會拖慢背景分頁的 `setTimeout`，最久可達一分鐘。這裡以實際經過的時間為準，回到分頁時如果時間已到，會立刻執行。

## API

### `@debounce(ms, options?)`、`withDebounce(fn, ms, options?)`

用在 class 的方法上時選裝飾器，用在一般函式時選包裝函式。

| 選項       | 預設    | 說明                                                          |
| ---------- | ------- | ------------------------------------------------------------- |
| `leading`  | `false` | 第一次呼叫時立刻執行                                          |
| `trailing` | `true`  | 時間到時，如果期間還有其他呼叫，用最後的參數再執行一次        |
| `isolated` | `true`  | 只有裝飾器才有。每個實體各自獨立；`false` 改為整個 class 共用 |

`trailing: false` 時，期間內的呼叫會共用第一次的結果，這時 `leading` 要設為 `true`。兩者不能同時為 `false`。

### 取消與立刻執行

| 包裝函式      | 裝飾器                             | 說明                                                                     |
| ------------- | ---------------------------------- | ------------------------------------------------------------------------ |
| `fn.cancel()` | `cancelDebounce(instance, method)` | 取消等待執行的呼叫，它們會以 [`AbortedError`](../abort/README.md) reject |
| `fn.flush()`  | `flushDebounce(instance, method)`  | 立刻執行等待中的呼叫並回傳結果。沒有時回傳 `undefined`                   |

`method` 不是方法的名稱時，`cancelDebounce` 會丟出錯誤，`flushDebounce` 則會 reject，避免打錯字卻沒有發現。

### 型別

| 型別                     | 說明                      |
| ------------------------ | ------------------------- |
| `TimingOptions`          | `withDebounce` 的選項     |
| `DecoratorTimingOptions` | `@debounce` 的選項        |
| `TimedFunction`          | `withDebounce` 回傳的函式 |

這些型別與 [`throttle`](../throttle/README.md) 共用。

## 注意

- 裝飾器需要開啟 TypeScript 的 `experimentalDecorators`，實體不能是凍結的物件。
- 一律回傳 Promise，即使原本的函式是同步的。
- 延後執行的部分不屬於呼叫它的流程，中止上層時不會取消，請用 `cancel`。已經開始執行的也不會取消。
