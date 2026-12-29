type PendingUpdater = { order: number; updater: () => unknown };

type OriginOrderGuardItem = {
  initialized: boolean;
  order: number;
  pending: PendingUpdater[];
};

type KeyItemMap<TKey> = Map<TKey, OriginOrderGuardItem>;

/** 處理 需要初始化基礎設施 和 更新資料 發生亂序問題的過濾器
 *  mode 'single': pending 只保留 order 最大的一筆（預設）
 *  mode 'multi':  pending 保留全部
 */
export class OriginOrderGuard<TKey> {
  private readonly mode: 'single' | 'multi';
  protected groupMap: Map<unknown, KeyItemMap<TKey>> = new Map();

  constructor(mode: 'single' | 'multi' = 'single') {
    this.mode = mode;
  }

  protected getItem(key: TKey, group: unknown): OriginOrderGuardItem {
    let itemMap = this.groupMap.get(group);
    if (!itemMap) {
      itemMap = new Map() as KeyItemMap<TKey>;
      this.groupMap.set(group, itemMap);
    }
    let item = itemMap.get(key);
    if (!item) {
      item = { initialized: false, order: -Infinity, pending: [] };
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
      this.updateValue(key, order, updater, group);
      return;
    }
    item.initialized = true;
    item.order = order;
    updater();
    item.pending
      .filter((p) => p.order > order)
      .sort((a, b) => a.order - b.order)
      .forEach((p) => {
        item.order = p.order;
        p.updater();
      });
    item.pending = [];
  }

  updateValue(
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
    if (this.mode === 'single') {
      if (order <= item.order) return;
      item.order = order;
      item.pending[0] = { order, updater };
    } else {
      item.pending.push({ order, updater });
      if (order > item.order) item.order = order;
    }
  }

  reset(): void {
    for (const itemMap of this.groupMap.values()) itemMap.clear();
    this.groupMap.clear();
  }

  dispose(): void {
    this.reset();
  }
}
