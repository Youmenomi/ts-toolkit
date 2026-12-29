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
let players: string[] = [];

// 推播先到：還沒有初始資料，先保留
guard.updateValue('table-1', 5, () => {
  players = [...players, 'Amy'];
});

// 初始資料後到：先寫入，再套用剛才保留的更新
guard.initValue('table-1', 4, () => {
  players = ['Ben'];
});
console.log(players); // ['Ben', 'Amy']
```

## API

### `new OrderGuard<TKey>()`

適合初始資料一定先到，或不需要初始資料的情況。

| 方法                                       | 說明                                                        |
| ------------------------------------------ | ----------------------------------------------------------- |
| `updateValue(key, order, updater, group?)` | `order` 大於這個 key 上次的序號時，執行 `updater`；否則忽略 |
| `reset()`                                  | 忘記所有序號，重新開始                                      |
| `dispose()`                                | 不再使用時呼叫，效果與 `reset()` 相同                       |

### `new OriginOrderGuard<TKey>(mode?)`

| 參數               | 說明                                                                 |
| ------------------ | -------------------------------------------------------------------- |
| `'single'`（預設） | 初始資料到達前，只保留序號最大的一筆更新。適合新值直接取代舊值的資料 |
| `'multi'`          | 保留全部更新，初始資料到達後依序套用。適合每一筆都不能少的增量更新   |

除了 `updateValue`、`reset` 和 `dispose`，另有：

| 方法                                     | 說明                                                                     |
| ---------------------------------------- | ------------------------------------------------------------------------ |
| `initValue(key, order, updater, group?)` | 寫入初始資料，再套用保留中較新的更新。已經初始化過時，等同 `updateValue` |

### 共用參數

| 參數      | 說明                                                          |
| --------- | ------------------------------------------------------------- |
| `key`     | 要保護的資料，例如 `'balance'`。不同的 key 各自計算，互不影響 |
| `order`   | 遞增的序號，例如封包編號或伺服器時間                          |
| `updater` | 確定要採用時才會執行的寫入動作                                |
| `group`   | 選填，再分一層。例如用桌號分組，A 桌和 B 桌就能使用相同的 key |

## 注意

- 序號必須持續遞增。重新連線後序號會從頭開始的話，請先呼叫 `reset()`，否則新資料會被當成舊資料忽略。
- `multi` 只補齊初始化之前的更新。初始化之後才晚到的舊更新仍會被忽略。
