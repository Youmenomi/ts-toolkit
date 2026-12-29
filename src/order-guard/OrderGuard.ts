type OrderGuardItem = {
  order: number;
};

type KeyItemMap<TKey> = Map<TKey, OrderGuardItem>;

/** 處理只有 更新資料 發生亂序問題的過濾器 */
export class OrderGuard<TKey> {
  protected groupMap: Map<unknown, KeyItemMap<TKey>> = new Map();

  protected getItem(key: TKey, group: unknown): OrderGuardItem {
    let itemMap = this.groupMap.get(group);
    if (!itemMap) {
      itemMap = new Map() as KeyItemMap<TKey>;
      this.groupMap.set(group, itemMap);
    }
    let item = itemMap.get(key);
    if (!item) {
      item = { order: -Infinity };
      itemMap.set(key, item);
    }
    return item;
  }

  updateValue(
    key: TKey,
    order: number,
    updater: () => unknown,
    group?: unknown,
  ): void {
    const item = this.getItem(key, group);
    if (order > item.order) {
      item.order = order;
      updater();
    }
  }

  /** 忘記所有序號，例如重新連線後序號會從頭開始時 */
  reset(): void {
    for (const itemMap of this.groupMap.values()) itemMap.clear();
    this.groupMap.clear();
  }

  dispose(): void {
    this.reset();
  }
}
