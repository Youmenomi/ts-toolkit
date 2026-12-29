# 測試自己的流程

正常跑完的測試抓不到漏包的 [`guard()`](README.md)，要在測試裡真的中止，而且**每個 `await` 都要中止過一次**。以下是 Vitest 的寫法，用假的時鐘決定在哪裡中止：

```ts
import {
  AbortedError,
  type AbortEventType,
  abortFunction,
  abortScope,
  onAbortEvent,
  withAbort,
} from '@youmenomi/ts-toolkit/decorate-kit/abort';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

// 要測試的流程，平常從你的檔案匯入
const load = withAbort(async (url: string) => {
  const { guard } = abortScope();
  const response = await guard.fetch(url);
  return guard(response.json());
});
const openPage = withAbort(async () => {
  const { guard } = abortScope();
  await guard(load('/api/user')); // 0 ～ 20 毫秒
  await guard.all([load('/api/tables'), load('/api/banners')]); // 20 ～ 40 毫秒
});

let finished: string[] = [];
const warnings: AbortEventType[] = [];
onAbortEvent(({ type }) => warnings.push(type));

beforeEach(() => {
  finished = [];
  warnings.length = 0;
  vi.useFakeTimers();
  // 假的 fetch：20 毫秒後完成，中止時會取消
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        finished.push(url);
        resolve(new Response('{}'));
      }, 20);
      init?.signal?.addEventListener('abort', () => {
        clearTimeout(timer);
        reject(new DOMException('Aborted', 'AbortError'));
      });
    });
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

// 每個 await 挑一個時間點
it.each([10, 30])('在第 %i 毫秒中止，整串都會停', async (ms) => {
  const call = openPage();
  await vi.advanceTimersByTimeAsync(ms);
  finished = [];

  abortFunction(openPage);
  await expect(call).rejects.toThrow(AbortedError);

  await vi.advanceTimersByTimeAsync(1000); // 讓沒停下來的部分跑完
  expect(finished).toEqual([]); // 中止後不該再有請求完成
  expect(warnings).toEqual([]);
});
```

最後兩項檢查都要有：

- **`warnings`** 會指出漏包 `guard()` 的函式，以及吞掉 `AbortedError` 後一路跑到結束的函式。
- **`finished`** 能抓到不會有警告的寫法，例如 `guard(Promise.all([a(), b()]))`。流程裡不是請求的工作，也用同樣的方式記錄。

有一種情況這樣測不出來：在中途吞掉 `AbortedError`，到下一個 `guard()` 才停。中間的程式會多跑一段，需要時請另外檢查。

刻意獨立執行的呼叫和 `finally` 裡的清理，中止後本來就會繼續，檢查 `finished` 時要排除。
