# pull-kit

把監聽、動畫等需要清理的東西收在物件上，最後一次取出來處理。小巧但非常實用，只要 class 或元件需要在銷毀時清理，都用得上。

## 為什麼需要

一個 class 或元件常在好幾個地方建立監聽和動畫，銷毀時要全部清掉，漏掉一個就會繼續執行。為每一個都宣告欄位很瑣碎，自己準備集合，則每個 class 都要再寫一次。

`pull-kit` 讓你直接把它們放到物件上，不必事先宣告欄位，第一次取用時會自動建立。要清理時再全部取出來，怎麼處理由你決定。

## 用法

### 收集後一次清理

```ts
import { definePullSetKey, pullSet } from '@youmenomi/ts-toolkit/pull-kit';

// 型別只在 key 上宣告一次，之後每次取用都有型別
const DISPOSERS = definePullSetKey<() => void>('disposers');
const TWEENS = definePullSetKey<gsap.core.Tween>('tweens');

class Player {
  init() {
    pullSet(this, DISPOSERS)
      .add(reaction(() => store.volume, updateVolume))
      .add(reaction(() => store.language, updateLanguage));
  }

  open() {
    pullSet(this, TWEENS).add(gsap.to(panel, { x: 100 }));
  }

  pause() {
    pullSet(this, TWEENS).forEach((tween) => tween.pause());
  }

  dispose() {
    pullSet(this, DISPOSERS).forEach((dispose) => dispose());
    pullSet(this, DISPOSERS).clear();

    pullSet(this, TWEENS).forEach((tween) => tween.kill());
    pullSet(this, TWEENS).clear();
  }
}
```

tween 直接存進去，不用包成清理函式，取出時才能選擇要暫停還是停掉。

### 用名稱管理

同名的要互相取代時，改用 `pullMap`：

```ts
import { definePullMapKey, pullMap } from '@youmenomi/ts-toolkit/pull-kit';

const NAMED_TWEENS = definePullMapKey<string, gsap.core.Tween>('named-tweens');

function play(owner: object, name: string, tween: gsap.core.Tween) {
  const tweens = pullMap(owner, NAMED_TWEENS);
  tweens.get(name)?.kill();
  tweens.set(name, tween);
}
```

### 替別人的物件記錄狀態

寫裝飾器或工具函式時，也能用來記錄狀態，不會改動對方的型別，也不會撞名：

```ts
import {
  definePullPropKey,
  pullProp,
  pushProp,
} from '@youmenomi/ts-toolkit/pull-kit';

const LAST_USED = definePullPropKey<number>('last-used');

const owner = {};

pushProp(owner, Date.now(), LAST_USED);
pullProp(owner, LAST_USED); // number | undefined

Object.keys(owner); // []，不會出現在物件的欄位裡
```

[`decorate-kit`](../decorate-kit/README.md) 就是用它來記錄狀態。

## API

| 資料種類  | 建立 key                       | 取用                       | 是否存在                  |
| --------- | ------------------------------ | -------------------------- | ------------------------- |
| `Map`     | `definePullMapKey<K, V>()`     | `pullMap(owner, key?)`     | `hasMap(owner, key?)`     |
| `Set`     | `definePullSetKey<T>()`        | `pullSet(owner, key?)`     | `hasSet(owner, key?)`     |
| `WeakMap` | `definePullWeakMapKey<K, V>()` | `pullWeakMap(owner, key?)` | `hasWeakMap(owner, key?)` |
| `WeakSet` | `definePullWeakSetKey<T>()`    | `pullWeakSet(owner, key?)` | `hasWeakSet(owner, key?)` |
| 單一值    | `definePullPropKey<T>()`       | `pullProp(owner, key?)`    | `hasProp(owner, key?)`    |

- 前四種在取用時，沒有就建立，有就回傳同一個。
- 單一值用 `pushProp(owner, value, key?)` 寫入，用 `deleteProp(owner, key?)` 移除。還沒寫入時 `pullProp` 回傳 `undefined`。
- `owner` 可以是物件或函式，其他型別會丟出錯誤。
- 建立 key 時可以傳入名稱，方便除錯。省略 `key` 時會使用該物件共用的預設資料，為避免互相影響，建議都使用自己的 key。

### 型別

| 型別                   | 說明                              |
| ---------------------- | --------------------------------- |
| `PullMapKey<K, V>`     | `definePullMapKey` 建立的 key     |
| `PullSetKey<T>`        | `definePullSetKey` 建立的 key     |
| `PullWeakMapKey<K, V>` | `definePullWeakMapKey` 建立的 key |
| `PullWeakSetKey<T>`    | `definePullWeakSetKey` 建立的 key |
| `PullPropKey<T>`       | `definePullPropKey` 建立的 key    |

## 注意

- 資料不可列舉，`{ ...owner }` 不會複製它。
- 子類別不會讀到父類別的資料，兩者各自獨立。
- 被 `Object.freeze()` 凍結的物件無法記錄資料，第一次取用時會丟出錯誤。
