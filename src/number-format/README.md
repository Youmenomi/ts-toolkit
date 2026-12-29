# number-format

數字與金額的顯示：捨去、補零、縮寫、幣別。

## 為什麼需要

- **金額不能四捨五入成使用者沒有的錢**，但自己寫 `Math.floor(n * 100) / 100` 會遇到浮點誤差：`4.35` 變成 `4.34`。
- **縮寫單位不能自己選**：`Intl.NumberFormat` 會依語系縮寫，`zh-TW` 一定是「萬」。想統一用 K、M 就得自己縮寫，但縮寫後是文字，`Intl` 只收數字，沒辦法再替它加幣別。
- **每次都新建格式化物件很慢**：在列表裡大量顯示金額時特別明顯，重複使用才快，但要自己管理。

這個模組建立在 `Intl.NumberFormat` 之上，把常用選項整理成幾個設定，並處理上面這些情況。各語系的符號和位置都取自 `Intl`，不必自己維護對照表。

## 用法

```ts
import {
  formatEnCompactNumber,
  getCurrencyFormat,
  numberFormat,
} from '@youmenomi/ts-toolkit/number-format';

// 最多兩位小數，多的直接捨去
const money = (value: number) =>
  numberFormat(value, {
    locale: 'en-US',
    roundingMode: 'trunc',
    fractionDigits: 2,
  });

money(1234.567); // 1,234.56
money(4.35); // 4.35

// 依語系縮寫
numberFormat(1234567, { locale: 'zh-TW', compact: true, fractionDigits: 1 }); // 123.5萬

// 不論語系，一律用 K、M、B、T
const short = formatEnCompactNumber(1150, money); // 1.15K

// 替已經是文字的金額加上幣別符號
getCurrencyFormat({ currency: 'TWD' })(short); // NT$1.15K
getCurrencyFormat({ currency: 'TWD', locale: 'zh-TW' })(short); // $1.15K
```

## API

### `numberFormat(value, options)`

| 選項               | 說明                                                                                   |
| ------------------ | -------------------------------------------------------------------------------------- |
| `locale`           | 語系，例如 `'zh-TW'`。必填                                                             |
| `fractionDigits`   | 最多幾位小數。省略時保留原本的小數                                                     |
| `padFractionZeros` | 小數不足 `fractionDigits` 時是否補零，例如 `5.5` 顯示為 `5.50`。預設 `false`           |
| `roundingMode`     | 進位方式，常用 `'trunc'`（捨去）、`'expand'`（進位）、`'halfExpand'`（四捨五入，預設） |
| `integerDigits`    | 整數最少幾位，不足補零，例如 `2` 會把 `5` 顯示為 `05`                                  |
| `compact`          | 是否依語系縮寫，例如 `1.2M` 或 `123.5萬`。預設 `false`                                 |
| `currency`         | 幣別代碼，例如 `'USD'`，會加上該語系的符號                                             |

`roundingMode` 的其他值與 `Intl.NumberFormat` 相同。相同設定的格式化物件只會建立一次，因此可以放心在列表中大量呼叫。

### `formatEnCompactNumber(num, format)`

用 K、M、B、T 縮寫，負數也適用。`format` 決定縮寫後的數字怎麼顯示。進位後滿 1000 時會改用下一個單位，例如 `999999` 取一位小數是 `1M`，不是 `1,000K`。

### `getCurrencyFormat(options)`

回傳一個函式，替已格式化的文字加上幣別符號。負號會放在該語系習慣的位置，例如 `-1.15K` 會變成 `-NT$1.15K`。

| 選項       | 說明                                                                                |
| ---------- | ----------------------------------------------------------------------------------- |
| `currency` | 幣別代碼，例如 `'TWD'`。必填                                                        |
| `locale`   | 語系，決定符號的寫法和位置。預設 `'en-US'`                                          |
| `spacing`  | 符號與金額之間的間隔：`'nbsp'`（不換行空白）、`'space'` 或 `'none'`。預設依語系決定 |

### 型別

| 型別                    | 說明                       |
| ----------------------- | -------------------------- |
| `NumberFormatOptions`   | `numberFormat` 的選項      |
| `CurrencyFormatOptions` | `getCurrencyFormat` 的選項 |
| `NumberRoundingMode`    | `roundingMode` 可用的值    |

## 注意

- `roundingMode` 需要瀏覽器支援 `Intl.NumberFormat` 的同名選項。
- 這裡只負責顯示，計算請用 [`decimal-math`](../decimal-math/README.md)。
