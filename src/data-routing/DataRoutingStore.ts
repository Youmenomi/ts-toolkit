import { action, makeObservable, observable, runInAction } from 'mobx';

import { OrderGuard } from '../order-guard';
import { isCaught, safeAwait, type SafeResult } from '../safe-catcher';

type ShadowType<T> = { type?: T };

export type RouteDataKey<TState> = ShadowType<TState>;

export function defineRouteDataKey<TData>(
  description?: string | number,
): RouteDataKey<TData> {
  return Symbol(description) as RouteDataKey<TData>;
}

type ILoader<TState, TData> = (state?: TState) => Promise<TData>;

type DataKey = unknown;
type LoadedData = unknown;

export type DataRoutingOptions = {
  /**
   * Whether loaded data becomes deeply observable. Defaults to true.
   * Set to false for data that is only replaced as a whole, never edited in place: it is then
   * stored as is, which is much cheaper for large data such as translations.
   */
  deep?: boolean;
  /**
   * Milliseconds after which a loader that has not answered counts as failed. Off by default.
   * Without it, a loader that never answers also blocks every later change().
   */
  timeout?: number;
};

type Results = Map<DataKey, SafeResult<LoadedData>>;

/** One run of change(), including the changes that were requested while it was running. */
type Switching<TState> = {
  /** The state being loaded now. */
  target: TState;
  /** The latest state requested meanwhile. It is loaded once the current round has ended. */
  next?: { state: TState };
  /** Loads of the current round. */
  tasks: Map<DataKey, Promise<SafeResult<LoadedData>>>;
  /** Loads requested while `next` was set. Only needed if `next` is withdrawn. */
  waiting: Set<DataKey>;
  /** Writes held back while `next` is set. Dropped if `next` is loaded. */
  held: (() => void)[];
  /** Resolves with the results of the last round. */
  finished: Promise<Results>;
};

/**
 * Keeps a set of data in step with one state, such as translations with the current language.
 *
 * Changing the state reruns every loader at the same time, and each result is written as soon as
 * it arrives. While a change is running, only the latest further request is remembered, so
 * switching ten times in a row does not download everything ten times.
 */
export class DataRoutingStore<TState> {
  protected orderGuard = new OrderGuard<DataKey>();
  protected lastOrder = 0;
  protected switching?: Switching<TState>;
  protected timeout?: number;

  @observable.ref
  protected dataMap: Map<DataKey, LoadedData>;

  @observable
  protected _currState?: TState;
  get currState() {
    return this._currState;
  }

  /**
   * Reruns every loader for the new state and resolves with their results.
   * If another change is running, it waits for that one, and a later call replaces this one.
   * Every call then resolves with the results of the state that was finally loaded.
   */
  @action
  async change(state: TState) {
    const { switching } = this;
    if (!switching) return [...(await this.startSwitching(state)).values()];

    if (!Object.is(state, switching.target)) {
      switching.next = { state };
    } else if (switching.next) {
      // Back to what is already loading: carry on as if nothing happened.
      switching.next = undefined;
      this.releaseHeld(switching);
      for (const id of switching.waiting)
        if (this.loaderMap.has(id)) void this.addTask(switching, id);
      switching.waiting.clear();
    }
    return [...(await switching.finished).values()];
  }

  protected loaderMap = new Map<DataKey, ILoader<TState, LoadedData>>();

  constructor(options: DataRoutingOptions = {}) {
    this.dataMap = observable.map<DataKey, LoadedData>(undefined, {
      deep: options.deep ?? true,
    });
    this.timeout = options.timeout;
    makeObservable(this);
  }

  hasData(id: DataKey) {
    return this.dataMap.has(id);
  }
  hasLoader(id: DataKey) {
    return this.loaderMap.has(id);
  }

  set<T>(id: RouteDataKey<T>, loader: ILoader<TState, T>): this;
  set(
    id: Exclude<unknown, RouteDataKey<any>>,
    loader: ILoader<TState, LoadedData>,
  ): this;
  set(id: DataKey, loader: ILoader<TState, LoadedData>) {
    this.loaderMap.set(id, loader);
    return this;
  }

  unset(id: DataKey, isClear = true) {
    this.loaderMap.delete(id);
    if (isClear) this.clearData(id);
    return this;
  }
  protected getLoader(id: DataKey) {
    const loader = this.loaderMap.get(id);
    if (!loader) throw new Error("This shouldn't happen");
    return loader;
  }

  get<T>(id: RouteDataKey<T>): T;
  get(id: Exclude<unknown, RouteDataKey<any>>): unknown;
  get(id: DataKey) {
    // has(), not truthiness: 0, '' and false are valid data.
    if (!this.dataMap.has(id))
      throw new Error(
        `No data found for ID: ${String(id)}. Please load first.`,
      );
    return this.dataMap.get(id);
  }

  async append<T>(
    id: RouteDataKey<T>,
    loader: ILoader<TState, T>,
  ): Promise<SafeResult<T>>;
  async append(
    id: Exclude<unknown, RouteDataKey<any>>,
    loader: ILoader<TState, LoadedData>,
  ): Promise<SafeResult<unknown>>;
  async append(id: DataKey, loader: ILoader<TState, LoadedData>) {
    this.loaderMap.set(id, loader);
    return this.load(id);
  }

  /** Loads one item for the current state, or for the new one while a change is running. */
  async load(id: DataKey): Promise<SafeResult<LoadedData>> {
    const loader = this.getLoader(id);
    const { switching } = this;
    if (!switching) return this.runLoader(id, loader, this._currState);
    if (!switching.next) return this.addTask(switching, id);

    switching.waiting.add(id);
    const results = await switching.finished;
    return (
      results.get(id) ?? {
        caught: new Error(`Loader was removed before it ran: ${String(id)}`),
      }
    );
  }
  async reload() {
    return Promise.all([...this.loaderMap.keys()].map((id) => this.load(id)));
  }

  @action
  clearData(id: DataKey) {
    this.dataMap.delete(id);
    return this;
  }
  @action
  clearAllData() {
    this.dataMap.clear();
    return this;
  }

  protected startSwitching(target: TState) {
    const switching: Switching<TState> = {
      target,
      tasks: new Map(),
      waiting: new Set(),
      held: [],
      finished: Promise.resolve(new Map()),
    };
    this.switching = switching;
    switching.finished = this.runSwitching(switching);
    return switching.finished;
  }

  protected async runSwitching(switching: Switching<TState>): Promise<Results> {
    for (;;) {
      const results = await this.runRound(switching);
      // Disposed while loading.
      if (this.switching !== switching) return results;
      if (!switching.next) {
        this.switching = undefined;
        runInAction(() => {
          this._currState = switching.target;
        });
        return results;
      }
      switching.target = switching.next.state;
      switching.next = undefined;
      switching.tasks = new Map();
      switching.waiting.clear();
      switching.held = [];
    }
  }

  protected async runRound(switching: Switching<TState>): Promise<Results> {
    const { tasks } = switching;
    // After an await we are no longer inside the action of change().
    runInAction(() => {
      for (const id of this.loaderMap.keys()) void this.addTask(switching, id);
    });
    const results: Results = new Map();
    // Items can be added or loaded again during the round, so repeat until nothing is new.
    for (;;) {
      const started = [...tasks];
      await Promise.all(
        started.map(async ([id, task]) => results.set(id, await task)),
      );
      if (
        tasks.size === started.length &&
        started.every(([id, task]) => tasks.get(id) === task)
      )
        return results;
    }
  }

  protected addTask(switching: Switching<TState>, id: DataKey) {
    const task = this.runLoader(id, this.getLoader(id), switching.target);
    switching.tasks.set(id, task);
    return task;
  }

  protected releaseHeld(switching: Switching<TState>) {
    const { held } = switching;
    switching.held = [];
    for (const write of held) write();
  }

  protected async runLoader(
    id: DataKey,
    loader: ILoader<TState, LoadedData>,
    state?: TState,
  ) {
    const order = ++this.lastOrder;
    // Called inside an async function, so a loader that throws synchronously is also caught.
    const result = await safeAwait(
      this.withTimeout((async () => loader(state))()),
    );
    if (isCaught(result)) return result;

    const write = () => {
      // Skip the write if the loader was removed while it was running.
      if (!this.loaderMap.has(id)) return;
      // Skip it too if a newer load of the same item was already written.
      this.orderGuard.updateValue(id, order, () => this.write(id, result.done));
    };
    if (this.switching?.next) this.switching.held.push(write);
    else write();
    return result;
  }

  protected async withTimeout<T>(loading: Promise<T>): Promise<T> {
    const { timeout } = this;
    if (timeout === undefined) return loading;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const expired = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error(`Loader timed out after ${timeout} ms`)),
        timeout,
      );
    });
    try {
      return await Promise.race([loading, expired]);
    } finally {
      clearTimeout(timer);
    }
  }

  @action
  protected write(id: DataKey, data: LoadedData) {
    this.dataMap.set(id, data);
  }

  @action
  dispose() {
    this.dataMap.clear();
    this.loaderMap.clear();
    this.switching = undefined;
    this.orderGuard.dispose();
  }
}
