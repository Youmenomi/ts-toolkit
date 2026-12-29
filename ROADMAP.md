# 預計優化方向

尚未排定時間，也可能依實際需求調整。

## 裝飾器同時支援標準版與舊版

目前的裝飾器只支援 TypeScript 的舊版語法，使用時必須開啟 `experimentalDecorators`。標準裝飾器已經是 TypeScript 5 以上的預設，新專案不一定會開啟這個設定。

- **目標**：同一個裝飾器在兩種設定下都能使用，現有的寫法不受影響。
- **範圍**：`decorate-kit`，包含其中的 `abort` 和 `retry`。
- **做法**：兩種語法傳給裝飾器的參數不同，可以在執行時分辨，再交給同一套核心邏輯。型別也要同時符合兩種語法。
- **完成條件**：同一組測試在開啟和關閉 `experimentalDecorators` 時都通過。

## `data-routing` 改用標準裝飾器

`data-routing` 內部使用 MobX 的舊版裝飾器，因此需要 `makeObservable(this)`。改用標準裝飾器與 `accessor` 後就可以省略。

- **前提**：先完成上一項，整個專案才能關閉 `experimentalDecorators`。
- **影響**：MobX 最低版本會從 6.0 提高到 6.11。
- **待確認**：使用者以舊版裝飾器繼承 `DataRoutingStore` 時，是否仍能正常運作。
