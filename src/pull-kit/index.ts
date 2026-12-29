type ShadowType<T> = { type?: T };

const pkgName = 'pull-kit';

type Admin<TKey, TValue> = {
  dataMap: Map<TKey | undefined, TValue>;
};
function pullAdmin<TKey, TValue>(
  owner: any,
  symbol: symbol,
): Admin<TKey, TValue> {
  if (
    (typeof owner !== 'object' && typeof owner !== 'function') ||
    owner === null
  ) {
    throw new Error(`[${pkgName}] Failed to pull kit from owner`);
  }
  if (!hasAdmin(owner, symbol)) {
    // Non-enumerable, so `{ ...owner }` does not copy a reference to the same data.
    Object.defineProperty(owner, symbol, {
      value: { dataMap: new Map() } satisfies Admin<TKey, TValue>,
    });
  }
  return owner[symbol];
}
// Own property only: a subclass must not pick up the data of its parent class.
function hasAdmin(owner: any, symbol: symbol) {
  return Object.hasOwn(owner, symbol);
}

export type PullMapKey<TKey, TValue> = ShadowType<[TKey, TValue]>;
export function definePullMapKey<K = any, V = any>(
  description?: string | number,
): PullMapKey<K, V> {
  return Symbol(description) as PullMapKey<K, V>;
}
const PULL_MAP_ADMIN = Symbol(`${pkgName}-admin:map`);
export function pullMap<K, V>(
  owner: unknown,
  key?: PullMapKey<K, V>,
): Map<K, V> {
  const admin = pullAdmin<PullMapKey<K, V>, Map<K, V>>(owner, PULL_MAP_ADMIN);
  let map = admin.dataMap.get(key);
  if (!map) {
    map = new Map<K, V>();
    admin.dataMap.set(key, map);
  }
  return map;
}
export function hasMap<K, V>(owner: unknown, key?: PullMapKey<K, V>) {
  if (!hasAdmin(owner, PULL_MAP_ADMIN)) return false;
  const admin = pullAdmin<PullMapKey<K, V>, Map<K, V>>(owner, PULL_MAP_ADMIN);
  return admin.dataMap.has(key);
}

export type PullWeakMapKey<TKey, TValue> = ShadowType<[TKey, TValue]>;
export function definePullWeakMapKey<K = any, V = any>(
  description?: string | number,
): PullWeakMapKey<K, V> {
  return Symbol(description) as PullWeakMapKey<K, V>;
}
const PULL_WEAK_MAP_ADMIN = Symbol(`${pkgName}-admin:weak-map`);
export function pullWeakMap<K extends WeakKey, V>(
  owner: unknown,
  key?: PullWeakMapKey<K, V>,
): WeakMap<K, V> {
  const admin = pullAdmin<PullWeakMapKey<K, V>, WeakMap<K, V>>(
    owner,
    PULL_WEAK_MAP_ADMIN,
  );
  let weakMap = admin.dataMap.get(key);
  if (!weakMap) {
    weakMap = new WeakMap<K, V>();
    admin.dataMap.set(key, weakMap);
  }
  return weakMap;
}
export function hasWeakMap<K extends WeakKey, V>(
  owner: unknown,
  key?: PullWeakMapKey<K, V>,
) {
  if (!hasAdmin(owner, PULL_WEAK_MAP_ADMIN)) return false;
  const admin = pullAdmin<PullWeakMapKey<K, V>, WeakMap<K, V>>(
    owner,
    PULL_WEAK_MAP_ADMIN,
  );
  return admin.dataMap.has(key);
}

export type PullSetKey<TValue> = ShadowType<TValue>;
export function definePullSetKey<T = any>(
  description?: string | number,
): PullSetKey<T> {
  return Symbol(description) as PullSetKey<T>;
}
const PULL_SET_ADMIN = Symbol(`${pkgName}-admin:set`);
export function pullSet<T>(owner: unknown, key?: PullSetKey<T>): Set<T> {
  const admin = pullAdmin<PullSetKey<T>, Set<T>>(owner, PULL_SET_ADMIN);
  let set = admin.dataMap.get(key);
  if (!set) {
    set = new Set<T>();
    admin.dataMap.set(key, set);
  }
  return set;
}
export function hasSet<T>(owner: unknown, key?: PullSetKey<T>) {
  if (!hasAdmin(owner, PULL_SET_ADMIN)) return false;
  const admin = pullAdmin<PullSetKey<T>, Set<T>>(owner, PULL_SET_ADMIN);
  return admin.dataMap.has(key);
}

export type PullWeakSetKey<TValue> = ShadowType<TValue>;
export function definePullWeakSetKey<T = any>(
  description?: string | number,
): PullWeakSetKey<T> {
  return Symbol(description) as PullWeakSetKey<T>;
}
const PULL_WEAK_SET_ADMIN = Symbol(`${pkgName}-admin:weak-set`);
export function pullWeakSet<T extends WeakKey>(
  owner: unknown,
  key?: PullWeakSetKey<T>,
): WeakSet<T> {
  const admin = pullAdmin<PullWeakSetKey<T>, WeakSet<T>>(
    owner,
    PULL_WEAK_SET_ADMIN,
  );
  let weakSet = admin.dataMap.get(key);
  if (!weakSet) {
    weakSet = new WeakSet<T>();
    admin.dataMap.set(key, weakSet);
  }
  return weakSet;
}
export function hasWeakSet<T extends WeakKey>(
  owner: unknown,
  key?: PullWeakSetKey<T>,
) {
  if (!hasAdmin(owner, PULL_WEAK_SET_ADMIN)) return false;
  const admin = pullAdmin<PullWeakSetKey<T>, WeakSet<T>>(
    owner,
    PULL_WEAK_SET_ADMIN,
  );
  return admin.dataMap.has(key);
}

export type PullPropKey<TValue> = ShadowType<TValue>;
export function definePullPropKey<T = any>(
  description?: string | number,
): PullPropKey<T> {
  return Symbol(description) as PullPropKey<T>;
}
const PULL_PROP_ADMIN = Symbol(`${pkgName}-admin:prop`);
export function pullProp<T>(
  owner: unknown,
  key?: PullPropKey<T>,
): T | undefined {
  const admin = pullAdmin<PullPropKey<T>, T>(owner, PULL_PROP_ADMIN);
  const value = admin.dataMap.get(key);
  return value;
}
export function pushProp<T>(
  owner: unknown,
  value: T,
  key?: PullPropKey<T>,
): void {
  const admin = pullAdmin<PullPropKey<T>, T>(owner, PULL_PROP_ADMIN);
  admin.dataMap.set(key, value);
}
// eslint-disable-next-line @typescript-eslint/no-redundant-type-constituents -- kept to document the intended key
export function hasProp<TKey extends unknown | PullPropKey<any>>(
  owner: unknown,
  key?: TKey,
) {
  if (!hasAdmin(owner, PULL_PROP_ADMIN)) return false;
  const admin = pullAdmin<TKey, any>(owner, PULL_PROP_ADMIN);
  return admin.dataMap.has(key);
}
// eslint-disable-next-line @typescript-eslint/no-redundant-type-constituents -- kept to document the intended key
export function deleteProp<TKey extends unknown | PullPropKey<any>>(
  owner: unknown,
  key?: TKey,
): void {
  const admin = pullAdmin<TKey, any>(owner, PULL_PROP_ADMIN);
  admin.dataMap.delete(key);
}
