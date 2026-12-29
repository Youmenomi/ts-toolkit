import { describe, expect, it } from 'vitest';

import {
  BaccaratResult,
  BaccaratTrend,
  BaccaratTrends,
  BeadRoad,
  BigRoad,
  DerivedRoadKind,
  DerivedRoads,
  RoadmapColor,
} from '.';

const KINDS = [
  DerivedRoadKind.BigEye,
  DerivedRoadKind.Small,
  DerivedRoadKind.Cockroach,
];

function createRandom(seed: number) {
  let state = seed;
  return () => (state = (state * 48271) % 2147483647) / 2147483647;
}

function randomHands(random: () => number, length: number) {
  return Array.from({ length }, () => (random() < 0.5 ? 'B' : 'P'));
}

function pushAll(road: BigRoad<string>, hands: string) {
  for (const hand of hands) road.push(hand);
}

function draw(road: BigRoad<string>, height = 6) {
  return Array.from({ length: height }, (_, y) =>
    Array.from(
      { length: road.map.length },
      (_, x) => road.map[x]?.[y]?.type ?? '.',
    ).join(''),
  );
}

describe('BeadRoad', () => {
  it('fills a column before starting the next one', () => {
    const road = new BeadRoad<number>(2);
    expect(road.lastItem).toBeUndefined();
    for (const value of [1, 2, 3]) road.push(value);
    expect(road.map).toEqual([
      [
        { x: 0, y: 0, value: 1 },
        { x: 0, y: 1, value: 2 },
      ],
      [{ x: 1, y: 0, value: 3 }],
    ]);
    expect(road.askPosition()).toEqual({ x: 1, y: 1 });
    road.flush();
    expect(road.map).toEqual([]);
    expect(road.askPosition()).toEqual({ x: 0, y: 0 });
  });

  it('rejects a height that is not a positive integer', () => {
    expect(() => new BeadRoad(0)).toThrow(RangeError);
    expect(() => new BeadRoad(1.5)).toThrow(RangeError);
  });
});

describe('BigRoad', () => {
  it('goes down on a streak and starts a new column on a change', () => {
    const road = new BigRoad<string>(3);
    pushAll(road, 'BBPB');
    expect(draw(road, 3)).toEqual(['BPB', 'B..', '...']);
  });

  it('turns right at the bottom and at a taken cell', () => {
    const road = new BigRoad<string>(3);
    pushAll(road, 'BBBBB');
    expect(draw(road, 3)).toEqual(['B..', 'B..', 'BBB']);
    pushAll(road, 'PPPP');
    expect(draw(road, 3)).toEqual(['BP..', 'BPPP', 'BBB.']);
  });

  it('skips columns whose first row is taken when a streak ran along the top', () => {
    const road = new BigRoad<string>(1);
    pushAll(road, 'BBBP');
    expect(draw(road, 1)).toEqual(['BBBP']);
  });

  it('answers askPosition without changing anything, and push agrees with it', () => {
    const random = createRandom(3);
    for (let game = 0; game < 50; game++) {
      const road = new BigRoad<string>();
      const taken = new Set<string>();
      for (const hand of randomHands(random, 80)) {
        const before = JSON.stringify(road.map);
        road.askPosition('B');
        road.askPosition('P');
        expect(JSON.stringify(road.map)).toBe(before);

        const asked = road.askPosition(hand);
        road.push(hand);
        expect(road.lastItem).toMatchObject({ type: hand, ...asked });
        const cell = `${asked.x},${asked.y}`;
        expect(taken.has(cell)).toBe(false);
        taken.add(cell);
      }
    }
  });

  it('starts over after flush', () => {
    const road = new BigRoad<string>();
    pushAll(road, 'BBP');
    road.flush();
    expect(road.lastItem).toBeUndefined();
    pushAll(road, 'P');
    expect(draw(road, 1)).toEqual(['P']);
  });

  it('rejects a fractional height and an undefined type', () => {
    expect(() => new BigRoad(1.5)).toThrow(RangeError);
    expect(() => new BigRoad().push(undefined)).toThrow('Undefined');
  });
});

/** The rule as it is explained to players, written independently of the implementation. */
function expectedColors(hands: string[], offset: number) {
  const columns: number[] = [];
  const colors: RoadmapColor[] = [];
  hands.forEach((hand, i) => {
    if (hand === hands[i - 1]) columns[columns.length - 1]++;
    else columns.push(1);
    const column = columns.length - 1;
    const row = columns[column];
    if (row === 1) {
      // New column: are the previous column and the one `offset` before it equally long?
      if (column < offset + 1) return;
      const equal = columns[column - 1] === columns[column - 1 - offset];
      colors.push(equal ? RoadmapColor.Red : RoadmapColor.Blue);
    } else {
      // Same column: blue only when it has just grown one past the column `offset` before it.
      if (column < offset) return;
      const justPassed = columns[column - offset] === row - 1;
      colors.push(justPassed ? RoadmapColor.Blue : RoadmapColor.Red);
    }
  });
  return colors;
}

describe('DerivedRoads', () => {
  it('has the colours of the published rule', () => {
    const random = createRandom(11);
    for (let game = 0; game < 200; game++) {
      const hands = randomHands(random, 70);
      const roads = new DerivedRoads<string, number>();
      hands.forEach((hand, i) => roads.push(hand, i));
      for (const kind of KINDS) {
        const colors = roads
          .getMap(kind)
          .flat()
          .sort((a, b) => a.value! - b.value!)
          .map(({ type }) => type);
        expect(colors).toEqual(expectedColors(hands, kind));
      }
    }
  });

  it('predicts what the next push does', () => {
    const roads = new DerivedRoads<string, number>();
    randomHands(createRandom(5), 70).forEach((hand, i) => {
      const asked = KINDS.map((kind) => ({
        color: roads.askColor(kind, hand),
        position: roads.askPosition(kind, hand),
      }));
      roads.push(hand, i);
      KINDS.forEach((kind, k) => {
        const added = roads
          .getMap(kind)
          .flat()
          .find(({ value }) => value === i);
        const { color, position } = asked[k];
        expect(added).toEqual(
          position ? { type: color, ...position, value: i } : undefined,
        );
      });
    });
  });

  it('uses the given height, and starts over after flush', () => {
    const roads = new DerivedRoads<string>(2);
    for (const hand of 'BPBPBPBP') roads.push(hand);
    const map = roads.getMap(DerivedRoadKind.BigEye);
    expect(Math.max(...map.map((column) => column.length))).toBe(2);
    roads.flush();
    expect(roads.getMap(DerivedRoadKind.BigEye)).toEqual([]);
    expect(roads.askColor(DerivedRoadKind.BigEye, 'B')).toBeNull();
  });
});

function trendOf(hands: string, max?: number) {
  const trends = new BaccaratTrends(max);
  for (const hand of hands) {
    if (hand === 'B') trends.pushBanker();
    else if (hand === 'P') trends.pushPlayer();
    else trends.pushTie();
  }
  return trends;
}

describe('BaccaratTrends', () => {
  it.each([
    ['BP', BaccaratTrend.NONE],
    ['PBBBB', BaccaratTrend.LONG_BANKERS],
    ['BPPPP', BaccaratTrend.LONG_PLAYERS],
    ['PBBPBB', BaccaratTrend.PLAYER_2BANKERS],
    ['BPPBPP', BaccaratTrend.BANKER_2PLAYERS],
    ['BBPBPB', BaccaratTrend.SINGLE_HOP],
    ['PPPPBPBP', BaccaratTrend.LONG_TO_SINGLE_HOP],
    ['BPPBPPBPB', BaccaratTrend.MEET_BANKER_HOP],
    ['PBBPBBPBP', BaccaratTrend.MEET_PLAYER_HOP],
    ['BBPBBPBBPB', BaccaratTrend.MEET_BANKER_CONTINUE],
    ['PPBPPBPPBP', BaccaratTrend.MEET_PLAYER_CONTINUE],
    ['BBPPBBPPB', BaccaratTrend.CONNECTED_CONTINUE],
  ])('recognises %s as %s', (hands, trend) => {
    expect(trendOf(hands).type).toBe(trend);
  });

  // Each of these matches both trends. The one listed later in `BaccaratTrend` wins.
  it.each([
    ['PPPPBPBP', BaccaratTrend.LONG_TO_SINGLE_HOP, BaccaratTrend.SINGLE_HOP],
    ['BPBPBPB', BaccaratTrend.MEET_BANKER_HOP, BaccaratTrend.SINGLE_HOP],
    ['PBPBPBP', BaccaratTrend.MEET_PLAYER_HOP, BaccaratTrend.SINGLE_HOP],
    [
      'BBPPBBPPB',
      BaccaratTrend.CONNECTED_CONTINUE,
      BaccaratTrend.MEET_BANKER_CONTINUE,
    ],
  ])('takes %s for %s rather than %s', (hands, trend) => {
    expect(trendOf(hands).type).toBe(trend);
  });

  it('ignores ties', () => {
    const trends = trendOf('BTBBTBT');
    expect(trends.type).toBe(BaccaratTrend.LONG_BANKERS);
    expect(trends.lastBead).toBe(BaccaratResult.Banker);
  });

  it('only looks at the latest results, ties included', () => {
    expect(trendOf('BBBB', 4).type).toBe(BaccaratTrend.LONG_BANKERS);
    expect(trendOf('BBBBT', 4).type).toBe(BaccaratTrend.NONE);

    const random = createRandom(7);
    for (let game = 0; game < 300; game++) {
      const hands = Array.from({ length: 30 }, () => {
        const value = random();
        return value < 0.4 ? 'B' : value < 0.8 ? 'P' : 'T';
      }).join('');
      for (const max of [1, 4, 12]) {
        expect(trendOf(hands, max).type).toBe(trendOf(hands.slice(-max)).type);
      }
    }
  });

  it('survives a window that holds nothing but ties', () => {
    const trends = trendOf('BTTTTTB', 3);
    expect(trends.type).toBe(BaccaratTrend.NONE);
    expect(trends.lastBead).toBe(BaccaratResult.Banker);
  });

  it('starts over after flush', () => {
    const trends = trendOf('BBBB');
    trends.flush();
    expect(trends.type).toBe(BaccaratTrend.NONE);
    expect(trends.lastBead).toBeUndefined();
  });
});
