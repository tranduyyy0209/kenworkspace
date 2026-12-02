// Adapted from WintrChess (GPL-3.0). Personal use only. See LICENSE.md.

import type Evaluation from "./types/Evaluation";
import { PieceColour, flipPieceColour } from "./constants/PieceColour";

interface ExpectedPointsOptions {
  moveColour: PieceColour;
  centipawnGradient?: number;
}

export function getExpectedPoints(
  evaluation: Evaluation,
  options?: ExpectedPointsOptions,
) {
  const opts = {
    ...options,
    centipawnGradient: options?.centipawnGradient ?? 0.0035,
  };

  if (evaluation.type == "mate") {
    if (evaluation.value == 0) {
      return Number(opts.moveColour == PieceColour.WHITE);
    }
    return Number(evaluation.value > 0);
  }

  return 1 / (1 + Math.exp(-opts.centipawnGradient * evaluation.value));
}

export function getExpectedPointsLoss(
  previousEvaluation: Evaluation,
  currentEvaluation: Evaluation,
  moveColour: PieceColour,
  centipawnGradient?: number,
) {
  return Math.max(
    0,
    (getExpectedPoints(previousEvaluation, {
      moveColour: flipPieceColour(moveColour),
      centipawnGradient,
    }) -
      getExpectedPoints(currentEvaluation, { moveColour, centipawnGradient })) *
      (moveColour == PieceColour.WHITE ? 1 : -1),
  );
}
