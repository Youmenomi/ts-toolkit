export type WatchdogOptions = {
  /** Silence, in ms, after which `onWarn` is called. */
  warnline: number;
  /** Further silence, in ms, after which `onDead` is called. */
  deadline: number;
  /** Time to check, such as by sending a ping. */
  onWarn: () => void;
  /** Still silent. The watchdog has stopped by itself. */
  onDead: () => void;
};

/**
 * - `stopped`: not started, or stopped, also by itself after `onDead`
 * - `watching`: everything is fine
 * - `warned`: `onWarn` was called, `onDead` is next
 */
export type WatchdogStatus = 'stopped' | 'watching' | 'warned';

/** Notices when something that should happen regularly no longer does. */
export class Watchdog {
  private timer?: ReturnType<typeof setTimeout>;
  private _status: WatchdogStatus = 'stopped';

  constructor(private readonly options: WatchdogOptions) {}

  get status(): WatchdogStatus {
    return this._status;
  }

  /** Throws when already running: use `kick()` to report a sign of life. */
  start() {
    if (this._status !== 'stopped')
      throw new Error(
        `[watchdog] Cannot start: it is already '${this._status}'. Use kick(), or stop() it first.`,
      );
    this.watch();
  }

  /** Reports a sign of life. Does nothing when stopped. */
  kick() {
    if (this._status !== 'stopped') this.watch();
  }

  stop() {
    this._status = 'stopped';
    clearTimeout(this.timer);
  }

  private watch() {
    this._status = 'watching';
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this._status = 'warned';
      // Before onWarn(), which may throw, or call kick() or stop().
      this.timer = setTimeout(() => {
        this._status = 'stopped';
        this.options.onDead();
      }, this.options.deadline);
      this.options.onWarn();
    }, this.options.warnline);
  }
}
