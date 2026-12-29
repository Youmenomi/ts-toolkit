export type RoadmapPos = {
  x: number;
  y: number;
};

export type IRoadItem<TValue> = RoadmapPos & {
  value?: TValue;
};

export interface IRoad<
  TValue = unknown,
  TItem extends IRoadItem<TValue> = IRoadItem<TValue>,
> {
  get lastItem(): TItem | undefined;

  askPosition(...args: unknown[]): RoadmapPos;

  push(...args: unknown[]): void;

  /** Columns of cells, `map[x][y]`. Cells without a result are left unset. */
  get map(): TItem[][];

  flush(): void;
}

export enum RoadmapColor {
  Red,
  Blue,
}

/** The value is how many columns back each road compares with. */
export enum DerivedRoadKind {
  BigEye = 1,
  Small,
  Cockroach,
}
