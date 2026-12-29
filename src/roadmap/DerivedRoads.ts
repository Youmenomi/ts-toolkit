import { BigRoad } from './BigRoad';
import { DerivedRoadKind, RoadmapColor } from './const';

const KINDS = [
  DerivedRoadKind.BigEye,
  DerivedRoadKind.Small,
  DerivedRoadKind.Cockroach,
] as const;

/**
 * Big Eye Boy, Small Road and Cockroach Pig. They compare the column lengths of the big road: red
 * when the pattern repeats, blue when it does not.
 */
export class DerivedRoads<TType = unknown, TValue = unknown> {
  protected bigRoads: Record<DerivedRoadKind, BigRoad<RoadmapColor, TValue>>;

  /** One column per streak, never turning right, so a column's length is the streak's length. */
  protected source = new BigRoad<TType, TValue>(Infinity);

  constructor(tileMapHeight = 6) {
    this.bigRoads = {
      [DerivedRoadKind.BigEye]: new BigRoad(tileMapHeight),
      [DerivedRoadKind.Small]: new BigRoad(tileMapHeight),
      [DerivedRoadKind.Cockroach]: new BigRoad(tileMapHeight),
    };
  }

  protected reverseColor(color: RoadmapColor) {
    return RoadmapColor.Red === color ? RoadmapColor.Blue : RoadmapColor.Red;
  }

  getMap(kind: DerivedRoadKind) {
    return this.bigRoads[kind].map;
  }

  /** The colour the next result adds if it is `type`, or `null` while there is too little history. */
  askColor(kind: DerivedRoadKind, type: TType) {
    const { map, lastItem } = this.source;
    const referOffset: number = kind;
    const lastIndex = map.length - 1;
    if (!lastItem || lastIndex < referOffset) return null;

    const aligned =
      map[lastIndex].length === map[lastIndex - referOffset].length;
    const color = aligned ? RoadmapColor.Red : RoadmapColor.Blue;
    return lastItem.type !== type ? color : this.reverseColor(color);
  }

  /** Where the next result will land if it is `type`, or `null` while there is too little history. */
  askPosition(kind: DerivedRoadKind, type: TType) {
    const color = this.askColor(kind, type);
    return color === null ? null : this.bigRoads[kind].askPosition(color);
  }

  push(type: TType, value?: TValue) {
    // `askColor` is about the next result, so ask before this one goes into the source.
    for (const kind of KINDS) {
      const color = this.askColor(kind, type);
      if (color !== null) this.bigRoads[kind].push(color, value);
    }
    this.source.push(type, value);
  }

  flush() {
    for (const kind of KINDS) this.bigRoads[kind].flush();
    this.source.flush();
  }
}
