# pass-queue

請求同時送出，結果依送出的順序處理。

## 為什麼需要

連續操作時通常只有兩種做法：一個做完再送下一個，順序對但很慢；全部同時送出，很快但先回來的先處理，順序會亂。

`PassQueue` 把「送出」和「處理」分開：請求照樣同時進行，只有處理結果時才排隊。三個各需 100 毫秒的請求，大約 100 毫秒就能全部依序處理完，而不是 300 毫秒。

## 用法

```ts
import { PassQueue } from '@youmenomi/ts-toolkit/pass-queue';

const queue = new PassQueue();

async function save(text: string) {
  // 立刻送出，輪到它時才會往下走
  const response = await queue.run(() =>
    fetch('/api/save', {
      method: 'POST',
      body: text,
      signal: AbortSignal.timeout(10_000), // 避免沒有回應時卡住後面的請求
    }),
  );
  console.log(text, response.status);
}

save('first');
save('second'); // 就算先回來，也會等 first 處理完
```

請求失敗時 `run()` 會照常丟出錯誤，同時讓出位置，不會卡住後面的請求。

### 不在意順序的請求

有些請求彼此的先後無所謂，但仍要排在更早的請求之後。這時傳入 `PassKind.Chaos`，相鄰的 Chaos 會先到先處理：

```ts
import { PassKind, PassQueue } from '@youmenomi/ts-toolkit/pass-queue';

const queue = new PassQueue();

queue.run(() => fetch('/api/order')); // 最先處理
queue.run(() => fetch('/api/like/1'), PassKind.Chaos); // 這兩個誰先回來
queue.run(() => fetch('/api/like/2'), PassKind.Chaos); // 就先處理誰
```

### 自己控制時機

送出和處理寫在不同地方時，例如透過 WebSocket 收發，可以分開取號和報到：

```ts
import { PassQueue } from '@youmenomi/ts-toolkit/pass-queue';

const queue = new PassQueue();

async function send(message: Promise<string>) {
  const pass = queue.askPass(); // 送出時取號
  try {
    return await message;
  } finally {
    await queue.checkPass(pass); // 回應到了，等輪到自己
  }
}

send(Promise.resolve('hello'));
```

## API

### `new PassQueue()`

| 方法               | 說明                                                                 |
| ------------------ | -------------------------------------------------------------------- |
| `run(task, kind?)` | 立刻執行 `task`，輪到它時才回傳結果或丟出錯誤                        |
| `askPass(kind?)`   | 取得一張號碼牌，順序在此時決定                                       |
| `checkPass(pass)`  | 報到並等待。輪到這張號碼牌時，回傳的 Promise 才會完成                |
| `flush()`          | 放棄目前排隊中的所有請求。它們不會再被放行，晚到的結果也就不會被處理 |
| `dispose()`        | 不再使用時呼叫，效果與 `flush()` 相同                                |

| 屬性     | 說明                       |
| -------- | -------------------------- |
| `isIdle` | 目前是否沒有任何請求在排隊 |

### `PassKind`

| 值                     | 說明                                                      |
| ---------------------- | --------------------------------------------------------- |
| `PassKind.Law`（預設） | 嚴格依取號順序放行                                        |
| `PassKind.Chaos`       | 相鄰的 Chaos 為同一組，組內先到先放行；不同組之間仍依順序 |

### 型別

| 型別   | 說明                                              |
| ------ | ------------------------------------------------- |
| `Pass` | `askPass()` 取得的號碼牌，交給 `checkPass()` 使用 |

## 注意

- 最前面的請求一直沒有回應時，後面的也會一直等。這是依序處理的必然結果，因此請求本身要設定逾時，如上方範例的 `AbortSignal.timeout()`。
- 自己使用 `askPass()` 時，不論成功或失敗都必須呼叫 `checkPass()`，否則後面的會一直等。`run()` 會自動處理。
- `flush()` 之後，正在等待的 `run()` 永遠不會完成，接在後面的程式也不會執行。
