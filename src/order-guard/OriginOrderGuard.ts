type PendingUpdater = { order: number; updater: () => unknown };

type OriginOrderGuardItem = {
  initialized: boolean;
  order: number;
  /** 上次採用的「更新」序號，不含初始資料 */
  updateOrder?: number;
  pending?: PendingUpdater;
};

type KeyItemMap<TKey> = Map<TKey, OriginOrderGuardItem>;

/** 處理 需要初始化基礎設施 和 更新資料 發生亂序問題的過濾器
 *  初始化前只保留 order 最大的一筆更新，因此每筆更新都必須是完整的新值
 */
export class OriginOrderGuard<TKey> {
  protected groupMap: Map<unknown, KeyItemMap<TKey>> = new Map();

  protected getItem(key: TKey, group: unknown): OriginOrderGuardItem {
    let itemMap = this.groupMap.get(group);
    if (!itemMap) {
      itemMap = new Map() as KeyItemMap<TKey>;
      this.groupMap.set(group, itemMap);
    }
    let item = itemMap.get(key);
    if (!item) {
      item = { initialized: false, order: -Infinity };
      itemMap.set(key, item);
    }
    return item;
  }

  initValue(
    key: TKey,
    order: number,
    updater: () => unknown,
    group?: unknown,
  ): void {
    const item = this.getItem(key, group);
    if (item.initialized) {
      if (order > item.order) {
        item.order = order;
        updater();
      }
      return;
    }

    const { pending } = item;
    item.initialized = true;
    item.order = order;
    item.pending = undefined;
    updater();
    if (pending && pending.order > item.order) {
      item.order = pending.order;
      pending.updater();
    }
  }

  updateValue(
    key: TKey,
    order: number,
    updater: () => unknown,
    group?: unknown,
  ): void {
    const item = this.getItem(key, group);
    if (order === item.updateOrder)
      console.warn(
        '[order-guard] ignored an update with the same order as the one before',
        { key, order, group },
      );
    if (!(order > item.order)) return;

    item.order = order;
    item.updateOrder = order;
    if (item.initialized) updater();
    else item.pending = { order, updater };
  }

  reset(): void {
    for (const itemMap of this.groupMap.values()) itemMap.clear();
    this.groupMap.clear();
  }

  dispose(): void {
    this.reset();
  }
}
