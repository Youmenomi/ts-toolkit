# order-guard

即時資料晚到時，不讓舊資料蓋掉新資料。

## 為什麼需要

WebSocket 推播和 API 回應常常同時更新同一個值，抵達順序卻不一定等於發生順序。直接「收到就寫入」時，較晚抵達的舊餘額會蓋掉新餘額，而且只在網路不穩時偶爾發生，很難重現。

只要資料帶有遞增的序號，就能在寫入前擋掉過期的那一筆。這裡只比較序號，怎麼寫入由你決定，因此可以搭配任何狀態管理。

## 用法

```ts
import { OrderGuard } from '@youmenomi/ts-toolkit/order-guard';

const guard = new OrderGuard<string>();
let balance = 0;

function onBalance(packet: { seq: number; balance: number }) {
  guard.updateValue('balance', packet.seq, () => {
    balance = packet.balance;
  });
}

onBalance({ seq: 1, balance: 100 });
onBalance({ seq: 3, balance: 70 });
onBalance({ seq: 2, balance: 90 }); // 晚到的舊封包，忽略
console.log(balance); // 70
```

### 更新比初始資料還早到

先訂閱推播、再載入初始資料時，更新可能先到。這時改用 `OriginOrderGuard`：早到的更新會先保留，等初始資料到了再接著套用。

```ts
import { OriginOrderGuard } from '@youmenomi/ts-toolkit/order-guard';

const guard = new OriginOrderGuard<string>();
let balance = 0;

// 推播先到：還沒有初始資料，先保留
guard.updateValue('balance', 5, () => {
  balance = 70;
});

// 初始資料後到：先寫入，再套用剛才保留的更新
guard.initValue('balance', 4, () => {
  balance = 100;
});
console.log(balance); // 70
```

## 適用的資料

只適合**刷新式**的資料，也就是每筆更新都是完整的新值，例如「餘額是 70」。舊的更新過期就沒用了，所以可以直接忽略。

「餘額加 10」這類**增量式**的更新少一筆就會算錯，聊天訊息則是晚到仍要顯示，都不能用這個工具。訊息請在存放資料的地方用編號去除重複，再依序號排序。

## API

### `new OrderGuard<TKey>()`

適合初始資料一定先到，或不需要初始資料的情況。

| 方法                                       | 說明                                                        |
| ------------------------------------------ | ----------------------------------------------------------- |
| `updateValue(key, order, updater, group?)` | `order` 大於這個 key 上次的序號時，執行 `updater`；否則忽略 |
| `reset()`                                  | 忘記所有序號，重新開始                                      |
| `dispose()`                                | 不再使用時呼叫，效果與 `reset()` 相同                       |

### `new OriginOrderGuard<TKey>()`

適合更新可能比初始資料還早到的情況。初始資料到達前，只保留序號最大的一筆更新。

除了 `updateValue`、`reset` 和 `dispose`，另有：

| 方法                                     | 說明                                                                                         |
| ---------------------------------------- | -------------------------------------------------------------------------------------------- |
| `initValue(key, order, updater, group?)` | 寫入初始資料，保留的更新比較新時再接著套用。已經初始化過時，`order` 比較大才會執行 `updater` |

### 共用參數

| 參數      | 說明                                                          |
| --------- | ------------------------------------------------------------- |
| `key`     | 要保護的資料，例如 `'balance'`。不同的 key 各自計算，互不影響 |
| `order`   | 遞增的序號，例如封包編號或伺服器時間                          |
| `updater` | 確定要採用時才會執行的寫入動作                                |
| `group`   | 選填，再分一層。例如用桌號分組，A 桌和 B 桌就能使用相同的 key |

## 注意

- 序號必須持續遞增。重新連線後序號會從頭開始的話，請先呼叫 `reset()`，否則新資料會被當成舊資料忽略。
- 會各自更新的資料要用不同的 `key`。例如餘額和等級共用一個 `key` 時，後到的等級會讓還沒套用的餘額被忽略。
- 序號相同時只採用先到的。`OriginOrderGuard` 連續收到兩筆序號相同的更新時，會用 `console.warn` 提醒，因為第二筆可能是不同的資料。伺服器時間可能重複，有封包編號時請優先使用。
