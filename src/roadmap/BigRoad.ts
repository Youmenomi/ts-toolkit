import type { IRoad, IRoadItem, RoadmapPos } from './const';

export type BigRoadItem<TType, TValue> = IRoadItem<TValue> & {
  type: TType;
};

/**
 * Same results go down one column, a different result starts a new one. A streak turns right when it
 * reaches the bottom or a cell that is already taken.
 */
export class BigRoad<TType = unknown, TValue = unknown> implements IRoad<
  TValue,
  BigRoadItem<TType, TValue>
> {
  protected tileMap: BigRoadItem<TType, TValue>[][] = [];
  /** Column in which the current streak started. */
  protected startX = -1;

  protected _lastItem?: BigRoadItem<TType, TValue>;
  get lastItem() {
    return this._lastItem;
  }

  /** @param tileMapHeight Rows per column; `Infinity` never turns right. */
  constructor(protected tileMapHeight = 6) {
    if (tileMapHeight !== Infinity && tileMapHeight % 1 !== 0) {
      throw new RangeError();
    }
  }

  protected getNextStartX(currStartX: number): number {
    const nextX = currStartX + 1;
    return this.tileMap[nextX]?.[0] ? this.getNextStartX(nextX) : nextX;
  }

  /** Where the next result will land if it is `type`. Does not change anything. */
  askPosition(type: TType): RoadmapPos {
    if (!this._lastItem) return { x: 0, y: 0 };

    const { type: lastType, x, y } = this._lastItem;
    if (type !== lastType) return { x: this.getNextStartX(this.startX), y: 0 };

    const turned = this.startX !== x;
    const nextY = y + 1;
    if (turned || nextY >= this.tileMapHeight || this.tileMap[x][nextY]) {
      return { x: x + 1, y };
    }
    return { x, y: nextY };
  }

  push(type: TType, value?: TValue) {
    if (type === undefined) throw new Error('Undefined is not accepted');
    const { x, y } = this.askPosition(type);
    if (this._lastItem?.type !== type) this.startX = x;
    this._lastItem = { type, x, y, value };
    (this.tileMap[x] ??= [])[y] = this._lastItem;
  }

  get map() {
    return this.tileMap;
  }

  flush() {
    this.tileMap = [];
    this.startX = -1;
    this._lastItem = undefined;
  }
}
