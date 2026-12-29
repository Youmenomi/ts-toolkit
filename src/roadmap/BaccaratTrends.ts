/** [好路類型] */
export enum BaccaratTrend {
  /** [無] */
  NONE = 'NONE',
  /** [長莊] */
  LONG_BANKERS = 'LONG_BANKERS',
  /** [長閒] */
  LONG_PLAYERS = 'LONG_PLAYERS',
  /** [一閒兩莊] */
  PLAYER_2BANKERS = 'PLAYER_2BANKERS',
  /** [一莊兩閒] */
  BANKER_2PLAYERS = 'BANKER_2PLAYERS',
  /** [大路單跳] */
  SINGLE_HOP = 'SINGLE_HOP',
  /** [長路轉單跳] */
  LONG_TO_SINGLE_HOP = 'LONG_TO_SINGLE_HOP',
  /** [逢莊跳] */
  MEET_BANKER_HOP = 'MEET_BANKER_HOP',
  /** [逢閒跳] */
  MEET_PLAYER_HOP = 'MEET_PLAYER_HOP',
  /** [逢莊連] */
  MEET_BANKER_CONTINUE = 'MEET_BANKER_CONTINUE',
  /** [逢閒連] */
  MEET_PLAYER_CONTINUE = 'MEET_PLAYER_CONTINUE',
  /** [排排連] */
  CONNECTED_CONTINUE = 'CONNECTED_CONTINUE',
}

export enum BaccaratResult {
  Banker,
  Player,
  Tie,
}
type Line = { resultType: BaccaratResult; count: number };
type MatchRule = [BaccaratResult, Operator, number];
type Operator = '==' | '>=';

/** Match the most recent streaks against `rules`, latest first. */
function isMatch(lines: Line[], rules: MatchRule[]) {
  return (
    lines.length >= rules.length &&
    rules.every(([resultType, operator, count], i) => {
      const line = lines[lines.length - 1 - i];
      return (
        line.resultType === resultType &&
        (operator === '==' ? line.count === count : line.count >= count)
      );
    })
  );
}

const TrendMatches: { [p in BaccaratTrend]: (lines: Line[]) => boolean } = {
  [BaccaratTrend.NONE]: () => true,
  [BaccaratTrend.LONG_BANKERS]: (lines: Line[]) =>
    isMatch(lines, [[BaccaratResult.Banker, '>=', 4]]),
  [BaccaratTrend.LONG_PLAYERS]: (lines: Line[]) =>
    isMatch(lines, [[BaccaratResult.Player, '>=', 4]]),
  [BaccaratTrend.PLAYER_2BANKERS]: (lines: Line[]) =>
    isMatch(lines, [
      [BaccaratResult.Banker, '==', 2],
      [BaccaratResult.Player, '==', 1],
      [BaccaratResult.Banker, '==', 2],
      [BaccaratResult.Player, '==', 1],
    ]),
  [BaccaratTrend.BANKER_2PLAYERS]: (lines: Line[]) =>
    isMatch(lines, [
      [BaccaratResult.Player, '==', 2],
      [BaccaratResult.Banker, '==', 1],
      [BaccaratResult.Player, '==', 2],
      [BaccaratResult.Banker, '==', 1],
    ]),
  [BaccaratTrend.SINGLE_HOP]: (lines: Line[]) =>
    isMatch(lines, [
      [BaccaratResult.Player, '==', 1],
      [BaccaratResult.Banker, '==', 1],
      [BaccaratResult.Player, '==', 1],
      [BaccaratResult.Banker, '==', 1],
    ]) ||
    isMatch(lines, [
      [BaccaratResult.Banker, '==', 1],
      [BaccaratResult.Player, '==', 1],
      [BaccaratResult.Banker, '==', 1],
      [BaccaratResult.Player, '==', 1],
    ]),
  [BaccaratTrend.LONG_TO_SINGLE_HOP]: (lines: Line[]) =>
    isMatch(lines, [
      [BaccaratResult.Player, '==', 1],
      [BaccaratResult.Banker, '==', 1],
      [BaccaratResult.Player, '==', 1],
      [BaccaratResult.Banker, '==', 1],
      [BaccaratResult.Player, '>=', 4],
    ]) ||
    isMatch(lines, [
      [BaccaratResult.Banker, '==', 1],
      [BaccaratResult.Player, '==', 1],
      [BaccaratResult.Banker, '==', 1],
      [BaccaratResult.Player, '==', 1],
      [BaccaratResult.Banker, '>=', 4],
    ]),
  [BaccaratTrend.MEET_BANKER_HOP]: (lines: Line[]) =>
    isMatch(lines, [
      [BaccaratResult.Banker, '==', 1],
      [BaccaratResult.Player, '>=', 1],
      [BaccaratResult.Banker, '==', 1],
      [BaccaratResult.Player, '>=', 1],
      [BaccaratResult.Banker, '==', 1],
      [BaccaratResult.Player, '>=', 1],
      [BaccaratResult.Banker, '==', 1],
    ]),
  [BaccaratTrend.MEET_PLAYER_HOP]: (lines: Line[]) =>
    isMatch(lines, [
      [BaccaratResult.Player, '==', 1],
      [BaccaratResult.Banker, '>=', 1],
      [BaccaratResult.Player, '==', 1],
      [BaccaratResult.Banker, '>=', 1],
      [BaccaratResult.Player, '==', 1],
      [BaccaratResult.Banker, '>=', 1],
      [BaccaratResult.Player, '==', 1],
    ]),
  [BaccaratTrend.MEET_BANKER_CONTINUE]: (lines: Line[]) =>
    isMatch(lines, [
      [BaccaratResult.Banker, '==', 1],
      [BaccaratResult.Player, '>=', 1],
      [BaccaratResult.Banker, '>=', 2],
      [BaccaratResult.Player, '>=', 1],
      [BaccaratResult.Banker, '>=', 2],
      [BaccaratResult.Player, '>=', 1],
      [BaccaratResult.Banker, '>=', 2],
    ]),
  [BaccaratTrend.MEET_PLAYER_CONTINUE]: (lines: Line[]) =>
    isMatch(lines, [
      [BaccaratResult.Player, '==', 1],
      [BaccaratResult.Banker, '>=', 1],
      [BaccaratResult.Player, '>=', 2],
      [BaccaratResult.Banker, '>=', 1],
      [BaccaratResult.Player, '>=', 2],
      [BaccaratResult.Banker, '>=', 1],
      [BaccaratResult.Player, '>=', 2],
    ]),
  [BaccaratTrend.CONNECTED_CONTINUE]: (lines: Line[]) =>
    isMatch(lines, [
      [BaccaratResult.Player, '==', 1],
      [BaccaratResult.Banker, '>=', 2],
      [BaccaratResult.Player, '>=', 2],
      [BaccaratResult.Banker, '>=', 2],
      [BaccaratResult.Player, '>=', 2],
    ]) ||
    isMatch(lines, [
      [BaccaratResult.Banker, '==', 1],
      [BaccaratResult.Player, '>=', 2],
      [BaccaratResult.Banker, '>=', 2],
      [BaccaratResult.Player, '>=', 2],
      [BaccaratResult.Banker, '>=', 2],
    ]),
};

/** Recognise the well-known baccarat trends ("good roads") in the most recent results. */
export class BaccaratTrends {
  protected _lines: Line[] = [];
  protected _results: BaccaratResult[] = [];
  protected _currTrend = BaccaratTrend.NONE;
  protected _lastBead?: BaccaratResult;

  /** @param _max How many results to look back, ties included. */
  constructor(protected _max = 60) {}

  pushBanker() {
    this.push(BaccaratResult.Banker);
  }
  pushPlayer() {
    this.push(BaccaratResult.Player);
  }
  pushTie() {
    this.push(BaccaratResult.Tie);
  }

  protected push(result: BaccaratResult) {
    this._results.push(result);
    if (result !== BaccaratResult.Tie) {
      this._lastBead = result;
      this.updateLines(result);
    }
    if (this._results.length > this._max) this.dropOldest();
    this.updateTrend();
  }

  protected dropOldest() {
    // Ties are not part of any streak.
    if (this._results.shift() === BaccaratResult.Tie) return;
    if (--this._lines[0].count === 0) this._lines.shift();
  }

  protected updateLines(result: BaccaratResult) {
    const lastLine = this._lines.at(-1);
    if (lastLine?.resultType === result) lastLine.count++;
    else this._lines.push({ resultType: result, count: 1 });
  }

  protected updateTrend() {
    // Later entries are more specific, so they win.
    this._currTrend =
      (Object.keys(TrendMatches) as BaccaratTrend[])
        .reverse()
        .find((trend) => TrendMatches[trend](this._lines)) ??
      BaccaratTrend.NONE;
  }

  get type() {
    return this._currTrend;
  }

  /** The latest result that was not a tie. */
  get lastBead() {
    return this._lastBead;
  }

  flush() {
    this._lines = [];
    this._results = [];
    this._currTrend = BaccaratTrend.NONE;
    this._lastBead = undefined;
  }
}
