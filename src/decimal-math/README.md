# decimal-math

用 big.js 計算金額，沒有浮點誤差，傳入和拿到的都是一般數字。

## 為什麼需要

JavaScript 的 `0.1 + 0.2` 是 `0.30000000000000004`，`1.005` 用 `toFixed(2)` 會得到 `1.00` 而不是 `1.01`。金額經過幾次加減乘除後，畫面和伺服器就可能差一分錢。

big.js 可以解決，但每次都要轉成 `Big` 再轉回來。這個模組把常用的計算包成一般函式，傳入和拿到的都是 `number`，把 `a + b` 改成 `plus(a, b)` 就能使用。

## 用法

```ts
import {
  exchangeCurrency,
  plus,
  retainTopDigits,
  round,
  roundDown,
  times,
} from '@youmenomi/ts-toolkit/decimal-math';

plus(0.1, 0.2); // 0.3
times(1.5, 0.35, 2); // 0.53，四捨五入到兩位
round(1.005); // 1.01
roundDown(4.359); // 4.35
exchangeCurrency(100, 1, 32.15); // 3215
retainTopDigits(12345); // 12300
```

## API

### 四則運算

| 函式                                | 說明                  |
| ----------------------------------- | --------------------- |
| `plus(a, b)`                        | 加                    |
| `minus(a, b)`                       | 減                    |
| `times(a, b, digits?, roundMode?)`  | 乘                    |
| `divide(a, b, digits?, roundMode?)` | 除，除以 0 會丟出錯誤 |
| `mod(a, b)`                         | 餘數                  |

`digits` 是結果保留的小數位數，省略時不另外進位。`roundMode` 只在有 `digits` 時有作用：

| `roundMode` | 說明                       |
| ----------- | -------------------------- |
| `0`         | 無條件捨去                 |
| `1`（預設） | 四捨五入                   |
| `2`         | 四捨六入，剛好一半時取偶數 |
| `3`         | 無條件進位                 |

### 進位

| 函式                         | 說明       |
| ---------------------------- | ---------- |
| `round(num, digits = 2)`     | 四捨五入   |
| `roundDown(num, digits = 2)` | 無條件捨去 |
| `roundUp(num, digits = 2)`   | 無條件進位 |

負數以絕對值進位，例如 `roundDown(-1.239)` 是 `-1.23`。

### 金額

| 函式                                            | 說明                                           |
| ----------------------------------------------- | ---------------------------------------------- |
| `exchangeCurrency(value, currRate, targetRate)` | 匯率換算，等於 `value × targetRate ÷ currRate` |
| `retainTopDigits(n, topDigits = 3)`             | 只留最前面幾位，其餘變成 0，適合顯示籌碼面額   |
| `countDigits(value)`                            | 整數部分有幾位數                               |

### 型別

| 型別           | 說明                                     |
| -------------- | ---------------------------------------- |
| `RoundingMode` | `roundMode` 可用的值：`0`、`1`、`2`、`3` |

## 注意

- 需要安裝 `big.js` 7。
- 每一步的結果都會轉回 `number`。連續計算很多步，或超過 `number` 的精確範圍時，請直接使用 big.js。
- 除不盡時，預設保留 20 位小數後再轉回 `number`。
