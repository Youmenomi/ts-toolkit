# ts-toolkit

一組 TypeScript 工具，處理即時應用常見的問題：封包亂序、樂觀更新、重複請求、重試與中止，以及金額顯示。瀏覽器和 Node 都能用。

- **各自獨立**：每個工具有自己的匯入路徑，沒用到的不會打包進去。
- **不綁定框架**：不依賴 React、Vue 等 UI 框架，用什麼框架或不用框架都可以。
- **型別完整**：以 TypeScript 嚴格模式撰寫，附帶型別宣告。

## 工具

點名稱可以看用法、完整 API 和限制。

### 非同步與即時資料

| 工具                                             | 說明                                                       |
| ------------------------------------------------ | ---------------------------------------------------------- |
| [`order-guard`](./src/order-guard)               | 舊封包晚到時不會蓋掉新資料，更新比初始資料還早到也不會漏   |
| [`pass-queue`](./src/pass-queue)                 | 請求同時送出，結果依序處理，不必一個等一個                 |
| [`optimistic-updater`](./src/optimistic-updater) | 先顯示操作結果，連點時其中一筆失敗，只退回那一筆           |
| [`data-routing`](./src/data-routing)             | 切換語系時一起更新相關資料，狂切也只載入必要的幾次（MobX） |
| [`ws-client`](./src/ws-client)                   | 管理 WebSocket 的連線、重連和送出順序，訊息格式自訂        |
| [`watchdog`](./src/watchdog)                     | 太久沒有動靜時先警告，再判定失效，例如斷線                 |
| [`safe-catcher`](./src/safe-catcher)             | 把例外變成回傳值，忘記處理失敗時 TypeScript 會提醒         |
| [`moving-average`](./src/moving-average)         | 把忽高忽低的數字變平滑，例如 FPS 和延遲                    |
| [`trigger-gate`](./src/trigger-gate)             | 狀況持續夠久才行動，偶爾的波動不會誤觸發                   |

### 裝飾器與物件狀態

| 工具                                                   | 說明                                               |
| ------------------------------------------------------ | -------------------------------------------------- |
| [`decorate-kit/abort`](./src/decorate-kit/abort)       | 離開畫面時停下整串流程，連同它等待的函式和請求     |
| [`decorate-kit/retry`](./src/decorate-kit/retry)       | 自己決定何時重試、等多久，也能隨時中止             |
| [`decorate-kit/memo`](./src/decorate-kit/memo)         | 記住算過的結果，下次直接使用                       |
| [`decorate-kit/single`](./src/decorate-kit/single)     | 執行中再次呼叫時共用結果，或直接拒絕，避免重複送出 |
| [`decorate-kit/debounce`](./src/decorate-kit/debounce) | 停止呼叫一段時間後才執行，例如搜尋框               |
| [`decorate-kit/throttle`](./src/decorate-kit/throttle) | 每段時間最多執行一次，例如捲動                     |
| [`pull-kit`](./src/pull-kit)                           | 把監聽、動畫等收在物件上，最後一次取出來清理       |

也可以用 `decorate-kit` [寫自己的裝飾器](./src/decorate-kit/README.md#寫自己的裝飾器resolvewith)。

### 數字與版面

| 工具                                         | 說明                                                         |
| -------------------------------------------- | ------------------------------------------------------------ |
| [`number-format`](./src/number-format)       | 金額的捨去、縮寫與幣別，縮寫成 `1.15K` 後仍能加上 `NT$`      |
| [`decimal-math`](./src/decimal-math)         | 沒有浮點誤差的金額計算，傳入和拿到的都是一般數字             |
| [`ratio-dimensions`](./src/ratio-dimensions) | 在 Canvas 或遊戲引擎裡依比例分配寬度，過窄的會放大，總和不變 |

### 選項與組合

| 工具                                       | 說明                                             |
| ------------------------------------------ | ------------------------------------------------ |
| [`combinations`](./src/combinations)       | 列出或計算所有選法，可以分順序，也能固定其中幾個 |
| [`selection-limit`](./src/selection-limit) | 檢查互斥選項和數量上限，並告訴你違反哪一條       |

### 遊戲

| 工具                       | 說明                                               |
| -------------------------- | -------------------------------------------------- |
| [`roadmap`](./src/roadmap) | 百家樂路單的位置、顏色與好路判斷，可以預先問下一手 |

## 依賴

| 工具           | 依賴        |
| -------------- | ----------- |
| `data-routing` | `mobx` 6    |
| `ws-client`    | `pichu` 0.4 |
| `decimal-math` | `big.js` 7  |

只有用到這些工具時才需要安裝，其他工具沒有執行期依賴。

## 環境需求

- 執行環境需支援 ES2022。
- 只提供 ES module，不提供 CommonJS 版本。
- 使用 `decorate-kit` 的裝飾器時，需要開啟 TypeScript 的 `experimentalDecorators`。包裝函式的寫法不受影響。

## 授權

以 [MIT 授權](./LICENSE)釋出。
