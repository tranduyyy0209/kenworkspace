// Adapted from WintrChess (GPL-3.0). Personal use only. See ../LICENSE.md.

import { Move, Square } from "chess.js";

import type Evaluation from "./types/Evaluation";
import { PieceColour, adaptPieceColour } from "./constants/PieceColour";

function parseFen(fen: string) {
  const fenParts = fen.split(" ");
  const turnColour =
    fenParts[1] == "w" ? PieceColour.WHITE : PieceColour.BLACK;
  const castlingRights = fenParts[2];

  return {
    parts: fenParts,
    turnColour,
    castlingRights: {
      kingside: {
        white: castlingRights.includes("K"),
        black: castlingRights.includes("k"),
      },
      queenside: {
        white: castlingRights.includes("Q"),
        black: castlingRights.includes("q"),
      },
    },
    enPassantSquare: fenParts[3] == "-" ? undefined : fenParts[3],
    fiftyMoveClock: parseInt(fenParts[4]),
    fullMoveCount: parseInt(fenParts[5]),
  };
}

export function setFenTurn(fen: string, colour: PieceColour) {
  const parsedFen = parseFen(fen);
  if (parsedFen.parts[1] != colour) parsedFen.parts[3] = "-";
  parsedFen.parts[1] = adaptPieceColour(colour);
  return parsedFen.parts.join(" ");
}

export function parseSanMove(san: string) {
  return {
    castling: san.includes("O"),
    check: san.includes("+"),
    capture: san.includes("x"),
    promotion: san.includes("="),
    checkmate: san.includes("#"),
    piece: san.charAt(0),
  };
}

export function stringifyEvaluation(
  evaluation: Evaluation,
  forceSign = false,
  precision = 2,
) {
  const roundedValue = (evaluation.value / 100).toFixed(precision);

  if (evaluation.type == "centipawn") {
    if (forceSign && evaluation.value >= 0) return "+" + roundedValue;
    return roundedValue;
  }

  if (!forceSign) return "M" + Math.abs(evaluation.value);
  if (evaluation.value > 0) return `+M${evaluation.value}`;
  if (evaluation.value < 0) return `-M${Math.abs(evaluation.value)}`;
  return "M0";
}

export function getCaptureSquare(move: Move): Square {
  return move.isEnPassant()
    ? ((move.to[0] + move.from[1]) as Square)
    : move.to;
}

export function getSubjectiveEvaluation(
  evaluation: Evaluation,
  colour: PieceColour,
): Evaluation {
  return {
    type: evaluation.type,
    value: evaluation.value * (colour == PieceColour.WHITE ? 1 : -1),
  };
}
