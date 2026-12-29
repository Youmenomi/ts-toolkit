# roadmap

百家樂路單的位置、顏色與好路判斷。

## 為什麼需要

路單看起來只是把結果排進格子，規則卻不少：連開到底要往右轉，轉彎後可能撞到前一條，新的一欄要避開已被佔用的位置，下三路的顏色還要回頭比較前幾欄的長度。這些規則和畫面混在一起時，很難測試，換一個畫面框架就要重寫。

這個模組只輸出位置和顏色，可以搭配任何框架、Canvas 或遊戲引擎。

## 用法

### 大路

```ts
import { BigRoad } from '@youmenomi/ts-toolkit/roadmap';

const bigRoad = new BigRoad<'banker' | 'player'>();
bigRoad.push('banker');
bigRoad.push('banker');

// 問路：下一手若開莊或開閒，會落在哪一格？只是詢問，不會改變路單
bigRoad.askPosition('banker'); // { x: 0, y: 2 }
bigRoad.askPosition('player'); // { x: 1, y: 0 }

// 畫出來：map[x][y] 是第 x 欄第 y 列，沒有結果的格子不會有值
for (const column of bigRoad.map)
  for (const cell of column ?? [])
    if (cell) console.log(cell.x, cell.y, cell.type);
```

結果的型別由你決定，因此大小、單雙也能用。

### 下三路

```ts
import {
  DerivedRoadKind,
  DerivedRoads,
  RoadmapColor,
} from '@youmenomi/ts-toolkit/roadmap';

const derived = new DerivedRoads<'banker' | 'player'>();
derived.push('banker');
derived.askColor(DerivedRoadKind.BigEye, 'player'); // null，歷史還不夠

derived.push('player');
const color = derived.askColor(DerivedRoadKind.BigEye, 'banker');
console.log(color === RoadmapColor.Red); // true，前兩欄一樣長
```

### 好路

```ts
import { BaccaratTrend, BaccaratTrends } from '@youmenomi/ts-toolkit/roadmap';

const trends = new BaccaratTrends();
for (let i = 0; i < 4; i++) trends.pushBanker();
console.log(trends.type === BaccaratTrend.LONG_BANKERS); // true，長莊
```

## API

### `new BigRoad<TType, TValue>(height = 6)`

大路：相同結果往下排，不同結果換一欄，到底或撞到時往右轉。`height` 是列數，傳入 `Infinity` 則永遠不轉彎。

| 成員                 | 說明                                                    |
| -------------------- | ------------------------------------------------------- |
| `push(type, value?)` | 加入一手結果。`value` 可以附帶任何資料，例如點數或對子  |
| `askPosition(type)`  | 下一手若是 `type` 會落在哪一格，回傳 `{ x, y }`         |
| `map`                | 全部的格子，以 `map[x][y]` 取得 `{ x, y, type, value }` |
| `lastItem`           | 最後一手                                                |
| `flush()`            | 清空                                                    |

### `new BeadRoad<TValue>(height = 6)`

珠盤路：由上往下、由左往右依序填滿。成員與 `BigRoad` 相同，但不分結果種類，因此是 `push(value?)` 和 `askPosition()`。

### `new DerivedRoads<TType, TValue>(height = 6)`

下三路，三條一起計算。

| 成員                      | 說明                              |
| ------------------------- | --------------------------------- |
| `push(type, value?)`      | 加入一手大路的結果                |
| `askColor(kind, type)`    | 下一手若是 `type` 會是什麼顏色    |
| `askPosition(kind, type)` | 下一手若是 `type` 會落在哪一格    |
| `getMap(kind)`            | 某一條路的全部格子，`type` 為顏色 |
| `flush()`                 | 清空                              |

歷史不夠時，`askColor` 和 `askPosition` 回傳 `null`。顏色是 `RoadmapColor.Red` 或 `RoadmapColor.Blue`。

| `DerivedRoadKind` | 說明   |
| ----------------- | ------ |
| `BigEye`          | 大眼仔 |
| `Small`           | 小路   |
| `Cockroach`       | 曱甴路 |

### `new BaccaratTrends(max = 60)`

好路。`max` 是往回看幾手，包含和局。

| 成員                                        | 說明                                                                                                    |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `pushBanker()`、`pushPlayer()`、`pushTie()` | 加入一手結果                                                                                            |
| `type`                                      | 目前的好路，型別為 `BaccaratTrend`                                                                      |
| `lastBead`                                  | 最後一手不是和局的結果，值為 `BaccaratResult.Banker` 或 `BaccaratResult.Player`；還沒有時為 `undefined` |
| `flush()`                                   | 清空                                                                                                    |

| `BaccaratTrend`                                | 說明               |
| ---------------------------------------------- | ------------------ |
| `NONE`                                         | 無                 |
| `LONG_BANKERS`、`LONG_PLAYERS`                 | 長莊、長閒         |
| `PLAYER_2BANKERS`、`BANKER_2PLAYERS`           | 一閒兩莊、一莊兩閒 |
| `SINGLE_HOP`                                   | 大路單跳           |
| `LONG_TO_SINGLE_HOP`                           | 長路轉單跳         |
| `MEET_BANKER_HOP`、`MEET_PLAYER_HOP`           | 逢莊跳、逢閒跳     |
| `MEET_BANKER_CONTINUE`、`MEET_PLAYER_CONTINUE` | 逢莊連、逢閒連     |
| `CONNECTED_CONTINUE`                           | 排排連             |

同時符合多種時，取表格中較下面的。例如 `PPPPBPBP`（P 為閒、B 為莊）同時符合大路單跳和長路轉單跳，結果是長路轉單跳。

### 型別

| 型別                         | 說明                                                         |
| ---------------------------- | ------------------------------------------------------------ |
| `RoadmapPos`                 | 格子的位置 `{ x, y }`                                        |
| `IRoadItem<TValue>`          | 格子的共同欄位：位置和附帶的 `value`                         |
| `BeadRoadItem<TValue>`       | 珠盤路的格子                                                 |
| `BigRoadItem<TType, TValue>` | 大路的格子，多了 `type`                                      |
| `IRoad`                      | `BigRoad` 和 `BeadRoad` 共同的介面，可以用來寫通用的繪製元件 |

## 注意

- `BigRoad` 和 `DerivedRoads` 不處理和局，和局不要 `push` 進去。
- 只顯示最近 N 手時，先 `flush()`，再把這 N 手重新 `push` 一次。
