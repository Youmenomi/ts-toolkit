export type OptimisticUpdaterOptions<TState, TAction> = {
  /** The state to start from. */
  initial: TState;
  /** Works out the state after an action. Must return a new state instead of mutating the one it receives. */
  reduce: (state: TState, action: TAction) => TState;
  /** Called with the state to display whenever it changes. */
  onChange?: (state: TState) => void;
};

/** Stands for one staged action, so that two equal actions can be told apart. */
export type StagedAction<TAction> = { readonly action: TAction };

/**
 * Shows the result of an action before the server has answered.
 *
 * The displayed state is always the confirmed state plus every action still in flight, so
 * reverting one action never disturbs the others.
 *
 * Actions are applied to the confirmed state in the order they are confirmed. If that order
 * matters, settle them through a `PassQueue`.
 */
export class OptimisticUpdater<TState, TAction> {
  protected pending: StagedAction<TAction>[] = [];
  protected _confirmed: TState;
  protected _state: TState;

  constructor(protected options: OptimisticUpdaterOptions<TState, TAction>) {
    this._confirmed = options.initial;
    this._state = options.initial;
  }

  /** What to display: confirmed state plus the actions in flight. */
  get state() {
    return this._state;
  }

  /** What the server has acknowledged. */
  get confirmed() {
    return this._confirmed;
  }

  get isPending() {
    return this.pending.length > 0;
  }

  /** Apply an action right away. Pass what it returns to `confirm()` or `revert()`. */
  stage(action: TAction): StagedAction<TAction> {
    const staged = { action };
    this.pending.push(staged);
    this.update(this.options.reduce(this._state, action));
    return staged;
  }

  /**
   * The server accepted the action. If it also told the resulting state, pass that as `confirmed`;
   * otherwise the state is worked out with `reduce`.
   * Returns false if the action is no longer pending, e.g. after `reset()`.
   */
  confirm(staged: StagedAction<TAction>, confirmed?: TState) {
    const index = this.remove(staged);
    if (index < 0) return false;
    if (confirmed !== undefined) {
      this._confirmed = confirmed;
      this.replay();
      return true;
    }
    this._confirmed = this.options.reduce(this._confirmed, staged.action);
    // Confirming the oldest pending action cannot change what is displayed:
    // confirmed + [a0, ...rest] is the same as (confirmed + a0) + rest. Only replay otherwise.
    if (index > 0) this.replay();
    return true;
  }

  /**
   * The server rejected the action. If something else happened instead, e.g. only part of the
   * action went through, pass that as `override` and it is applied to the confirmed state.
   * Returns false if the action is no longer pending.
   */
  revert(staged: StagedAction<TAction>, override?: TAction) {
    if (this.remove(staged) < 0) return false;
    if (override !== undefined)
      this._confirmed = this.options.reduce(this._confirmed, override);
    this.replay();
    return true;
  }

  /**
   * The server reported a state that does not include the actions in flight. They are kept and
   * applied on top of it. If it does include one of them, use `confirm(staged, state)` instead.
   */
  sync(state: TState) {
    this._confirmed = state;
    this.replay();
  }

  /** Start over from a known state. Answers to actions still in flight will be ignored. */
  reset(state: TState = this.options.initial) {
    this.pending = [];
    this._confirmed = state;
    this.update(state);
  }

  /** Returns where the action was in the pending list, or -1. */
  protected remove(staged: StagedAction<TAction>) {
    const index = this.pending.indexOf(staged);
    if (index >= 0) this.pending.splice(index, 1);
    return index;
  }

  protected replay() {
    const { reduce } = this.options;
    this.update(
      this.pending.reduce(
        (state, { action }) => reduce(state, action),
        this._confirmed,
      ),
    );
  }

  protected update(state: TState) {
    if (Object.is(state, this._state)) return;
    this._state = state;
    this.options.onChange?.(state);
  }
}
