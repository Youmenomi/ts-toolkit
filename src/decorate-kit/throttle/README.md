# throttle

每段時間最多執行一次，例如捲動。

## 為什麼需要

捲動、拖曳和縮放視窗時，事件會連續觸發很多次，但不需要每次都處理。只記錄「上次執行的時間」來擋，又會漏掉最後一次，讓畫面停在不正確的位置。

這裡第一次立刻執行，之後每段時間最多一次，結束時再用最後的參數補一次。只想在停下來之後執行，請用 [`debounce`](../debounce/README.md)。

## 用法

```ts
import {
  cancelThrottle,
  throttle,
  withThrottle,
} from '@youmenomi/ts-toolkit/decorate-kit/throttle';

const onScroll = withThrottle(() => console.log(scrollY), 100);
addEventListener('scroll', onScroll);
// 離開畫面時
removeEventListener('scroll', onScroll);
onScroll.cancel();

class Slider {
  @throttle(200)
  async report(value: number) {
    return fetch(`/api/volume/${value}`, { method: 'PUT' });
  }

  dispose() {
    cancelThrottle(this, 'report');
  }
}

const slider = new Slider();
slider.report(10); // 立刻送出
slider.report(20); // 略過，與下一個共用結果
slider.report(30); // 200 毫秒後送出
```

瀏覽器會拖慢背景分頁的 `setTimeout`，最久可達一分鐘。這裡以實際經過的時間為準，回到分頁時如果時間已到，會立刻執行。

## API

### `@throttle(ms, options?)`、`withThrottle(fn, ms, options?)`

用在 class 的方法上時選裝飾器，用在一般函式時選包裝函式。

| 選項       | 預設   | 說明                                                          |
| ---------- | ------ | ------------------------------------------------------------- |
| `leading`  | `true` | 第一次呼叫時立刻執行                                          |
| `trailing` | `true` | 時間到時，如果期間還有其他呼叫，用最後的參數再執行一次        |
| `isolated` | `true` | 只有裝飾器才有。每個實體各自獨立；`false` 改為整個 class 共用 |

`trailing: false` 時，期間內的呼叫會共用第一次的結果。兩者不能同時為 `false`。

### 取消與立刻執行

| 包裝函式      | 裝飾器                             | 說明                                                                     |
| ------------- | ---------------------------------- | ------------------------------------------------------------------------ |
| `fn.cancel()` | `cancelThrottle(instance, method)` | 取消等待執行的呼叫，它們會以 [`AbortedError`](../abort/README.md) reject |
| `fn.flush()`  | `flushThrottle(instance, method)`  | 立刻執行等待中的呼叫並回傳結果。沒有時回傳 `undefined`                   |

`method` 不是方法的名稱時，`cancelThrottle` 會丟出錯誤，`flushThrottle` 則會 reject，避免打錯字卻沒有發現。

### 型別

| 型別                     | 說明                      |
| ------------------------ | ------------------------- |
| `TimingOptions`          | `withThrottle` 的選項     |
| `DecoratorTimingOptions` | `@throttle` 的選項        |
| `TimedFunction`          | `withThrottle` 回傳的函式 |

這些型別與 [`debounce`](../debounce/README.md) 共用。

## 注意

- 裝飾器需要開啟 TypeScript 的 `experimentalDecorators`，實體不能是凍結的物件。
- 一律回傳 Promise，即使原本的函式是同步的。
- 延後執行的部分不屬於呼叫它的流程，中止上層時不會取消，請用 `cancel`。已經開始執行的也不會取消。
