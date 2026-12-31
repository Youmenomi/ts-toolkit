# optimistic-updater

先顯示操作結果，不等伺服器回應；失敗時只退回那一筆。

## 為什麼需要

樂觀更新常見的寫法是「操作前記下舊值，失敗就還原」。連點時這樣會出錯：

1. 餘額 100，下注 10，畫面 90（記下 100）
2. 再下注 20，畫面 70（記下 90）
3. 第一筆失敗，還原成 100。**第二筆還在進行中，它的扣款卻從畫面上消失了**

`OptimisticUpdater` 不記舊值，而是分開記住兩件事：伺服器已確認的狀態，以及還在等回應的操作。畫面永遠由這兩者重新算出，所以上面的例子會正確顯示 80，不論回應以什麼順序回來。

## 用法

```ts
import { OptimisticUpdater } from '@youmenomi/ts-toolkit/optimistic-updater';

const balance = new OptimisticUpdater({
  // 一開始的狀態
  initial: 100,
  // 操作怎麼改變狀態：收到目前餘額和這次的增減，回傳新的餘額
  reduce: (total: number, change: number) => total + change,
  // 要顯示的狀態改變時呼叫，在這裡更新畫面
  onChange: (total) => console.log(total),
});

const first = balance.stage(-10); // onChange 收到 90
const second = balance.stage(-20); // onChange 收到 70

balance.revert(first); // 第一筆失敗，onChange 收到 80
balance.confirm(second); // 第二筆成功，畫面不變，不會再呼叫 onChange
```

### 操作不只有加減時

狀態和操作可以是任何型別。`reduce` 由你撰寫，因為只有你知道每種操作代表什麼。

例如購物車，操作有加入和清空：

```ts
import { OptimisticUpdater } from '@youmenomi/ts-toolkit/optimistic-updater';

type Cart = Record<string, number>;
type Action = { type: 'add'; item: string } | { type: 'clear' };

const cart = new OptimisticUpdater({
  initial: {} as Cart,
  reduce: (state: Cart, action: Action): Cart => {
    if (action.type === 'clear') return {};
    return { ...state, [action.item]: (state[action.item] ?? 0) + 1 };
  },
});

cart.stage({ type: 'add', item: 'tea' });
console.log(cart.state); // { tea: 1 }
```

規則較多時，可以把 `reduce` 拆成幾個小函式。以下注為例，狀態是每個注區的金額，操作有下注、取消和改注三種：

```ts
import { OptimisticUpdater } from '@youmenomi/ts-toolkit/optimistic-updater';

type Bets = Record<string, number>;
type BetItem = { area: string; amount: number };
type BetAction =
  | { type: 'bet'; items: BetItem[] }
  | { type: 'cancel'; areas: string[] }
  | { type: 'change'; cancelAreas: string[]; items: BetItem[] };

function addBets(bets: Bets, items: BetItem[]) {
  const next = { ...bets };
  for (const { area, amount } of items) next[area] = (next[area] ?? 0) + amount;
  return next;
}

function clearAreas(bets: Bets, areas: string[]) {
  const next = { ...bets };
  for (const area of areas) next[area] = 0;
  return next;
}

function reduce(bets: Bets, action: BetAction): Bets {
  switch (action.type) {
    case 'bet':
      return addBets(bets, action.items);
    case 'cancel':
      return clearAreas(bets, action.areas);
    case 'change': // 先取消舊的，再下新的
      return addBets(clearAreas(bets, action.cancelAreas), action.items);
  }
}

const table = new OptimisticUpdater({ initial: { banker: 100 }, reduce });

const cancel = table.stage({ type: 'cancel', areas: ['banker'] });
table.stage({ type: 'bet', items: [{ area: 'banker', amount: 20 }] });
console.log(table.state); // { banker: 20 }

table.revert(cancel); // 取消失敗：原本的 100 回來，後來下的 20 也還在
console.log(table.state); // { banker: 120 }
```

## API

### `new OptimisticUpdater(options)`

| 參數       | 型別                        | 說明                                                                              |
| ---------- | --------------------------- | --------------------------------------------------------------------------------- |
| `initial`  | `TState`                    | 一開始的狀態，也是 `reset()` 的預設值                                             |
| `reduce`   | `(state, action) => TState` | 計算操作後的狀態。用來套用新操作，也用來在某筆失敗後重算畫面                      |
| `onChange` | `(state) => void`，選填     | 要顯示的狀態改變時呼叫。用 `Object.is` 比較，沒有改變就不會呼叫；建立時也不會呼叫 |

### 方法

| 方法                        | 說明                                                                               |
| --------------------------- | ---------------------------------------------------------------------------------- |
| `stage(action)`             | 立刻套用操作並更新畫面。回傳代表這筆操作的憑證，之後交給 `confirm()` 或 `revert()` |
| `confirm(staged, state?)`   | 伺服器接受了這筆操作。回應裡有最新狀態時可以一併傳入，直接採用而不用 `reduce` 計算 |
| `revert(staged, override?)` | 伺服器拒絕了這筆操作。如果實際上只完成一部分，用 `override` 傳入真正發生的操作     |
| `sync(state)`               | 採用伺服器主動推送的狀態，等待中的操作會保留並疊加在上面                           |
| `reset(state?)`             | 從指定的狀態重新開始，等待中的操作全部放棄，它們晚到的回應會被忽略                 |

`confirm()` 和 `revert()` 會回傳 `boolean`。`false` 表示這筆操作已經處理過，或已被 `reset()` 放棄。

### 屬性

| 屬性        | 說明                                       |
| ----------- | ------------------------------------------ |
| `state`     | 要顯示的狀態：已確認的狀態加上等待中的操作 |
| `confirmed` | 伺服器已確認的狀態                         |
| `isPending` | 是否還有操作在等回應                       |

### 型別

| 型別                                        | 說明                                                 |
| ------------------------------------------- | ---------------------------------------------------- |
| `OptimisticUpdaterOptions<TState, TAction>` | 建構參數                                             |
| `StagedAction<TAction>`                     | `stage()` 回傳的憑證，可以從 `action` 取得原本的操作 |

## 伺服器會推送狀態時

餘額這類資料常會由伺服器主動推送。該用哪個方法，要看推送的內容是否已包含等待中的操作：

- **還沒包含**：用 `sync(state)`。例如下注 20 還沒處理完，就先收到加值後的餘額 150，畫面會顯示 130。
- **已經包含某一筆**：用 `confirm(staged, state)`，同一筆才不會扣兩次。

工具本身無法分辨是哪一種，需要由伺服器資料中的編號或順序判斷。

## 注意

- `reduce` 必須回傳新的狀態，不能直接修改傳入的物件。
- `confirm(staged, undefined)` 等同沒有傳入狀態。狀態本身可能是 `undefined` 時，請改用 `null` 表示。
- 已確認的操作依確認的順序套用。操作的先後會影響結果時，請搭配 [`pass-queue`](../pass-queue/README.md) 依序確認。
