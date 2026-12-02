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
