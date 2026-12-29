import type { IRoad, IRoadItem, RoadmapPos } from './const';

export type BeadRoadItem<TValue> = IRoadItem<TValue>;

/** Fills each column from top to bottom, then moves on to the next one. */
export class BeadRoad<TValue = unknown> implements IRoad<
  TValue,
  BeadRoadItem<TValue>
> {
  protected tileMap: BeadRoadItem<TValue>[][] = [];

  protected _lastItem?: BeadRoadItem<TValue>;
  get lastItem() {
    return this._lastItem;
  }

  constructor(protected tileMapHeight = 6) {
    if (tileMapHeight < 1 || tileMapHeight % 1 !== 0) throw new RangeError();
  }

  /** Where the next result will land. Does not change anything. */
  askPosition(): RoadmapPos {
    if (!this._lastItem) return { x: 0, y: 0 };
    const { x, y } = this._lastItem;
    return y === this.tileMapHeight - 1 ? { x: x + 1, y: 0 } : { x, y: y + 1 };
  }

  push(value?: TValue) {
    const { x, y } = this.askPosition();
    this._lastItem = { x, y, value };
    (this.tileMap[x] ??= [])[y] = this._lastItem;
  }

  get map() {
    return this.tileMap;
  }

  flush() {
    this.tileMap = [];
    this._lastItem = undefined;
  }
}
