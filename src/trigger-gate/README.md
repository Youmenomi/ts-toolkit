# trigger-gate

狀況持續夠久才行動，偶爾的波動不會誤觸發。

## 為什麼需要

網路變慢時要降低影片畫質，但什麼時候該降？

- **一變慢就降**：網路抖一下就切換，畫質來回跳。
- **連續慢 10 秒才降**：中間只要恢復一秒就重新計算，網路時好時壞時永遠不會降。

`TriggerGate` 改用累積點數：變慢加 1 點，恢復扣 1 點，滿 10 點才觸發。短暫恢復不會前功盡棄，短暫變慢也不會誤觸發。

## 用法

```ts
import { TriggerGate } from '@youmenomi/ts-toolkit/trigger-gate';

const gate = new TriggerGate(3); // 滿 3 點觸發

gate.push(true); // false，1 點
gate.push(true); // false，2 點
gate.push(false); // false，恢復一次，剩 1 點
gate.push(true); // false，2 點
gate.push(true); // true，滿 3 點
```

### 依 FPS 自動調整畫質

先用 [`moving-average`](../moving-average/README.md) 把 FPS 變平滑，再用兩個 `TriggerGate` 分別決定升和降：

```ts
import { MovingAverage } from '@youmenomi/ts-toolkit/moving-average';
import { TriggerGate } from '@youmenomi/ts-toolkit/trigger-gate';

const VIDEO_FPS = 30;
const LOWEST = 2; // 畫質由高到低：0、1、2
let quality = 0;

const fps = new MovingAverage(10);
const down = new TriggerGate(10);
const up = new TriggerGate(10);

function changeQuality(next: number) {
  quality = next;
  // 換了畫質，之前的紀錄不再適用
  fps.flush();
  down.reset();
  up.reset();
}

// 每秒呼叫一次
function onStats(currentFps: number) {
  const average = fps.push(currentFps);

  if (quality < LOWEST && down.push(average < VIDEO_FPS * 0.85)) {
    changeQuality(LOWEST); // 變差時直接降到最低，先求順暢
  } else if (quality > 0 && up.push(average >= VIDEO_FPS * 0.95)) {
    changeQuality(quality - 1); // 恢復時一次只升一級
  }
}

for (let second = 0; second < 10; second++) onStats(12);
console.log(quality); // 2
for (let second = 0; second < 10; second++) onStats(30);
console.log(quality); // 1
```

升和降的門檻要隔開，例如 85% 和 95%，才不會在同一個數值附近來回切換。

## API

### `new TriggerGate(full = 10, decay = 1)`

| 參數    | 型別     | 說明                                       |
| ------- | -------- | ------------------------------------------ |
| `full`  | `number` | 滿幾點觸發。越大越不容易誤觸發，但反應越慢 |
| `decay` | `number` | 條件不成立時扣幾點。越大就越要求持續成立   |

| 方法            | 說明                                                                   |
| --------------- | ---------------------------------------------------------------------- |
| `push(matched)` | 傳入這次條件是否成立，成立加 1 點，不成立扣 `decay` 點。回傳是否已滿點 |
| `reset()`       | 點數歸零                                                               |

## 注意

- 滿點後條件仍成立時，`push()` 會繼續回傳 `true`。行動只想做一次的話，請在行動後呼叫 `reset()`。
- 點數依呼叫次數計算，不是依時間。請以固定的間隔呼叫，例如每秒一次。
