# selection-limit

檢查加選後會不會超過數量上限，或選到互斥的選項，並告訴你違反哪一條。

## 為什麼需要

選項之間常有限制：「不吃辣」和「大辣」不能一起選、加料最多三種。每條限制各寫一個 `if`，規則一多就很難看出全貌，也容易漏掉一些情況：

- 已經選了的再點一次，不應該算成多選一個。
- 一次加入多個選項時，例如「重複上次的訂單」，它們彼此之間也可能衝突。

這裡把限制寫成一張表，用同一個函式檢查。

## 用法

```ts
import { findExceededLimit } from '@youmenomi/ts-toolkit/selection-limit';

const limits = [
  { options: ['no-spice', 'extra-spice'], message: '辣度只能選一種' },
  {
    options: ['egg', 'cheese', 'corn', 'bacon'],
    max: 3,
    message: '加料最多三種',
  },
] as const;

findExceededLimit(limits, ['no-spice'], ['extra-spice'])?.message; // 辣度只能選一種
findExceededLimit(limits, ['egg', 'corn'], ['bacon']); // undefined，可以選
findExceededLimit(limits, ['egg', 'corn'], ['bacon', 'cheese'])?.message; // 加料最多三種
```

加上 `as const`，選項打錯字時 TypeScript 會提示。

限制可以附帶任何欄位，例如錯誤訊息或多國語系的 key，回傳的就是違反的那一條，可以直接取用。

## API

### `findExceededLimit(limits, selected, adding)`

回傳第一條會超過的限制，都沒有超過時回傳 `undefined`。

| 參數       | 說明                                       |
| ---------- | ------------------------------------------ |
| `limits`   | 所有限制，依序檢查                         |
| `selected` | 目前已選的選項，陣列或 `Set`               |
| `adding`   | 準備加入的選項，陣列或 `Set`，可以一次多個 |

### `SelectionLimit`

| 欄位      | 說明                               |
| --------- | ---------------------------------- |
| `options` | 一起計算數量的選項                 |
| `max`     | 最多選幾個，預設為 `1`，也就是互斥 |

## 注意

- 只檢查與 `adding` 有關的限制。原本就已經超過的其他限制，不會影響這次加選。
- 只檢查上限，不檢查「至少選幾個」。
- 只有一條簡單的上限時，直接寫 `selected.length < 5` 就好。
