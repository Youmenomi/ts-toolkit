# ratio-dimensions

在 Canvas 或遊戲引擎裡畫比例長條圖時，算出每一塊該多寬，並保證小的那塊看得見。

> **一般網頁請直接用 CSS**，結果相同，容器寬度改變時還會自動重算：
>
> ```html
> <div style="display: flex; width: 300px">
>   <div style="flex: 57 1 0; min-width: 40px">閒</div>
>   <div style="flex: 38 1 0; min-width: 40px">莊</div>
>   <div style="flex: 5 1 0; min-width: 40px">和</div>
> </div>
> ```
>
> 這個工具是給沒有 CSS 排版可用的環境，例如 Canvas、LayaAir 或 PixiJS，或是需要先拿到確切數字再做其他計算時使用。

## 為什麼需要

假設要用一條 300 像素寬的長條，顯示閒、莊、和的投注佔比：

|                     | 閒 57% | 莊 38% | 和 5%              | 總寬              |
| ------------------- | ------ | ------ | ------------------ | ----------------- |
| 直接依比例          | 171    | 114    | **15**，放不下文字 | 300               |
| 只把「和」加寬到 40 | 171    | 114    | 40                 | **325**，超出長條 |
| 使用這個工具        | 156    | 104    | 40                 | 300               |

「和」需要的 25 像素，由閒和莊依 57：38 的比例分攤，因此總寬不變，閒和莊看起來仍是原本的比例。

## 用法

```ts
import { calculateDimensionsByRatios } from '@youmenomi/ts-toolkit/ratio-dimensions';

const amounts = [5700, 3800, 500]; // 閒、莊、和的投注金額
const sum = amounts.reduce((a, b) => a + b, 0);

const [player, banker, tie] = calculateDimensionsByRatios(
  // 1. 每一塊的比例，加起來是 1
  amounts.map((amount) => (sum > 0 ? amount / sum : 0)),
  // 2. 整條的寬度
  300,
  // 3. 最小寬度的規則：每一塊至少 40
  (width) => Math.max(width, 40),
);

console.log(player, banker, tie); // 156 104 40
```

拿到的是一般數字，可以用來畫圖、設定遊戲物件的寬度，或交給動畫。直向的長條則當作高度使用。

### 設定最小寬度

第三個參數是一個函式：收到依比例算出的寬度，回傳你實際想要的寬度。常用的有兩種：

| 需求                          | 寫法                                                 |
| ----------------------------- | ---------------------------------------------------- |
| 每一塊至少 40                 | `(width) => Math.max(width, 40)`                     |
| 沒有人投注就隱藏，其他至少 40 | `(width) => (width === 0 ? 0 : Math.max(width, 40))` |

最小值通常設為放得下文字的寬度。**所有塊的最小值加起來不能超過總寬**，例如三塊各 40，總寬至少要 120。

## API

### `calculateDimensionsByRatios(ratios, total, adjustMinimum)`

| 參數            | 型別                        | 說明                                          |
| --------------- | --------------------------- | --------------------------------------------- |
| `ratios`        | `number[]`                  | 每一塊的比例，加起來應為 1。57% 要寫成 `0.57` |
| `total`         | `number`                    | 整條的寬度                                    |
| `adjustMinimum` | `(width: number) => number` | 決定太小時要放大到多少，見上方說明            |

回傳 `number[]`，順序與 `ratios` 相同。

計算時從最小的一塊開始，先決定它的寬度，剩下的再依比例分給其他塊。最大的一塊直接拿走最後剩下的寬度，不會套用 `adjustMinimum`。

## 注意

- 總寬不夠時，最大的一塊會被壓縮到小於最小值，甚至變成負數。
- 比例全部是 0（還沒有人投注）時，請使用上表的第二種寫法，全部會是 0；第一種寫法無法填滿總寬。
