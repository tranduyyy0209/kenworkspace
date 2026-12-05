// Adapted from WintrChess (GPL-3.0). Personal use only. See LICENSE.md.

import { meanBy } from "lodash-es";

import { getNodeChain, type StateTreeNode } from "./types/StateTreeNode";
import type Evaluation from "./types/Evaluation";
import PieceColour from "./constants/PieceColour";
import { getExpectedPointsLoss } from "./expectedPoints";

export function getGameAccuracy(rootNode: StateTreeNode) {
  const accuracyHolders = getNodeChain(rootNode).filter(
    (node) => node.state.accuracy != undefined,
  );

  const whiteNodes = accuracyHolders.filter(
    (node) => node.state.moveColour == PieceColour.WHITE,
  );

  const blackNodes = accuracyHolders.filter(
    (node) => node.state.moveColour == PieceColour.BLACK,
  );

  return {
    white: meanBy(whiteNodes, (node) => node.state.accuracy!),
    black: meanBy(blackNodes, (node) => node.state.accuracy!),
  };
}

export function getMoveAccuracy(
  previousEvaluation: Evaluation,
  currentEvaluation: Evaluation,
  moveColour: PieceColour,
) {
  const pointLoss = getExpectedPointsLoss(
    previousEvaluation,
    currentEvaluation,
    moveColour,
    ACCURACY_CENTIPAWN_GRADIENT,
  );

  return Math.min(
    100,
    Math.max(0, 103.16 * Math.exp(-ACCURACY_DECAY * pointLoss) - 3.17),
  );
}

/**
 * Calibrated against chess.com Game Review on 12 real games (24 scores, Stockfish
 * depth 14): the original WintrChess values (gradient 0.0035, decay 4) scored
 * ~14 points above chess.com on average; these bring the mean error to ~5 points.
 * Only used for accuracy — move classification keeps its own thresholds.
 */
const ACCURACY_CENTIPAWN_GRADIENT = 0.006;
const ACCURACY_DECAY = 11;

/**
 * Accuracy → Elo anchors for the "Game Rating" estimate (chess.com-style).
 * chess.com does not publish its formula; these points are a rough fit of
 * typical accuracy-vs-rating pairs and can be recalibrated against real reviews.
 */
const GAME_RATING_ANCHORS: Array<[accuracy: number, elo: number]> = [
  [0, 100],
  [40, 300],
  [50, 500],
  [60, 800],
  [68, 1200], // chess.com: 68.3% → 1200
  [75, 1550],
  [80, 1800],
  [85, 2050], // chess.com: 84.9% → 2050
  [90, 2350],
  [95, 2650],
  [98, 2900],
  [100, 3100],
];

/** Below this many own moves the estimate is pulled toward the player's real rating. */
const GAME_RATING_FULL_WEIGHT_MOVES = 15;

/**
 * Estimated performance rating for one side of a game, rounded to 50.
 * Short games are blended toward `playerRating` (when known) so a handful of
 * moves doesn't produce a wild number.
 */
export function getGameRating(
  accuracy: number | undefined,
  ownMoves: number,
  playerRating?: number,
): number | undefined {
  if (accuracy === undefined || !Number.isFinite(accuracy) || ownMoves <= 0) {
    return undefined;
  }
  const acc = Math.min(100, Math.max(0, accuracy));
  let elo = GAME_RATING_ANCHORS[GAME_RATING_ANCHORS.length - 1][1];
  for (let i = 1; i < GAME_RATING_ANCHORS.length; i++) {
    const [a1, e1] = GAME_RATING_ANCHORS[i];
    if (acc <= a1) {
      const [a0, e0] = GAME_RATING_ANCHORS[i - 1];
      elo = e0 + ((acc - a0) / (a1 - a0)) * (e1 - e0);
      break;
    }
  }
  if (
    playerRating !== undefined &&
    Number.isFinite(playerRating) &&
    playerRating > 0 &&
    ownMoves < GAME_RATING_FULL_WEIGHT_MOVES
  ) {
    const w = ownMoves / GAME_RATING_FULL_WEIGHT_MOVES;
    elo = w * elo + (1 - w) * playerRating;
  }
  return Math.max(100, Math.round(elo / 50) * 50);
}
