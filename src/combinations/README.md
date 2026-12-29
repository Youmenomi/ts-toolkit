# combinations

列出從一組項目中挑幾個的所有選法，可以分順序或不分順序，也能固定其中幾個。

## 為什麼需要

「選了 4 個號碼，任兩個算一注，總共是哪幾注？」只挑兩個時，寫兩層迴圈就好；挑三個要三層，數量不固定時就寫不下去了。加上「固定一個，其他輪流搭配」，又得再寫一份。

這裡用同一組函式處理：挑幾個由參數決定，固定的項目直接傳入。

## 用法

### 不分順序

```ts
import { combinations } from '@youmenomi/ts-toolkit/combinations';

// 四隊兩兩對戰，共 6 場
combinations(['A', 'B', 'C', 'D'], 2);
// [A, B] [A, C] [A, D] [B, C] [B, D] [C, D]
```

### 分順序

```ts
import { permutations } from '@youmenomi/ts-toolkit/combinations';

// 三個人分別拿第一、第二名，共 6 種結果
permutations(['A', 'B', 'C'], 2);
// [A, B] [A, C] [B, A] [B, C] [C, A] [C, B]
```

### 固定其中幾個

固定的項目會排在最前面，並計入要挑的數量：

```ts
import { combinations } from '@youmenomi/ts-toolkit/combinations';

// 組長固定是 A，再從其他人挑 2 位
combinations(['A', 'B', 'C', 'D'], 3, ['A']);
// [A, B, C] [A, B, D] [A, C, D]
```

### 只想知道有幾種

例如顯示總注數和金額時，不必真的列出來：

```ts
import { countCombinations } from '@youmenomi/ts-toolkit/combinations';

const tickets = countCombinations(8, 6); // 從 8 個號碼選 6 個，共 28 注
console.log(tickets * 50); // 1400
```

## API

| 函式                                | 說明                                    |
| ----------------------------------- | --------------------------------------- |
| `combinations(items, size, fixed?)` | 不分順序，`[A, B]` 和 `[B, A]` 算同一種 |
| `permutations(items, size, fixed?)` | 分順序，`[A, B]` 和 `[B, A]` 是兩種     |
| `countCombinations(total, size)`    | `total` 個挑 `size` 個，不分順序有幾種  |
| `countPermutations(total, size)`    | `total` 個挑 `size` 個，分順序有幾種    |

| 參數    | 說明                                                               |
| ------- | ------------------------------------------------------------------ |
| `items` | 可以挑的項目。結果依這裡的順序排列，需要排序時請先排好再傳入       |
| `size`  | 每種選法共有幾個，包含固定的。不是 0 以上的整數時丟出 `RangeError` |
| `fixed` | 每種選法都有的項目。`items` 裡有相同的項目時不會重複挑到           |

項目不夠挑，或固定的比 `size` 還多時，回傳空陣列。

## 注意

- **數量會暴增**：10 個挑 3 個是 120 種，49 個挑 6 個則是 1,398 萬種，全部列出會耗盡記憶體。項目數量由使用者決定時，請先用 `countCombinations()` 或 `countPermutations()` 檢查。
- `items` 請不要有重複的項目。每個位置都視為不同的項目，因此會出現內容相同的選法。
- 要從每一組各挑一個，例如顏色搭配尺寸，不適合用這個工具，寫巢狀的 `flatMap` 即可。
